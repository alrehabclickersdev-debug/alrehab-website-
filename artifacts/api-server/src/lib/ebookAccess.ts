import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "../middleware/auth";
import { countWords, detectTextDirection, extractEmbeddedImageUrls, stripHtmlToText } from "./htmlSanitizer";
import { logger } from "./logger";

export interface BookAccessCheck {
  allowed: boolean;
  isPreview: boolean;
  reason?: string;
  book?: any;
  edition?: any;
  ownership?: any;
}

/**
 * Checks whether `authUser` can access the requested ebook.
 * - Regular users require: active non-revoked ownership + book.ebook_available = true
 *   + edition published (or book.ebook_status === 'published') + book.status === 'published'.
 * - Verified admins with `preview = true` can read draft/unpublished books.
 * - Never reveals detailed differences between "nonexistent" and "unauthorized" to callers.
 */
export async function checkEbookAccess(
  supabase: SupabaseClient,
  bookId: string,
  authUser: AuthenticatedUser,
  wantPreview: boolean = false
): Promise<BookAccessCheck> {
  const isAdminPreview = authUser.role === "admin" && wantPreview;

  const { data: book, error: bookErr } = await supabase
    .from("books")
    .select("id, title_ar, title_en, cover_url, language, status, ebook_available, ebook_price, ebook_status, author_id, authors(name_ar, name_en)")
    .eq("id", bookId)
    .maybeSingle();

  if (bookErr || !book) {
    return { allowed: false, isPreview: false, reason: "Book access denied" };
  }

  const { data: edition } = await supabase
    .from("ebook_editions")
    .select("*")
    .eq("book_id", bookId)
    .maybeSingle();

  if (isAdminPreview) {
    return { allowed: true, isPreview: true, book, edition };
  }

  const editionEnabled = edition ? edition.is_enabled === true : book.ebook_available === true;
  const editionStatus = edition ? edition.status : book.ebook_status;

  if (book.status !== "published" || !book.ebook_available || !editionEnabled || editionStatus !== "published") {
    return { allowed: false, isPreview: false, reason: "Ebook is not available" };
  }

  const { data: ownership, error: ownErr } = await supabase
    .from("ebook_ownership")
    .select("*")
    .eq("user_id", authUser.id)
    .eq("book_id", bookId)
    .eq("status", "active")
    .is("revoked_at", null)
    .maybeSingle();

  if (ownErr || !ownership) {
    return { allowed: false, isPreview: false, reason: "Purchase required" };
  }

  return { allowed: true, isPreview: false, book, edition, ownership };
}

/**
 * Recalculates total word count and estimated reading minutes from the single ebook_documents row.
 */
export async function recalculateEditionMetrics(supabase: SupabaseClient, bookId: string) {
  const { data: doc } = await supabase
    .from("ebook_documents")
    .select("word_count")
    .eq("book_id", bookId)
    .maybeSingle();

  const totalWords = Number(doc?.word_count || 0);
  const estimatedReadMinutes = totalWords > 0 ? Math.max(1, Math.ceil(totalWords / 180)) : 0;

  await supabase
    .from("ebook_editions")
    .update({
      total_words: totalWords,
      estimated_read_minutes: estimatedReadMinutes,
    })
    .eq("book_id", bookId);

  return { totalWords, estimatedReadMinutes };
}

/**
 * Loads the single continuous ebook document from `ebook_documents`.
 * If `ebook_documents` does not yet have a row for this book (e.g. legacy chapters existed),
 * safely merges any legacy chapters/sections in order into a single document without data loss.
 */
export async function resolveOrBackfillDocument(
  supabase: SupabaseClient,
  bookId: string,
  book?: any,
  edition?: any,
  includeDrafts = false
) {
  const { data: existingDoc, error: docErr } = await supabase
    .from("ebook_documents")
    .select("*")
    .eq("book_id", bookId)
    .maybeSingle();

  if (!docErr && existingDoc && existingDoc.content_html && existingDoc.content_html.trim().length > 0) {
    return existingDoc;
  }

  // Fallback check: safely merge any legacy chapters if present
  try {
    const { data: legacyChapters } = await supabase
      .from("ebook_chapters")
      .select("id, chapter_number, sort_order, title_ar, title_en, content_html, status")
      .eq("book_id", bookId)
      .order("sort_order", { ascending: true })
      .order("chapter_number", { ascending: true });

    if (legacyChapters && legacyChapters.length > 0) {
      const eligibleChapters = includeDrafts
        ? legacyChapters
        : legacyChapters.filter((ch: any) => ch.status === "published");

      if (eligibleChapters.length === 0) {
        return null;
      }

      const mergedHtml = eligibleChapters
        .map((ch: any) => {
          const title = (ch.title_ar || ch.title_en || "").trim();
          const heading = title ? `<h2>${title}</h2>\n` : "";
          return `${heading}${ch.content_html || ""}`;
        })
        .join("\n<hr />\n");

      const wordCount = countWords(mergedHtml);
      const direction = edition?.default_direction || detectTextDirection(mergedHtml);
      const status = edition?.status || book?.ebook_status || "draft";

      // Only persist automatic backfill into ebook_documents if no draft chapters were skipped,
      // so unpublished legacy draft chapters remain available for the admin editor.
      const hasSkippedDrafts = !includeDrafts && eligibleChapters.length < legacyChapters.length;

      if (!docErr && !hasSkippedDrafts) {
        const { data: backfilled } = await supabase
          .from("ebook_documents")
          .upsert(
            {
              book_id: bookId,
              edition_id: edition?.id || null,
              content_html: mergedHtml,
              content_text: stripHtmlToText(mergedHtml),
              content_format: "html",
              content_version: 1,
              direction,
              word_count: wordCount,
              status,
              embedded_images: extractEmbeddedImageUrls(mergedHtml),
            },
            { onConflict: "book_id" }
          )
          .select()
          .single();

        if (backfilled) {
          await recalculateEditionMetrics(supabase, bookId);
          return backfilled;
        }
      }

      return {
        id: existingDoc?.id || `virtual-${bookId}`,
        book_id: bookId,
        edition_id: edition?.id || null,
        content_html: mergedHtml,
        content_text: stripHtmlToText(mergedHtml),
        content_format: "html",
        content_version: 1,
        direction,
        word_count: wordCount,
        status,
        cover_url: book?.cover_url || null,
        embedded_images: extractEmbeddedImageUrls(mergedHtml),
        updated_at: new Date().toISOString(),
      };
    }
  } catch {
    // Legacy tables may not exist in fresh installations — safely ignore
  }

  return existingDoc || null;
}

/**
 * Atomically fulfills digital ownership when payment is confirmed,
 * OR revokes ownership if an order is cancelled / refunded / failed.
 * Idempotent: safe against duplicate execution.
 */
export async function fulfillOrRevokeOrder(
  supabase: SupabaseClient,
  orderId: string,
  newStatus: "pending" | "paid" | "delivered" | "cancelled" | "refunded",
  actorId?: string,
  providerRef?: string
) {
  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select("id, user_id, status, payment_status, order_items(book_id, format, quantity)")
    .eq("id", orderId)
    .maybeSingle();

  if (orderErr || !order) {
    throw new Error("Order not found");
  }

  const isConfirmedPayment = newStatus === "paid" || newStatus === "delivered";
  const isRevokedStatus = newStatus === "cancelled" || newStatus === "refunded";

  const nextPaymentStatus = isConfirmedPayment
    ? "verified"
    : newStatus === "refunded"
      ? "refunded"
      : newStatus === "cancelled"
        ? "failed"
        : "pending";

  const nextOrderStatus = newStatus === "refunded" ? "cancelled" : newStatus;

  const orderUpdate: Record<string, any> = {
    status: nextOrderStatus,
    payment_status: nextPaymentStatus,
  };
  if (isConfirmedPayment && order.payment_status !== "verified") {
    orderUpdate.payment_confirmed_at = new Date().toISOString();
  }
  if (providerRef) {
    orderUpdate.payment_provider_ref = providerRef;
  }

  const { error: updErr } = await supabase
    .from("orders")
    .update(orderUpdate)
    .eq("id", orderId);

  if (updErr) {
    throw updErr;
  }

  const items = (order as any).order_items || [];
  const digitalBookItems = items.filter((item: any) => item.format === "ebook" || item.format === "both");

  if (isConfirmedPayment && digitalBookItems.length > 0) {
    const nowIso = new Date().toISOString();
    const ownershipRows = digitalBookItems.map((item: any) => ({
      user_id: order.user_id,
      book_id: item.book_id,
      order_id: order.id,
      grant_type: item.format === "both" ? "bundle" : "purchase",
      status: "active",
      granted_by: actorId || null,
      granted_at: nowIso,
      revoked_at: null,
      revoke_reason: null,
    }));

    const { error: ownErr } = await supabase
      .from("ebook_ownership")
      .upsert(ownershipRows, { onConflict: "user_id,book_id" });

    if (ownErr) {
      logger.error({ error: ownErr.message, orderId }, "Failed to upsert ebook_ownership");
      throw ownErr;
    }

    const libraryRows = digitalBookItems.map((item: any) => ({
      user_id: order.user_id,
      book_id: item.book_id,
      acquired_at: nowIso,
    }));
    await supabase
      .from("user_library")
      .upsert(libraryRows, { onConflict: "user_id,book_id" });
  }

  if (isRevokedStatus) {
    const nowIso = new Date().toISOString();
    const { error: revErr } = await supabase
      .from("ebook_ownership")
      .update({
        status: "revoked",
        revoked_at: nowIso,
        revoke_reason: newStatus === "refunded" ? "Order refunded" : "Order cancelled",
      })
      .eq("order_id", orderId)
      .eq("status", "active");

    if (revErr) {
      logger.error({ error: revErr.message, orderId }, "Failed to revoke ebook_ownership");
      throw revErr;
    }
  }

  return {
    orderId,
    status: nextOrderStatus,
    paymentStatus: nextPaymentStatus,
    digitalItemsCount: digitalBookItems.length,
  };
}
