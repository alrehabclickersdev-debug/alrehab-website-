import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { requireAuth, noCacheProtectedHeaders } from "../middleware/auth";
import { readerContentLimiter, standardLimiter } from "../middleware/rateLimiter";
import { checkEbookAccess } from "../lib/ebookAccess";
import { isValidUuid, sanitizeChapterHTML, detectTextDirection } from "../lib/htmlSanitizer";
import { logger } from "../lib/logger";

const router = Router();

// All customer ebook endpoints require authentication and non-cacheable headers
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
 * GET /api/ebooks/:bookId/manifest
 * Returns non-content book metadata + TOC chapter list + reading progress + watermark identity.
 * Strictly requires active ownership (or verified admin with ?preview=1).
 * Never exposes chapter content_html or content_text.
 */
router.get("/:bookId/manifest", readerContentLimiter, async (req: Request, res: Response) => {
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

    let chapQuery = supabase
      .from("ebook_chapters")
      .select("id, chapter_number, sort_order, title_ar, title_en, description_ar, description_en, cover_url, direction, word_count, status")
      .eq("book_id", bookId)
      .order("sort_order", { ascending: true })
      .order("chapter_number", { ascending: true });

    if (!access.isPreview) {
      chapQuery = chapQuery.eq("status", "published");
    }

    const [chapRes, progRes, prefRes, secRes] = await Promise.all([
      chapQuery,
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
      supabase
        .from("ebook_sections")
        .select("id, chapter_id, section_number, sort_order, title_ar, title_en, status")
        .eq("book_id", bookId)
        .order("sort_order", { ascending: true }),
    ]);

    if (chapRes.error) throw chapRes.error;

    const sectionsByChapter: Record<string, any[]> = {};
    for (const sec of secRes.data || []) {
      if (!access.isPreview && sec.status !== "published") continue;
      if (!sectionsByChapter[sec.chapter_id]) sectionsByChapter[sec.chapter_id] = [];
      sectionsByChapter[sec.chapter_id].push(sec);
    }

    const chapters = (chapRes.data || []).map((ch: any) => ({
      id: ch.id,
      chapter_number: ch.chapter_number,
      sort_order: ch.sort_order,
      title_ar: ch.title_ar,
      title_en: ch.title_en,
      description_ar: ch.description_ar,
      description_en: ch.description_en,
      cover_url: ch.cover_url,
      direction: ch.direction,
      word_count: ch.word_count,
      status: ch.status,
      sections: sectionsByChapter[ch.id] || [],
    }));

    return res.json({
      book: access.book,
      edition: access.edition,
      isPreview: access.isPreview,
      chapters,
      progress: progRes.data || null,
      preferences: prefRes.data || null,
      watermark: buildWatermarkInfo(authUser, access.book),
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to load ebook manifest");
    return res.status(500).json({ error: "Failed to load ebook" });
  }
});

/**
 * GET /api/ebooks/:bookId/chapters/:chapterId
 * Protected single-chapter delivery endpoint.
 * Verifies authentication, active non-revoked ownership, book & chapter published status,
 * and chapter-belongs-to-book relationship (anti-enumeration).
 */
router.get("/:bookId/chapters/:chapterId", readerContentLimiter, async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "");
    const chapterId = String(req.params.chapterId || "");
    if (!isValidUuid(bookId) || !isValidUuid(chapterId)) {
      return res.status(404).json({ error: "Chapter not found" });
    }

    const authUser = req.authUser!;
    const wantPreview = req.query.preview === "1" || req.query.preview === "true";
    const supabase = getSupabaseAdmin();

    const access = await checkEbookAccess(supabase, bookId, authUser, wantPreview);
    if (!access.allowed) {
      return res.status(403).json({ error: "Unauthorized access to ebook content" });
    }

    const { data: chapter, error: chapErr } = await supabase
      .from("ebook_chapters")
      .select("*")
      .eq("id", chapterId)
      .eq("book_id", bookId)
      .maybeSingle();

    if (chapErr || !chapter) {
      // Uniform error avoids chapter enumeration across books
      return res.status(404).json({ error: "Chapter not available" });
    }

    if (!access.isPreview && chapter.status !== "published") {
      return res.status(404).json({ error: "Chapter not available" });
    }

    let secQuery = supabase
      .from("ebook_sections")
      .select("*")
      .eq("chapter_id", chapterId)
      .eq("book_id", bookId)
      .order("sort_order", { ascending: true })
      .order("section_number", { ascending: true });

    if (!access.isPreview) {
      secQuery = secQuery.eq("status", "published");
    }

    const { data: sections } = await secQuery;

    const sanitizedSections = (sections || []).map((s: any) => ({
      id: s.id,
      section_number: s.section_number,
      title_ar: s.title_ar,
      title_en: s.title_en,
      direction: s.direction === "auto" ? detectTextDirection(s.content_html || s.title_ar || s.title_en) : s.direction,
      content_html: sanitizeChapterHTML(s.content_html || ""),
    }));

    const sanitizedHtml = sanitizeChapterHTML(chapter.content_html || "");
    const resolvedDirection =
      chapter.direction === "auto"
        ? detectTextDirection(sanitizedHtml || chapter.title_ar || chapter.title_en)
        : chapter.direction;

    return res.json({
      chapter: {
        id: chapter.id,
        book_id: chapter.book_id,
        chapter_number: chapter.chapter_number,
        sort_order: chapter.sort_order,
        title_ar: chapter.title_ar,
        title_en: chapter.title_en,
        description_ar: chapter.description_ar,
        description_en: chapter.description_en,
        cover_url: chapter.cover_url,
        direction: resolvedDirection,
        word_count: chapter.word_count,
        status: chapter.status,
        content_html: sanitizedHtml,
        sections: sanitizedSections,
      },
      watermark: buildWatermarkInfo(authUser, access.book),
    });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Failed to fetch protected chapter");
    return res.status(500).json({ error: "Failed to load chapter" });
  }
});

/**
 * POST /api/ebooks/:bookId/progress
 * Saves reading position, bookmarks, and session heartbeat duration.
 */
const ProgressSchema = z.object({
  chapterId: z.string().uuid().optional().nullable(),
  chapterNumber: z.number().int().min(1).max(10000).default(1),
  pageIndex: z.number().int().min(0).max(100000).default(0),
  totalPagesInChapter: z.number().int().min(1).max(100000).default(1),
  scrollRatio: z.number().min(0).max(1).default(0),
  progressPercent: z.number().min(0).max(100).default(0),
  bookmarkedChapters: z.array(z.string().uuid()).max(500).optional(),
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

    // Only allow persisting progress for active owners (admins in preview don't pollute customer stats unless they own it)
    const access = await checkEbookAccess(supabase, bookId, authUser, false);
    if (!access.allowed) {
      // Allow admins previewing to silently no-op
      if (authUser.role === "admin") {
        return res.json({ saved: false, previewMode: true });
      }
      return res.status(403).json({ error: "Unauthorized" });
    }

    const data = parsed.data;

    // Verify chapterId belongs to this bookId if provided
    if (data.chapterId) {
      const { data: ch } = await supabase
        .from("ebook_chapters")
        .select("id")
        .eq("id", data.chapterId)
        .eq("book_id", bookId)
        .maybeSingle();
      if (!ch) {
        return res.status(400).json({ error: "Chapter does not belong to this book" });
      }
    }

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
          chapter_id: data.chapterId || null,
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
            chapter_id: data.chapterId || null,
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
          chapter_id: data.chapterId || existingProg?.chapter_id || null,
          chapter_number: data.chapterNumber,
          page_index: data.pageIndex,
          total_pages_in_chapter: data.totalPagesInChapter,
          scroll_ratio: data.scrollRatio,
          progress_percent: roundedProgress,
          bookmarked_chapters:
            data.bookmarkedChapters !== undefined
              ? data.bookmarkedChapters
              : existingProg?.bookmarked_chapters || [],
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
