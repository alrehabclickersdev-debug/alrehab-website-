import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { requireAuth, requireAdmin, noCacheProtectedHeaders } from "../middleware/auth";
import { standardLimiter } from "../middleware/rateLimiter";
import { recalculateEditionMetrics } from "../lib/ebookAccess";
import { isValidUuid, sanitizeChapterHTML, stripHtmlToText, countWords, detectTextDirection } from "../lib/htmlSanitizer";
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

    // Aggregate per-book stats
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
      const st = ensureBookStat(sess.book_id);
      st.totalSessions += 1;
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
      progressRows.length > 0 ? Number(((globalCompletedCount / progressRows.length) * 100).toFixed(1)) : 0;

    return res.json({
      summary: {
        totalEbookPurchases,
        totalEbookRevenue: Number(totalEbookRevenue.toFixed(2)),
        totalActiveOwners: (ownershipRes.data || []).filter((o: any) => o.status === "active" && !o.revoked_at).length,
        totalReadingSessions,
        totalReadingMinutes: Math.round(totalReadingSeconds / 60),
        averageProgress,
        completionRate,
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
 * Fetches full book, edition settings, ALL chapters, and ALL sections for Admin Editor.
 */
router.get("/:bookId", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(400).json({ error: "Invalid book ID" });
    }

    const supabase = getSupabaseAdmin();
    const [bookRes, editionRes, chaptersRes, sectionsRes] = await Promise.all([
      supabase.from("books").select("*, authors(id, name_ar, name_en)").eq("id", bookId).maybeSingle(),
      supabase.from("ebook_editions").select("*").eq("book_id", bookId).maybeSingle(),
      supabase
        .from("ebook_chapters")
        .select("*")
        .eq("book_id", bookId)
        .order("sort_order", { ascending: true })
        .order("chapter_number", { ascending: true }),
      supabase
        .from("ebook_sections")
        .select("*")
        .eq("book_id", bookId)
        .order("sort_order", { ascending: true })
        .order("section_number", { ascending: true }),
    ]);

    if (bookRes.error || !bookRes.data) {
      return res.status(404).json({ error: "Book not found" });
    }

    const sectionsByChapter: Record<string, any[]> = {};
    for (const sec of sectionsRes.data || []) {
      if (!sectionsByChapter[sec.chapter_id]) sectionsByChapter[sec.chapter_id] = [];
      sectionsByChapter[sec.chapter_id].push(sec);
    }

    const chapters = (chaptersRes.data || []).map((ch: any) => ({
      ...ch,
      sections: sectionsByChapter[ch.id] || [],
    }));

    return res.json({
      book: bookRes.data,
      edition: editionRes.data || null,
      chapters,
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Admin fetch ebook failed");
    return res.status(500).json({ error: "Failed to fetch ebook workspace" });
  }
});

/**
 * PUT /api/admin/ebooks/:bookId/settings
 * Updates format availability, physical & ebook prices, bundle price, and ebook publication status.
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
    await recalculateEditionMetrics(supabase, bookId);

    return res.json({ book: updatedBook, edition });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to update ebook settings");
    return res.status(500).json({ error: err?.message || "Failed to update ebook settings" });
  }
});

const SectionInputSchema = z.object({
  id: z.string().uuid().optional(),
  section_number: z.number().int().min(1).default(1),
  sort_order: z.number().int().min(0).default(0),
  title_ar: z.string().max(400).default(""),
  title_en: z.string().max(400).default(""),
  content_html: z.string().default(""),
  direction: z.enum(["rtl", "ltr", "auto"]).default("auto"),
  status: z.enum(["draft", "published", "unpublished"]).default("published"),
});

const ChapterInputSchema = z.object({
  chapter_number: z.number().int().min(1).optional(),
  sort_order: z.number().int().min(0).optional(),
  title_ar: z.string().max(400).default(""),
  title_en: z.string().max(400).default(""),
  description_ar: z.string().max(2000).nullable().optional(),
  description_en: z.string().max(2000).nullable().optional(),
  cover_url: z.string().max(1500).nullable().optional(),
  content_html: z.string().default(""),
  direction: z.enum(["rtl", "ltr", "auto"]).default("auto"),
  status: z.enum(["draft", "published", "unpublished"]).default("draft"),
  sections: z.array(SectionInputSchema).optional(),
});

async function ensureEditionRow(supabase: ReturnType<typeof getSupabaseAdmin>, bookId: string) {
  const { data: ed } = await supabase.from("ebook_editions").select("*").eq("book_id", bookId).maybeSingle();
  if (ed) return ed;

  const { data: book } = await supabase.from("books").select("*").eq("id", bookId).single();
  const { data: created } = await supabase
    .from("ebook_editions")
    .insert({
      book_id: bookId,
      is_enabled: Boolean(book?.ebook_available),
      price: Number(book?.ebook_price ?? book?.price ?? 0),
      bundle_price: book?.bundle_price ?? null,
      status: book?.ebook_status || "draft",
      language: book?.language || "ar",
      default_direction: book?.language === "en" ? "ltr" : "rtl",
    })
    .select()
    .single();
  return created;
}

/**
 * POST /api/admin/ebooks/:bookId/chapters
 */
router.post("/:bookId/chapters", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) {
      return res.status(400).json({ error: "Invalid book ID" });
    }

    const parsed = ChapterInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid chapter payload", details: parsed.error.flatten() });
    }

    const supabase = getSupabaseAdmin();
    const edition = await ensureEditionRow(supabase, bookId);

    const { data: existingChaps } = await supabase
      .from("ebook_chapters")
      .select("id, sort_order, chapter_number")
      .eq("book_id", bookId);

    const nextNum = parsed.data.chapter_number ?? (existingChaps?.length || 0) + 1;
    const nextSort = parsed.data.sort_order ?? (existingChaps?.length || 0);

    const cleanHtml = sanitizeChapterHTML(parsed.data.content_html || "");
    const sections = parsed.data.sections || [];
    const totalWordCount =
      countWords(cleanHtml) +
      sections.reduce((acc, s) => acc + countWords(s.content_html || ""), 0);

    const { data: chapter, error: cErr } = await supabase
      .from("ebook_chapters")
      .insert({
        book_id: bookId,
        edition_id: edition?.id || null,
        chapter_number: nextNum,
        sort_order: nextSort,
        title_ar: parsed.data.title_ar,
        title_en: parsed.data.title_en,
        description_ar: parsed.data.description_ar ?? null,
        description_en: parsed.data.description_en ?? null,
        cover_url: parsed.data.cover_url ?? null,
        content_html: cleanHtml,
        content_text: stripHtmlToText(cleanHtml),
        direction: parsed.data.direction || detectTextDirection(cleanHtml || parsed.data.title_ar || parsed.data.title_en),
        word_count: totalWordCount,
        status: parsed.data.status,
      })
      .select()
      .single();

    if (cErr) throw cErr;

    let savedSections: any[] = [];
    if (sections.length > 0) {
      const secRows = sections.map((s, idx) => ({
        chapter_id: chapter.id,
        book_id: bookId,
        section_number: s.section_number ?? idx + 1,
        sort_order: s.sort_order ?? idx,
        title_ar: s.title_ar,
        title_en: s.title_en,
        content_html: sanitizeChapterHTML(s.content_html || ""),
        direction: s.direction || "auto",
        status: s.status || "published",
      }));
      const { data: insSecs } = await supabase.from("ebook_sections").insert(secRows).select();
      savedSections = insSecs || [];
    }

    await recalculateEditionMetrics(supabase, bookId);
    return res.status(201).json({ chapter: { ...chapter, sections: savedSections } });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Create chapter failed");
    return res.status(500).json({ error: err?.message || "Failed to create chapter" });
  }
});

/**
 * PUT /api/admin/ebooks/:bookId/chapters/reorder
 */
const ReorderSchema = z.object({
  chapterIds: z.array(z.string().uuid()).min(1),
});

router.put("/:bookId/chapters/reorder", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) return res.status(400).json({ error: "Invalid book ID" });

    const parsed = ReorderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid reorder payload" });

    const supabase = getSupabaseAdmin();
    await Promise.all(
      parsed.data.chapterIds.map((chId, index) =>
        supabase
          .from("ebook_chapters")
          .update({ sort_order: index, chapter_number: index + 1 })
          .eq("id", chId)
          .eq("book_id", bookId)
      )
    );

    return res.json({ ok: true });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Chapter reorder failed");
    return res.status(500).json({ error: "Failed to reorder chapters" });
  }
});

/**
 * POST /api/admin/ebooks/:bookId/chapters/bulk-import
 * Imports multiple chapters cleanly from parsed manuscript splits.
 */
const BulkImportSchema = z.object({
  replaceExisting: z.boolean().default(false),
  status: z.enum(["draft", "published", "unpublished"]).default("draft"),
  chapters: z
    .array(
      z.object({
        title_ar: z.string().max(400).default(""),
        title_en: z.string().max(400).default(""),
        content_html: z.string(),
        direction: z.enum(["rtl", "ltr", "auto"]).default("auto"),
      })
    )
    .min(1)
    .max(500),
});

router.post("/:bookId/chapters/bulk-import", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    if (!isValidUuid(bookId)) return res.status(400).json({ error: "Invalid book ID" });

    const parsed = BulkImportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid bulk import payload", details: parsed.error.flatten() });
    }

    const supabase = getSupabaseAdmin();
    const edition = await ensureEditionRow(supabase, bookId);

    if (parsed.data.replaceExisting) {
      await supabase.from("ebook_chapters").delete().eq("book_id", bookId);
    }

    const { data: currentChaps } = await supabase
      .from("ebook_chapters")
      .select("id")
      .eq("book_id", bookId);

    const startIdx = parsed.data.replaceExisting ? 0 : currentChaps?.length || 0;

    const rows = parsed.data.chapters.map((ch, idx) => {
      const cleanHtml = sanitizeChapterHTML(ch.content_html);
      return {
        book_id: bookId,
        edition_id: edition?.id || null,
        chapter_number: startIdx + idx + 1,
        sort_order: startIdx + idx,
        title_ar: ch.title_ar,
        title_en: ch.title_en,
        content_html: cleanHtml,
        content_text: stripHtmlToText(cleanHtml),
        direction: ch.direction,
        word_count: countWords(cleanHtml),
        status: parsed.data.status,
      };
    });

    const { data: inserted, error: insErr } = await supabase
      .from("ebook_chapters")
      .insert(rows)
      .select();

    if (insErr) throw insErr;
    await recalculateEditionMetrics(supabase, bookId);

    return res.status(201).json({ chapters: inserted || [], count: inserted?.length || 0 });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Bulk import chapters failed");
    return res.status(500).json({ error: err?.message || "Bulk import failed" });
  }
});

/**
 * PUT /api/admin/ebooks/:bookId/chapters/:chapterId
 */
router.put("/:bookId/chapters/:chapterId", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    const chapterId = String(req.params.chapterId || "");
    if (!isValidUuid(bookId) || !isValidUuid(chapterId)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const parsed = ChapterInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid chapter payload", details: parsed.error.flatten() });
    }

    const supabase = getSupabaseAdmin();
    const cleanHtml = sanitizeChapterHTML(parsed.data.content_html || "");
    const sections = parsed.data.sections;

    const totalWordCount =
      countWords(cleanHtml) +
      (sections ? sections.reduce((acc, s) => acc + countWords(s.content_html || ""), 0) : 0);

    const updatePayload: Record<string, any> = {
      title_ar: parsed.data.title_ar,
      title_en: parsed.data.title_en,
      description_ar: parsed.data.description_ar ?? null,
      description_en: parsed.data.description_en ?? null,
      cover_url: parsed.data.cover_url ?? null,
      content_html: cleanHtml,
      content_text: stripHtmlToText(cleanHtml),
      direction: parsed.data.direction,
      word_count: totalWordCount,
      status: parsed.data.status,
    };
    if (parsed.data.chapter_number !== undefined) updatePayload.chapter_number = parsed.data.chapter_number;
    if (parsed.data.sort_order !== undefined) updatePayload.sort_order = parsed.data.sort_order;

    const { data: chapter, error: updErr } = await supabase
      .from("ebook_chapters")
      .update(updatePayload)
      .eq("id", chapterId)
      .eq("book_id", bookId)
      .select()
      .single();

    if (updErr) throw updErr;

    let savedSections: any[] = [];
    if (sections !== undefined) {
      await supabase.from("ebook_sections").delete().eq("chapter_id", chapterId).eq("book_id", bookId);
      if (sections.length > 0) {
        const secRows = sections.map((s, idx) => ({
          chapter_id: chapterId,
          book_id: bookId,
          section_number: s.section_number ?? idx + 1,
          sort_order: s.sort_order ?? idx,
          title_ar: s.title_ar,
          title_en: s.title_en,
          content_html: sanitizeChapterHTML(s.content_html || ""),
          direction: s.direction || "auto",
          status: s.status || "published",
        }));
        const { data: insSecs, error: secErr } = await supabase.from("ebook_sections").insert(secRows).select();
        if (secErr) throw secErr;
        savedSections = insSecs || [];
      }
    }

    await recalculateEditionMetrics(supabase, bookId);
    return res.json({ chapter: { ...chapter, sections: savedSections } });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Update chapter failed");
    return res.status(500).json({ error: err?.message || "Failed to update chapter" });
  }
});

/**
 * POST /api/admin/ebooks/:bookId/chapters/:chapterId/duplicate
 */
router.post("/:bookId/chapters/:chapterId/duplicate", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    const chapterId = String(req.params.chapterId || "");
    if (!isValidUuid(bookId) || !isValidUuid(chapterId)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const supabase = getSupabaseAdmin();
    const { data: source } = await supabase
      .from("ebook_chapters")
      .select("*")
      .eq("id", chapterId)
      .eq("book_id", bookId)
      .single();

    if (!source) return res.status(404).json({ error: "Chapter not found" });

    const { data: allChaps } = await supabase
      .from("ebook_chapters")
      .select("id")
      .eq("book_id", bookId);

    const { data: sections } = await supabase
      .from("ebook_sections")
      .select("*")
      .eq("chapter_id", chapterId)
      .order("sort_order", { ascending: true });

    const nextNum = (allChaps?.length || 0) + 1;
    const { data: cloned, error: cloneErr } = await supabase
      .from("ebook_chapters")
      .insert({
        book_id: bookId,
        edition_id: source.edition_id,
        chapter_number: nextNum,
        sort_order: nextNum - 1,
        title_ar: source.title_ar ? `${source.title_ar} (نسخة)` : "",
        title_en: source.title_en ? `${source.title_en} (Copy)` : "",
        description_ar: source.description_ar,
        description_en: source.description_en,
        cover_url: source.cover_url,
        content_html: source.content_html,
        content_text: source.content_text,
        direction: source.direction,
        word_count: source.word_count,
        status: "draft",
      })
      .select()
      .single();

    if (cloneErr) throw cloneErr;

    let clonedSections: any[] = [];
    if (sections && sections.length > 0) {
      const secRows = sections.map((s: any) => ({
        chapter_id: cloned.id,
        book_id: bookId,
        section_number: s.section_number,
        sort_order: s.sort_order,
        title_ar: s.title_ar,
        title_en: s.title_en,
        content_html: s.content_html,
        direction: s.direction,
        status: s.status,
      }));
      const { data: insSecs } = await supabase.from("ebook_sections").insert(secRows).select();
      clonedSections = insSecs || [];
    }

    await recalculateEditionMetrics(supabase, bookId);
    return res.status(201).json({ chapter: { ...cloned, sections: clonedSections } });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Duplicate chapter failed");
    return res.status(500).json({ error: "Failed to duplicate chapter" });
  }
});

/**
 * DELETE /api/admin/ebooks/:bookId/chapters/:chapterId
 */
router.delete("/:bookId/chapters/:chapterId", async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    const chapterId = String(req.params.chapterId || "");
    if (!isValidUuid(bookId) || !isValidUuid(chapterId)) {
      return res.status(400).json({ error: "Invalid ID" });
    }

    const supabase = getSupabaseAdmin();
    const { error: delErr } = await supabase
      .from("ebook_chapters")
      .delete()
      .eq("id", chapterId)
      .eq("book_id", bookId);

    if (delErr) throw delErr;

    // Resequence remaining chapters cleanly
    const { data: remaining } = await supabase
      .from("ebook_chapters")
      .select("id")
      .eq("book_id", bookId)
      .order("sort_order", { ascending: true })
      .order("chapter_number", { ascending: true });

    await Promise.all(
      (remaining || []).map((ch: any, idx: number) =>
        supabase
          .from("ebook_chapters")
          .update({ sort_order: idx, chapter_number: idx + 1 })
          .eq("id", ch.id)
      )
    );

    await recalculateEditionMetrics(supabase, bookId);
    return res.json({ ok: true });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Delete chapter failed");
    return res.status(500).json({ error: "Failed to delete chapter" });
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
