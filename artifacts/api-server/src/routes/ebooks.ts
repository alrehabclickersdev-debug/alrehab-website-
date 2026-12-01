import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { requireAuth, noCacheProtectedHeaders } from "../middleware/auth";
import { readerContentLimiter, standardLimiter } from "../middleware/rateLimiter";
import { checkEbookAccess, resolveOrBackfillDocument } from "../lib/ebookAccess";
import { isValidUuid, sanitizeEbookHTML, detectTextDirection } from "../lib/htmlSanitizer";
import { logger } from "../lib/logger";

const router = Router();

// All customer ebook endpoints require authentication and strict non-cacheable headers
router.use(requireAuth);
router.use(noCacheProtectedHeaders);

function maskCustomerEmail(email: string): string {
  if (!email || !email.includes("@")) return email || "reader";
  const [name, domain] = email.split("@");
  const visible = name.slice(0, Math.min(3, name.length));
  return `${visible}***@${domain}`;
}

function buildWatermarkInfo(user: NonNullable<Request["authUser"]>, book: any) {
  const shortId = user.id.slice(0, 8).toUpperCase();
  return {
    customerRef: `DR-${shortId}`,
    emailMasked: maskCustomerEmail(user.email),
    displayName: user.fullName || maskCustomerEmail(user.email),
    bookTitleAr: book.title_ar,
    bookTitleEn: book.title_en,
    issuedAt: new Date().toISOString(),
  };
}

/**
 * GET /api/ebooks/library
 * Returns all active purchased or admin-granted ebooks for the authenticated customer,
 * along with reading progress and edition metadata.
 */
router.get("/library", standardLimiter, async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();

    const { data: ownerships, error: ownErr } = await supabase
      .from("ebook_ownership")
      .select(`
        id,
        book_id,
        order_id,
        grant_type,
        status,
        granted_at,
        books (
          id,
          title_ar,
          title_en,
          cover_url,
          language,
          genre,
          genre_ar,
          ebook_available,
          ebook_status,
          authors ( id, name_ar, name_en )
        )
      `)
      .eq("user_id", authUser.id)
      .eq("status", "active")
      .is("revoked_at", null)
      .order("granted_at", { ascending: false });

    if (ownErr) throw ownErr;

    const bookIds = (ownerships || []).map((o: any) => o.book_id).filter(Boolean);

    let progressMap: Record<string, any> = {};
    let editionMap: Record<string, any> = {};

    if (bookIds.length > 0) {
      const [progRes, edRes] = await Promise.all([
        supabase
          .from("reading_progress")
          .select("*")
          .eq("user_id", authUser.id)
          .in("book_id", bookIds),
        supabase
          .from("ebook_editions")
          .select("book_id, total_words, estimated_read_minutes, status, is_enabled")
          .in("book_id", bookIds),
      ]);

      for (const p of progRes.data || []) {
        progressMap[p.book_id] = p;
      }
      for (const ed of edRes.data || []) {
        editionMap[ed.book_id] = ed;
      }
    }

    const items = (ownerships || [])
      .filter((o: any) => o.books)
      .map((o: any) => ({
        ownershipId: o.id,
        bookId: o.book_id,
        orderId: o.order_id,
        grantType: o.grant_type,
        purchasedAt: o.granted_at,
        book: o.books,
        edition: editionMap[o.book_id] || null,
        progress: progressMap[o.book_id] || null,
      }));

    return res.json({ items });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to load user ebook library");
    return res.status(500).json({ error: "Failed to load digital library" });
  }
});

/**
 * GET /api/ebooks/preferences
 */
router.get("/preferences", standardLimiter, async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();

    const { data } = await supabase
      .from("reader_preferences")
      .select("*")
      .eq("user_id", authUser.id)
      .maybeSingle();

    return res.json({
      preferences: data || {
        user_id: authUser.id,
        theme: "light",
        font_family: "alexandria",
        font_size: 19,
        line_height: 1.9,
        reading_width: "medium",
        margin_size: "comfortable",
      },
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to load reader preferences");
    return res.status(500).json({ error: "Failed to load reader preferences" });
  }
});

/**
 * PUT /api/ebooks/preferences
 */
const PreferencesSchema = z.object({
  theme: z.enum(["light", "dark", "sepia"]),
  font_family: z.enum(["alexandria", "amiri", "cairo", "ibm-arabic", "serif", "inter"]),
  font_size: z.number().int().min(14).max(32),
  line_height: z.number().min(1.3).max(2.8),
  reading_width: z.enum(["narrow", "medium", "wide"]),
  margin_size: z.enum(["compact", "comfortable", "generous"]),
});

router.put("/preferences", standardLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = PreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid preferences payload" });
    }

    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("reader_preferences")
      .upsert(
        {
          user_id: authUser.id,
          ...parsed.data,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      .select()
      .single();

    if (error) throw error;
    return res.json({ preferences: data });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to save reader preferences");
    return res.status(500).json({ error: "Failed to save reader preferences" });
  }
});

/**
 * GET /api/ebooks/:bookId/document
 * Protected single-document delivery endpoint for the custom paginated reader.
 * Strictly verifies authentication, active non-revoked ownership (or verified admin preview),
 * book & document publication status, sanitizes HTML, and sends no-store headers.
 */
router.get("/:bookId/document", readerContentLimiter, async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(404).json({ error: "Ebook not available" });
    }

    const authUser = req.authUser!;
    const wantPreview = req.query.preview === "1" || req.query.preview === "true";
    const supabase = getSupabaseAdmin();

    const access = await checkEbookAccess(supabase, bookId, authUser, wantPreview);
    if (!access.allowed) {
      return res.status(403).json({ error: "You do not have access to read this ebook" });
    }

    const [doc, progRes, prefRes] = await Promise.all([
      resolveOrBackfillDocument(supabase, bookId, access.book, access.edition, access.isPreview),
      supabase
        .from("reading_progress")
        .select("*")
        .eq("user_id", authUser.id)
        .eq("book_id", bookId)
        .maybeSingle(),
      supabase
        .from("reader_preferences")
        .select("*")
        .eq("user_id", authUser.id)
        .maybeSingle(),
    ]);

    if (!doc) {
      return res.json({
        book: access.book,
        edition: access.edition,
        isPreview: access.isPreview,
        document: {
          id: null,
          book_id: bookId,
          content_html: "",
          content_format: "html",
          content_version: 1,
          direction: access.book?.language === "en" ? "ltr" : "rtl",
          word_count: 0,
          estimated_read_minutes: 0,
          status: access.book?.ebook_status || "draft",
          cover_url: access.book?.cover_url || null,
          updated_at: null,
        },
        progress: progRes.data || null,
        preferences: prefRes.data || null,
        watermark: buildWatermarkInfo(authUser, access.book),
      });
    }

    // Do not serve unpublished document content to non-preview customers
    if (!access.isPreview && doc.status && doc.status !== "published") {
      return res.status(403).json({ error: "This ebook is not currently published" });
    }

    const sanitizedHtml = sanitizeEbookHTML(doc.content_html || "");
    const resolvedDirection =
      !doc.direction || doc.direction === "auto"
        ? detectTextDirection(sanitizedHtml || access.book?.title_ar || access.book?.title_en || "")
        : doc.direction;

    const wordCount = Number(doc.word_count || 0);
    const estimatedReadMinutes = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 180)) : 0;

    return res.json({
      book: access.book,
      edition: access.edition,
      isPreview: access.isPreview,
      document: {
        id: doc.id,
        book_id: bookId,
        content_html: sanitizedHtml,
        content_format: doc.content_format || "html",
        content_version: doc.content_version || 1,
        direction: resolvedDirection,
        word_count: wordCount,
        estimated_read_minutes: estimatedReadMinutes,
        status: doc.status || "published",
        cover_url: doc.cover_url || access.book?.cover_url || null,
        updated_at: doc.updated_at || null,
      },
      progress: progRes.data || null,
      preferences: prefRes.data || null,
      watermark: buildWatermarkInfo(authUser, access.book),
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to load protected ebook document");
    return res.status(500).json({ error: "Failed to load ebook content" });
  }
});

/**
 * POST /api/ebooks/:bookId/progress
 * Saves content-based reading position (char_offset & block_index) + progress %
 * + session duration heartbeat so position survives font/screen pagination reflows.
 */
const ProgressSchema = z.object({
  blockIndex: z.number().int().min(0).max(500000).default(0),
  charOffset: z.number().int().min(0).max(50000000).default(0),
  totalBlocks: z.number().int().min(0).max(500000).default(0),
  contentVersion: z.number().int().min(1).max(100000).default(1),
  pageIndex: z.number().int().min(0).max(100000).default(0),
  totalPages: z.number().int().min(1).max(100000).default(1),
  scrollRatio: z.number().min(0).max(1).default(0),
  progressPercent: z.number().min(0).max(100).default(0),
  sessionId: z.string().uuid().optional().nullable(),
  durationDeltaSeconds: z.number().int().min(0).max(300).default(0),
  startNewSession: z.boolean().optional(),
});

router.post("/:bookId/progress", readerContentLimiter, async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(404).json({ error: "Ebook not found" });
    }

    const parsed = ProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid reading progress payload" });
    }

    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();

    const access = await checkEbookAccess(supabase, bookId, authUser, false);
    if (!access.allowed) {
      if (authUser.role === "admin") {
        return res.json({ saved: false, previewMode: true });
      }
      return res.status(403).json({ error: "Unauthorized" });
    }

    const data = parsed.data;
    const { data: existingProg } = await supabase
      .from("reading_progress")
      .select("*")
      .eq("user_id", authUser.id)
      .eq("book_id", bookId)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    let activeSessionId = data.sessionId || null;
    let sessionsIncrement = 0;

    if (data.startNewSession || !activeSessionId) {
      const { data: newSession } = await supabase
        .from("reading_sessions")
        .insert({
          user_id: authUser.id,
          book_id: bookId,
          started_at: nowIso,
          last_heartbeat_at: nowIso,
          duration_seconds: data.durationDeltaSeconds,
          pages_viewed: 1,
        })
        .select("id")
        .single();
      activeSessionId = newSession?.id || null;
      sessionsIncrement = 1;
    } else if (activeSessionId) {
      const { data: existingSess } = await supabase
        .from("reading_sessions")
        .select("id, duration_seconds, pages_viewed")
        .eq("id", activeSessionId)
        .eq("user_id", authUser.id)
        .eq("book_id", bookId)
        .maybeSingle();

      if (existingSess) {
        await supabase
          .from("reading_sessions")
          .update({
            last_heartbeat_at: nowIso,
            ended_at: nowIso,
            duration_seconds: Number(existingSess.duration_seconds || 0) + data.durationDeltaSeconds,
            pages_viewed: Number(existingSess.pages_viewed || 0) + 1,
          })
          .eq("id", existingSess.id);
      }
    }

    const roundedProgress = Math.min(100, Math.max(0, Number(data.progressPercent.toFixed(2))));
    const nextCompletedAt =
      roundedProgress >= 98
        ? existingProg?.completed_at || nowIso
        : existingProg?.completed_at || null;

    const { data: savedProg, error: saveErr } = await supabase
      .from("reading_progress")
      .upsert(
        {
          user_id: authUser.id,
          book_id: bookId,
          block_index: data.blockIndex,
          char_offset: data.charOffset,
          total_blocks: data.totalBlocks,
          content_version: data.contentVersion,
          page_index: data.pageIndex,
          total_pages_in_chapter: data.totalPages,
          scroll_ratio: data.scrollRatio,
          progress_percent: roundedProgress,
          total_sessions: Number(existingProg?.total_sessions || 0) + sessionsIncrement,
          total_duration_seconds:
            Number(existingProg?.total_duration_seconds || 0) + data.durationDeltaSeconds,
          last_read_at: nowIso,
          completed_at: nextCompletedAt,
          updated_at: nowIso,
        },
        { onConflict: "user_id,book_id" }
      )
      .select()
      .single();

    if (saveErr) throw saveErr;

    return res.json({
      saved: true,
      progress: savedProg,
      sessionId: activeSessionId,
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to update reading progress");
    return res.status(500).json({ error: "Failed to save reading progress" });
  }
});

export default router;
