/**
 * Server-side HTML sanitizer & text utilities for protected ebook content.
 * Strips dangerous tags/attributes while preserving safe editorial markup.
 */

const ALLOWED_IMG_SRC = /^(https?:\/\/|\/uploads\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i;

export function sanitizeChapterHTML(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let html = rawHtml
    // Remove script, style, iframe, object, embed, link, meta, base, form tags and contents where applicable
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<\/?(?:iframe|object|embed|applet|base|link|meta|form|input|button|textarea|select|svg|math)\b[^>]*>/gi, "")
    // Remove inline event handlers (onclick, onerror, onload, etc.)
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*[^\s>]+/gi, "")
    // Strip javascript:, vbscript:, data:text/html URIs
    .replace(/(href|src)\s*=\s*"([^"]*)"/gi, (_m, attr, val) => {
      const clean = val.trim();
      if (attr.toLowerCase() === "src") {
        return ALLOWED_IMG_SRC.test(clean) ? `src="${clean}"` : 'src=""';
      }
      if (/^(https?:\/\/|mailto:|#)/i.test(clean)) {
        return `href="${clean}" rel="noopener noreferrer"`;
      }
      return 'href="#"';
    })
    .replace(/(href|src)\s*=\s*'([^']*)'/gi, (_m, attr, val) => {
      const clean = val.trim();
      if (attr.toLowerCase() === "src") {
        return ALLOWED_IMG_SRC.test(clean) ? `src="${clean}"` : 'src=""';
      }
      if (/^(https?:\/\/|mailto:|#)/i.test(clean)) {
        return `href="${clean}" rel="noopener noreferrer"`;
      }
      return 'href="#"';
    });

  // Restrict inline style attributes strictly to safe editorial properties (text-align, direction)
  html = html.replace(/\s+style\s*=\s*"([^"]*)"/gi, (_m, styleStr) => {
    const safeDecls: string[] = [];
    for (const part of styleStr.split(";")) {
      const [propRaw, valRaw] = part.split(":");
      if (!propRaw || !valRaw) continue;
      const prop = propRaw.trim().toLowerCase();
      const val = valRaw.trim().toLowerCase();
      if (prop === "text-align" && ["left", "right", "center", "justify", "start", "end"].includes(val)) {
        safeDecls.push(`text-align: ${val}`);
      }
      if (prop === "direction" && ["rtl", "ltr"].includes(val)) {
        safeDecls.push(`direction: ${val}`);
      }
    }
    return safeDecls.length > 0 ? ` style="${safeDecls.join("; ")}"` : "";
  });

  return html.trim();
}

export function stripHtmlToText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countWords(htmlOrText: string): number {
  const text = stripHtmlToText(htmlOrText);
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

export function detectTextDirection(text: string): "rtl" | "ltr" {
  const plain = stripHtmlToText(text);
  const arabicChars = (plain.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
  const latinChars = (plain.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= latinChars ? "rtl" : "ltr";
}

export function isValidUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}
