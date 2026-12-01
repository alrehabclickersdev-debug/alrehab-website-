export interface ParsedBulkChapter {
  title_ar: string;
  title_en: string;
  content_html: string;
  direction: 'rtl' | 'ltr' | 'auto';
  wordCount: number;
}

export function detectDirection(text: string): 'rtl' | 'ltr' {
  const plain = text.replace(/<[^>]+>/g, ' ');
  const arabicChars = (plain.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
  const latinChars = (plain.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= latinChars ? 'rtl' : 'ltr';
}

export function countWordsPlain(textOrHtml: string): number {
  const plain = textOrHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return 0;
  return plain.split(' ').filter(Boolean).length;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function plainTextToHtml(text: string): string {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks
    .map((block) => {
      if (/^###\s+/.test(block)) return `<h3>${escapeHtml(block.replace(/^###\s+/, ''))}</h3>`;
      if (/^##\s+/.test(block)) return `<h2>${escapeHtml(block.replace(/^##\s+/, ''))}</h2>`;
      if (/^#\s+/.test(block)) return `<h2>${escapeHtml(block.replace(/^#\s+/, ''))}</h2>`;
      if (/^>\s+/.test(block)) {
        return `<blockquote>${escapeHtml(block.replace(/^>\s+/gm, '')).replace(/\n/g, '<br/>')}</blockquote>`;
      }
      return `<p>${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');
}

const CHAPTER_HEADING_REGEX =
  /^(?:#{1,3}\s+.*|(?:الفصل|الباب|القسم|المقدمة|الخاتمة|تمهيد|مقدمة|خاتمة)\s*(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي عشر|الثاني عشر|\d+|[٠-٩]+)?(?:\s*[:\-–—].*)?|(?:chapter|part|prologue|epilogue|introduction|section)\s+(?:\d+|[IVXLCDM]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*[:\-–—].*)?)$/i;

/**
 * Splits a pasted book manuscript into structured chapters using detected
 * Arabic & English headings, always preserving every line for manual editing.
 */
export function parseBulkManuscript(rawText: string): ParsedBulkChapter[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const sections: { title: string; bodyLines: string[] }[] = [];
  let current: { title: string; bodyLines: string[] } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';

    const isExplicitHeading = trimmed.length > 0 && trimmed.length <= 120 && CHAPTER_HEADING_REGEX.test(trimmed);
    const isMarkdownHeading = /^#{1,2}\s+.{1,120}$/.test(trimmed);
    const isStandaloneShortTitle =
      prevBlank &&
      nextBlank &&
      trimmed.length >= 3 &&
      trimmed.length <= 70 &&
      !/[.،,؛!؟]$/.test(trimmed) &&
      /^(الفصل|الباب|القسم|Chapter|Part|\d+[\.\-:\s])/.test(trimmed);

    if (isExplicitHeading || isMarkdownHeading || isStandaloneShortTitle) {
      if (current && (current.bodyLines.join('').trim().length > 0 || current.title)) {
        sections.push(current);
      }
      const cleanTitle = trimmed.replace(/^#{1,3}\s+/, '').trim();
      current = { title: cleanTitle, bodyLines: [] };
    } else {
      if (!current) {
        current = { title: '', bodyLines: [] };
      }
      current.bodyLines.push(lines[i]);
    }
  }

  if (current && (current.bodyLines.join('').trim().length > 0 || current.title)) {
    sections.push(current);
  }

  // Fallback if no heading detected: split by large "---" dividers or treat as Chapter 1
  if (sections.length === 0) {
    return [
      {
        title_ar: 'الفصل الأول',
        title_en: 'Chapter 1',
        content_html: plainTextToHtml(normalized),
        direction: detectDirection(normalized),
        wordCount: countWordsPlain(normalized),
      },
    ];
  }

  return sections.map((sec, idx) => {
    const bodyText = sec.bodyLines.join('\n').trim();
    const dir = detectDirection(sec.title + ' ' + bodyText);
    const defaultAr = `الفصل ${idx + 1}`;
    const defaultEn = `Chapter ${idx + 1}`;
    const titleAr = sec.title ? (dir === 'rtl' ? sec.title : defaultAr) : defaultAr;
    const titleEn = sec.title ? (dir === 'ltr' ? sec.title : sec.title) : defaultEn;
    const html = plainTextToHtml(bodyText || sec.title);

    return {
      title_ar: dir === 'rtl' ? sec.title || defaultAr : defaultAr,
      title_en: dir === 'ltr' ? sec.title || defaultEn : titleEn,
      content_html: html,
      direction: dir,
      wordCount: countWordsPlain(html),
    };
  });
}

/**
 * Splits a sanitized HTML string into paragraph/block units suitable for
 * smooth, responsive page-like pagination without cutting inside paragraphs.
 */
export function splitHtmlIntoBlocks(html: string): string[] {
  if (!html || typeof window === 'undefined') {
    return html ? [html] : [];
  }
  const container = document.createElement('div');
  container.innerHTML = html;
  const blocks: string[] = [];

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const outer = el.outerHTML?.trim();
      if (outer) blocks.push(outer);
    } else if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent?.trim();
      if (txt) blocks.push(`<p>${escapeHtml(txt)}</p>`);
    }
  }

  return blocks.length > 0 ? blocks : html.trim() ? [`<p>${html}</p>`] : [];
}
