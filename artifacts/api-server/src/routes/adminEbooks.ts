import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { requireAuth, requireAdmin, noCacheProtectedHeaders } from "../middleware/auth";
import { standardLimiter } from "../middleware/rateLimiter";
import { recalculateEditionMetrics, resolveOrBackfillDocument } from "../lib/ebookAccess";
import {
  isValidUuid,
  sanitizeEbookHTML,
  stripHtmlToText,
  countWords,
  detectTextDirection,
  extractEmbeddedImageUrls,
} from "../lib/htmlSanitizer";
import { logger } from "../lib/logger";

const router = Router();

router.use(requireAuth);
router.use(requireAdmin);
router.use(noCacheProtectedHeaders);
router.use(standardLimiter);

/**
 * GET /api/admin/ebooks/analytics
 * Comprehensive ebook sales, ownership, reading sessions, and completion analytics.
 */
router.get("/analytics", async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();

    const [booksRes, ownershipRes, ordersRes, orderItemsRes, progressRes, sessionsRes] = await Promise.all([
      supabase
        .from("books")
        .select("id, title_ar, title_en, cover_url, ebook_available, ebook_price, ebook_status"),
      supabase
        .from("ebook_ownership")
        .select("id, book_id, user_id, grant_type, status, granted_at, revoked_at"),
      supabase
        .from("orders")
        .select("id, status, payment_status, total_amount, created_at")
        .in("status", ["paid", "delivered"]),
      supabase
        .from("order_items")
        .select("order_id, book_id, format, quantity, unit_price"),
      supabase
        .from("reading_progress")
        .select("book_id, user_id, progress_percent, total_sessions, total_duration_seconds, completed_at, last_read_at"),
      supabase
        .from("reading_sessions")
        .select("id, book_id, user_id, duration_seconds, started_at"),
    ]);

    const books = booksRes.data || [];
    const bookMap = new Map<string, any>(books.map((b: any) => [b.id, b]));
    const paidOrderIds = new Set((ordersRes.data || []).map((o: any) => o.id));

    const digitalItems = (orderItemsRes.data || []).filter(
      (item: any) =>
        paidOrderIds.has(item.order_id) && (item.format === "ebook" || item.format === "both")
    );

    const totalEbookPurchases = digitalItems.reduce((sum: number, i: any) => sum + Number(i.quantity || 1), 0);
    const totalEbookRevenue = digitalItems.reduce(
      (sum: number, i: any) => sum + Number(i.unit_price || 0) * Number(i.quantity || 1),
      0
    );

    const statsByBook: Record<
      string,
      {
        bookId: string;
        title_ar: string;
        title_en: string;
        cover_url: string | null;
        purchases: number;
        revenue: number;
        activeOwners: number;
        readersCount: number;
        totalSessions: number;
        totalDurationSeconds: number;
        avgProgress: number;
        completedCount: number;
        completionRate: number;
      }
    > = {};

    const ensureBookStat = (bookId: string) => {
      if (!statsByBook[bookId]) {
        const b = bookMap.get(bookId);
        statsByBook[bookId] = {
          bookId,
          title_ar: b?.title_ar || "كتاب",
          title_en: b?.title_en || "Book",
          cover_url: b?.cover_url || null,
          purchases: 0,
          revenue: 0,
          activeOwners: 0,
          readersCount: 0,
          totalSessions: 0,
          totalDurationSeconds: 0,
          avgProgress: 0,
          completedCount: 0,
          completionRate: 0,
        };
      }
      return statsByBook[bookId];
    };

    for (const item of digitalItems) {
      const st = ensureBookStat(item.book_id);
      st.purchases += Number(item.quantity || 1);
      st.revenue += Number(item.unit_price || 0) * Number(item.quantity || 1);
    }

    for (const own of ownershipRes.data || []) {
      if (own.status === "active" && !own.revoked_at) {
        ensureBookStat(own.book_id).activeOwners += 1;
      }
    }

    const progressSumByBook: Record<string, number> = {};
    let globalProgressSum = 0;
    let globalCompletedCount = 0;
    const progressRows = progressRes.data || [];

    for (const p of progressRows) {
      const st = ensureBookStat(p.book_id);
      st.readersCount += 1;
      const pct = Number(p.progress_percent || 0);
      progressSumByBook[p.book_id] = (progressSumByBook[p.book_id] || 0) + pct;
      globalProgressSum += pct;
      if (p.completed_at || pct >= 98) {
        st.completedCount += 1;
        globalCompletedCount += 1;
      }
      st.totalDurationSeconds += Number(p.total_duration_seconds || 0);
    }

    for (const sess of sessionsRes.data || []) {
      ensureBookStat(sess.book_id).totalSessions += 1;
    }

    const allBookStats = Object.values(statsByBook).map((st) => {
      if (st.readersCount > 0) {
        st.avgProgress = Number(((progressSumByBook[st.bookId] || 0) / st.readersCount).toFixed(1));
        st.completionRate = Number(((st.completedCount / st.readersCount) * 100).toFixed(1));
      }
      return st;
    });

    const mostPurchased = [...allBookStats]
      .sort((a, b) => b.purchases - a.purchases || b.revenue - a.revenue)
      .slice(0, 10);

    const mostActivelyRead = [...allBookStats]
      .sort((a, b) => b.totalSessions - a.totalSessions || b.totalDurationSeconds - a.totalDurationSeconds)
      .slice(0, 10);

    const totalReadingSessions = (sessionsRes.data || []).length;
    const totalReadingSeconds = progressRows.reduce(
      (sum: number, p: any) => sum + Number(p.total_duration_seconds || 0),
      0
    );
    const averageProgress =
      progressRows.length > 0 ? Number((globalProgressSum / progressRows.length).toFixed(1)) : 0;
    const completionRate =
      progressRows.length > 0 ? Number(((globalCompletedCount / progressRows.length).toFixed(1) as any) * 100) : 0;

    return res.json({
      summary: {
        totalEbookPurchases,
        totalEbookRevenue: Number(totalEbookRevenue.toFixed(2)),
        totalActiveOwners: (ownershipRes.data || []).filter((o: any) => o.status === "active" && !o.revoked_at).length,
        totalReadingSessions,
        totalReadingMinutes: Math.round(totalReadingSeconds / 60),
        averageProgress,
        completionRate:
          progressRows.length > 0 ? Number(((globalCompletedCount / progressRows.length) * 100).toFixed(1)) : 0,
        publishedEbooksCount: books.filter((b: any) => b.ebook_available && b.ebook_status === "published").length,
      },
      mostPurchased,
      mostActivelyRead,
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to load admin ebook analytics");
    return res.status(500).json({ error: "Failed to load ebook analytics" });
  }
});

/**
 * GET /api/admin/ebooks/:bookId
 * Fetches book, edition settings, and single continuous ebook document.
 */
router.get("/:bookId", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(400).json({ error: "Invalid book ID" });
    }

    const supabase = getSupabaseAdmin();
    const [bookRes, editionRes] = await Promise.all([
      supabase.from("books").select("*, authors(id, name_ar, name_en)").eq("id", bookId).maybeSingle(),
      supabase.from("ebook_editions").select("*").eq("book_id", bookId).maybeSingle(),
    ]);

    if (bookRes.error || !bookRes.data) {
      return res.status(404).json({ error: "Book not found" });
    }

    const document = await resolveOrBackfillDocument(supabase, bookId, bookRes.data, editionRes.data, true);

    return res.json({
      book: bookRes.data,
      edition: editionRes.data || null,
      document: document || {
        id: null,
        book_id: bookId,
        edition_id: editionRes.data?.id || null,
        content_html: "",
        content_text: "",
        content_format: "html",
        content_version: 1,
        direction: editionRes.data?.default_direction || (bookRes.data.language === "en" ? "ltr" : "rtl"),
        word_count: 0,
        status: bookRes.data.ebook_status || "draft",
        cover_url: bookRes.data.cover_url || null,
        embedded_images: [],
        updated_at: null,
      },
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Admin fetch ebook failed");
    return res.status(500).json({ error: "Failed to fetch ebook workspace" });
  }
});

/**
 * PUT /api/admin/ebooks/:bookId/settings
 * Updates format availability, physical & ebook prices, bundle price, and publication status.
 */
const EditionSettingsSchema = z.object({
  physical_available: z.boolean().optional(),
  price: z.number().min(0).optional(),
  ebook_available: z.boolean(),
  ebook_price: z.number().min(0),
  bundle_price: z.number().min(0).nullable().optional(),
  ebook_status: z.enum(["draft", "published", "unpublished"]),
  language: z.enum(["ar", "en", "both"]).optional(),
  default_direction: z.enum(["rtl", "ltr", "auto"]).optional(),
});

router.put("/:bookId/settings", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(400).json({ error: "Invalid book ID" });
    }

    const parsed = EditionSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid ebook settings", details: parsed.error.flatten() });
    }

    const supabase = getSupabaseAdmin();
    const { data: existingBook, error: bErr } = await supabase
      .from("books")
      .select("id, price, physical_available, language")
      .eq("id", bookId)
      .maybeSingle();

    if (bErr || !existingBook) {
      return res.status(404).json({ error: "Book not found" });
    }

    const physAvail = parsed.data.physical_available ?? existingBook.physical_available ?? true;
    const ebookAvail = parsed.data.ebook_available;
    const derivedFormat = physAvail && ebookAvail ? "both" : ebookAvail ? "digital" : "physical";

    const bookUpdate: Record<string, any> = {
      physical_available: physAvail,
      ebook_available: ebookAvail,
      ebook_price: parsed.data.ebook_price,
      bundle_price: parsed.data.bundle_price ?? null,
      ebook_status: parsed.data.ebook_status,
      format: derivedFormat,
    };
    if (parsed.data.price !== undefined) {
      bookUpdate.price = parsed.data.price;
    }

    const { data: updatedBook, error: updErr } = await supabase
      .from("books")
      .update(bookUpdate)
      .eq("id", bookId)
      .select()
      .single();

    if (updErr) throw updErr;

    const { data: edition, error: edErr } = await supabase
      .from("ebook_editions")
      .upsert(
        {
          book_id: bookId,
          is_enabled: ebookAvail,
          price: parsed.data.ebook_price,
          bundle_price: parsed.data.bundle_price ?? null,
          status: parsed.data.ebook_status,
          language: parsed.data.language || existingBook.language || "ar",
          default_direction: parsed.data.default_direction || (existingBook.language === "en" ? "ltr" : "rtl"),
          published_at: parsed.data.ebook_status === "published" ? new Date().toISOString() : null,
        },
        { onConflict: "book_id" }
      )
      .select()
      .single();

    if (edErr) throw edErr;

    // Keep document status synced if a document already exists
    await supabase
      .from("ebook_documents")
      .update({
        status: parsed.data.ebook_status,
        direction: parsed.data.default_direction || undefined,
      })
      .eq("book_id", bookId);

    await recalculateEditionMetrics(supabase, bookId);

    return res.json({ book: updatedBook, edition });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to update ebook settings");
    return res.status(500).json({ error: err?.message || "Failed to update ebook settings" });
  }
});

/**
 * PUT /api/admin/ebooks/:bookId/document
 * Saves the single continuous manuscript document for the ebook.
 */
const DocumentSaveSchema = z.object({
  content_html: z.string(),
  direction: z.enum(["rtl", "ltr", "auto"]).default("auto"),
  status: z.enum(["draft", "published", "unpublished"]).optional(),
  cover_url: z.string().max(1500).nullable().optional(),
});

router.put("/:bookId/document", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(400).json({ error: "Invalid book ID" });
    }

    const parsed = DocumentSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid ebook document payload", details: parsed.error.flatten() });
    }

    const supabase = getSupabaseAdmin();
    const { data: book } = await supabase.from("books").select("*").eq("id", bookId).maybeSingle();
    if (!book) {
      return res.status(404).json({ error: "Book not found" });
    }

    // Ensure edition row exists
    let { data: edition } = await supabase.from("ebook_editions").select("*").eq("book_id", bookId).maybeSingle();
    if (!edition) {
      const { data: createdEd } = await supabase
        .from("ebook_editions")
        .insert({
          book_id: bookId,
          is_enabled: Boolean(book.ebook_available),
          price: Number(book.ebook_price ?? book.price ?? 0),
          bundle_price: book.bundle_price ?? null,
          status: parsed.data.status || book.ebook_status || "draft",
          language: book.language || "ar",
          default_direction: parsed.data.direction === "auto" ? (book.language === "en" ? "ltr" : "rtl") : parsed.data.direction,
        })
        .select()
        .single();
      edition = createdEd;
    }

    const { data: existingDoc } = await supabase
      .from("ebook_documents")
      .select("id, content_version, status")
      .eq("book_id", bookId)
      .maybeSingle();

    const cleanHtml = sanitizeEbookHTML(parsed.data.content_html || "");
    const plainText = stripHtmlToText(cleanHtml);
    const wordCount = countWords(cleanHtml);
    const embeddedImages = extractEmbeddedImageUrls(cleanHtml);
    const nextStatus = parsed.data.status || existingDoc?.status || edition?.status || book.ebook_status || "draft";
    const resolvedDir = parsed.data.direction === "auto" ? detectTextDirection(cleanHtml) : parsed.data.direction;
    const nextVersion = Number(existingDoc?.content_version || 0) + 1;

    const { data: savedDoc, error: docErr } = await supabase
      .from("ebook_documents")
      .upsert(
        {
          book_id: bookId,
          edition_id: edition?.id || null,
          content_html: cleanHtml,
          content_text: plainText,
          content_format: "html",
          content_version: nextVersion,
          direction: parsed.data.direction || resolvedDir,
          word_count: wordCount,
          status: nextStatus,
          cover_url: parsed.data.cover_url !== undefined ? parsed.data.cover_url : book.cover_url || null,
          embedded_images: embeddedImages,
        },
        { onConflict: "book_id" }
      )
      .select()
      .single();

    if (docErr) throw docErr;

    if (parsed.data.status) {
      await Promise.all([
        supabase.from("books").update({ ebook_status: parsed.data.status }).eq("id", bookId),
        supabase
          .from("ebook_editions")
          .update({
            status: parsed.data.status,
            published_at: parsed.data.status === "published" ? new Date().toISOString() : undefined,
          })
          .eq("book_id", bookId),
      ]);
    }

    const metrics = await recalculateEditionMetrics(supabase, bookId);
    return res.json({
      document: savedDoc,
      metrics,
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Save ebook document failed");
    return res.status(500).json({ error: err?.message || "Failed to save ebook content" });
  }
});

/**
 * GET /api/admin/ebooks/:bookId/access
 * Lists users who have ownership/access permissions for this ebook.
 */
router.get("/:bookId/access", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) return res.status(400).json({ error: "Invalid book ID" });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("ebook_ownership")
      .select("*, profiles:user_id ( id, email, full_name )")
      .eq("book_id", bookId)
      .order("granted_at", { ascending: false });

    if (error) throw error;
    return res.json({ records: data || [] });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Fetch ebook access list failed");
    return res.status(500).json({ error: "Failed to fetch access records" });
  }
});

/**
 * POST /api/admin/ebooks/:bookId/access
 * Grants manual access to a customer by email or userId.
 */
const GrantAccessSchema = z.object({
  email: z.string().email().optional(),
  userId: z.string().uuid().optional(),
});

router.post("/:bookId/access", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) return res.status(400).json({ error: "Invalid book ID" });

    const parsed = GrantAccessSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.email && !parsed.data.userId)) {
      return res.status(400).json({ error: "Provide a valid user email or userId" });
    }

    const supabase = getSupabaseAdmin();
    let targetUserId = parsed.data.userId;

    if (!targetUserId && parsed.data.email) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", parsed.data.email.trim())
        .maybeSingle();
      if (!profile) {
        return res.status(404).json({ error: "No registered user found with that email" });
      }
      targetUserId = profile.id;
    }

    const nowIso = new Date().toISOString();
    const { data: ownership, error } = await supabase
      .from("ebook_ownership")
      .upsert(
        {
          user_id: targetUserId!,
          book_id: bookId,
          grant_type: "admin_grant",
          status: "active",
          granted_by: req.authUser!.id,
          granted_at: nowIso,
          revoked_at: null,
          revoke_reason: null,
        },
        { onConflict: "user_id,book_id" }
      )
      .select("*, profiles:user_id ( id, email, full_name )")
      .single();

    if (error) throw error;

    await supabase
      .from("user_library")
      .upsert({ user_id: targetUserId!, book_id: bookId, acquired_at: nowIso }, { onConflict: "user_id,book_id" });

    return res.status(201).json({ ownership });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Grant ebook access failed");
    return res.status(500).json({ error: err?.message || "Failed to grant access" });
  }
});

/**
 * POST /api/admin/ebooks/:bookId/access/revoke
 * Revokes a user's ebook access immediately.
 */
const RevokeAccessSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().max(300).optional(),
});

router.post("/:bookId/access/revoke", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) return res.status(400).json({ error: "Invalid book ID" });

    const parsed = RevokeAccessSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid revoke payload" });

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("ebook_ownership")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoke_reason: parsed.data.reason || "Access revoked by administrator",
      })
      .eq("book_id", bookId)
      .eq("user_id", parsed.data.userId);

    if (error) throw error;
    return res.json({ ok: true });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Revoke ebook access failed");
    return res.status(500).json({ error: "Failed to revoke access" });
  }
});

export default router;
