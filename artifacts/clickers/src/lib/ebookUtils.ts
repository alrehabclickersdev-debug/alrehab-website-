export interface DocumentBlock {
  index: number;
  html: string;
  textLength: number;
  startCharOffset: number;
  endCharOffset: number;
  tagName: string;
  isSplittableText: boolean;
  isHeading?: boolean;
  isSpacer?: boolean;
  plainText: string;
  blockAlign?: string | null;
  blockDir?: 'rtl' | 'ltr' | null;
}

export interface PaginatedPage {
  pageIndex: number;
  blocks: DocumentBlock[];
  startBlockIndex: number;
  endBlockIndex: number;
  startCharOffset: number;
  endCharOffset: number;
}

export interface PaginationGeometry {
  contentWidthPx: number;
  maxPageHeightPx: number;
  lineHeightPx: number;
  firstPageReservedHeightPx?: number;
}

export function detectDirection(text: string): 'rtl' | 'ltr' {
  const plain = text.replace(/<[^>]+>/g, ' ');
  const arabicChars = (plain.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
  const latinChars = (plain.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= latinChars ? 'rtl' : 'ltr';
}

export function countWordsPlain(textOrHtml: string): number {
  const plain = textOrHtml.replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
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
      if (/^#\s+/.test(block)) return `<h1>${escapeHtml(block.replace(/^#\s+/, ''))}</h1>`;
      if (/^>\s+/.test(block)) {
        return `<blockquote>${escapeHtml(block.replace(/^>\s+/gm, '')).replace(/\n/g, '<br/>')}</blockquote>`;
      }
      return `<p>${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');
}

function normalizeTextContent(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Strips Microsoft Word / Google Docs empty spacer tags (`<o:p>`, empty bookmark anchors,
 * empty spans, and excessive `&nbsp;` runs) from a cloned DOM block without altering visible prose.
 */
function cleanWordElement(el: HTMLElement): void {
  // Remove Word XML tags such as <o:p>
  el.querySelectorAll('o\\:p').forEach((op) => op.remove());
  for (const child of Array.from(el.getElementsByTagName('*'))) {
    if (child.tagName.toLowerCase().includes(':')) {
      child.remove();
    }
  }

  // Remove empty bookmark anchors <a name="..."></a>
  el.querySelectorAll('a').forEach((a) => {
    if (!normalizeTextContent(a.textContent || '') && !a.querySelector('img')) {
      a.remove();
    }
  });

  // Remove redundant inline Word formatting attributes that conflict with reader theme
  el.removeAttribute('style');
  const alignAttr = el.getAttribute('align');
  if (alignAttr && ['center', 'left', 'right', 'justify'].includes(alignAttr.toLowerCase())) {
    el.style.textAlign = alignAttr.toLowerCase();
  }

  for (const child of Array.from(el.querySelectorAll('*')) as HTMLElement[]) {
    const styleAlign = child.style?.textAlign;
    const tag = child.tagName.toUpperCase();
    if (tag === 'SPAN' || tag === 'FONT') {
      const txt = normalizeTextContent(child.textContent || '');
      if (!txt && !child.querySelector('img')) {
        child.remove();
        continue;
      }
      child.removeAttribute('lang');
      child.removeAttribute('class');
      child.removeAttribute('style');
      if (styleAlign) child.style.textAlign = styleAlign;
    }
  }
}

interface RawFlatBlock {
  html: string;
  tagName: string;
  text: string;
  isSplittableText: boolean;
  isHeading: boolean;
  isEmptySpacer: boolean;
  blockAlign: string | null;
  blockDir: 'rtl' | 'ltr' | null;
}

function flattenElementNodes(parent: Node): RawFlatBlock[] {
  const items: RawFlatBlock[] = [];

  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = normalizeTextContent(node.textContent || '');
      if (txt) {
        items.push({
          html: `<p>${escapeHtml(txt)}</p>`,
          tagName: 'P',
          text: txt,
          isSplittableText: true,
          isHeading: false,
          isEmptySpacer: false,
          blockAlign: null,
          blockDir: null,
        });
      }
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const origEl = node as HTMLElement;
    const tag = origEl.tagName.toUpperCase();

    if (tag === 'O:P' || tag === 'STYLE' || tag === 'SCRIPT' || tag === 'META' || tag === 'LINK') {
      continue;
    }

    // Unwrap wrapper <div>s when they contain nested block elements so long manuscripts flow cleanly
    if (tag === 'DIV' && origEl.querySelector('p, div, h1, h2, h3, h4, h5, h6, blockquote, ul, ol, hr, img')) {
      items.push(...flattenElementNodes(origEl));
      continue;
    }

    const el = origEl.cloneNode(true) as HTMLElement;
    const explicitStyleAlign = origEl.style?.textAlign || null;
    const explicitAttrAlign = origEl.getAttribute('align') || null;
    const explicitDir = origEl.getAttribute('dir')?.toLowerCase();
    const blockDir: 'rtl' | 'ltr' | null =
      explicitDir === 'rtl' || explicitDir === 'ltr' ? explicitDir : null;
    const blockAlign = (explicitStyleAlign || explicitAttrAlign || '').toLowerCase() || null;

    cleanWordElement(el);
    if (blockAlign && ['center', 'left', 'right', 'justify'].includes(blockAlign)) {
      el.style.textAlign = blockAlign;
    }

    const hasImg = tag === 'IMG' || Boolean(el.querySelector('img'));
    const isDivider = tag === 'HR';
    const isHeading = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag);
    const text = normalizeTextContent(el.textContent || '');

    if (!text && !hasImg && !isDivider) {
      // Empty Word spacer paragraph (<p><o:p>&nbsp;</o:p></p> or <p><br></p>)
      if (!isHeading) {
        items.push({
          html: '',
          tagName: 'SPACER',
          text: '',
          isSplittableText: false,
          isHeading: false,
          isEmptySpacer: true,
          blockAlign: null,
          blockDir: null,
        });
      }
      continue;
    }

    // Strip leading/trailing &nbsp; entities inside paragraph text while preserving tags cleanly
    const outer = el.outerHTML
      .replace(/(&nbsp;\s*){2,}/gi, ' ')
      .replace(/^(<[^>]+>)\s*(?:&nbsp;|\u00a0)+/i, '$1')
      .trim();

    if (!outer) continue;

    const canSplit =
      !hasImg &&
      !isDivider &&
      !isHeading &&
      ['P', 'DIV', 'BLOCKQUOTE'].includes(tag) &&
      text.length > 0 &&
      !el.querySelector('ul, ol, table');

    items.push({
      html: outer,
      tagName: tag,
      text,
      isSplittableText: canSplit,
      isHeading,
      isEmptySpacer: false,
      blockAlign,
      blockDir,
    });
  }

  return items;
}

/**
 * Extracts ordered, normalized semantic blocks with deterministic cumulative character offsets
 * from a complete ebook HTML document. Cleans Microsoft Word empty-paragraph bloat so
 * multi-paragraph manuscripts flow densely like a real printed book or Word document.
 */
export function extractDocumentBlocks(html: string): DocumentBlock[] {
  if (!html || !html.trim()) return [];

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const stripped = normalizeTextContent(html.replace(/<[^>]+>/g, ' '));
    return [
      {
        index: 0,
        html,
        textLength: stripped.length,
        startCharOffset: 0,
        endCharOffset: stripped.length,
        tagName: 'P',
        isSplittableText: false,
        plainText: stripped,
      },
    ];
  }

  const container = document.createElement('div');
  container.innerHTML = html;
  const rawNodes = flattenElementNodes(container);

  const blocks: DocumentBlock[] = [];
  let cursor = 0;
  let consecutiveEmptyCount = 0;

  for (let i = 0; i < rawNodes.length; i++) {
    const item = rawNodes[i];

    if (item.isEmptySpacer) {
      consecutiveEmptyCount += 1;
      continue;
    }

    // Only keep at most a single subtle visual pause when the manuscript had 3+ blank lines
    // between two real non-heading content blocks (never at document start or before headings).
    if (consecutiveEmptyCount >= 3 && blocks.length > 0 && !item.isHeading && !blocks[blocks.length - 1].isHeading) {
      blocks.push({
        index: blocks.length,
        html: '<div class="ebook-scene-spacer" aria-hidden="true"></div>',
        textLength: 0,
        startCharOffset: cursor,
        endCharOffset: cursor,
        tagName: 'SPACER',
        isSplittableText: false,
        isSpacer: true,
        plainText: '',
      });
    }
    consecutiveEmptyCount = 0;

    const len = Math.max(1, item.text.length);
    blocks.push({
      index: blocks.length,
      html: item.html,
      textLength: len,
      startCharOffset: cursor,
      endCharOffset: cursor + len,
      tagName: item.tagName,
      isSplittableText: item.isSplittableText,
      isHeading: item.isHeading,
      blockAlign: item.blockAlign,
      blockDir: item.blockDir,
      plainText: item.text,
    });
    cursor += len;
  }

  return blocks;
}

function buildPartialParagraphHtml(
  tagName: string,
  textSlice: string,
  blockAlign?: string | null,
  blockDir?: 'rtl' | 'ltr' | null
): string {
  const tag = tagName === 'BLOCKQUOTE' ? 'blockquote' : 'p';
  const dirAttr = blockDir ? ` dir="${blockDir}"` : '';
  const alignAttr = blockAlign && ['center', 'left', 'right', 'justify'].includes(blockAlign)
    ? ` style="text-align: ${blockAlign}"`
    : '';
  return `<${tag}${dirAttr}${alignAttr}>${escapeHtml(textSlice)}</${tag}>`;
}

/**
 * Splits a block into sub-blocks at word boundaries without cutting words mid-character.
 */
export function splitBlockByWords(block: DocumentBlock, maxWordsPerPart = 140): DocumentBlock[] {
  const words = block.plainText.split(/\s+/).filter(Boolean);
  if (words.length <= maxWordsPerPart) return [block];

  const parts: DocumentBlock[] = [];
  let localOffset = block.startCharOffset;

  for (let i = 0; i < words.length; i += maxWordsPerPart) {
    const sliceText = words.slice(i, i + maxWordsPerPart).join(' ');
    const len = sliceText.length;
    parts.push({
      index: block.index,
      html: buildPartialParagraphHtml(block.tagName, sliceText, block.blockAlign, block.blockDir),
      textLength: len,
      startCharOffset: localOffset,
      endCharOffset: localOffset + len,
      tagName: block.tagName,
      isSplittableText: true,
      blockAlign: block.blockAlign,
      blockDir: block.blockDir,
      plainText: sliceText,
    });
    localOffset += len + 1;
  }

  return parts;
}

function splitSingleBlockAtWordIndex(
  block: DocumentBlock,
  words: string[],
  splitWordIndex: number
): { prefix: DocumentBlock; suffix: DocumentBlock } {
  const prefixText = words.slice(0, splitWordIndex).join(' ');
  const suffixText = words.slice(splitWordIndex).join(' ');

  const prefixLen = Math.max(1, prefixText.length);
  const splitCharOffset = Math.min(block.endCharOffset, block.startCharOffset + prefixLen);

  return {
    prefix: {
      index: block.index,
      html: buildPartialParagraphHtml(block.tagName, prefixText, block.blockAlign, block.blockDir),
      textLength: prefixLen,
      startCharOffset: block.startCharOffset,
      endCharOffset: splitCharOffset,
      tagName: block.tagName,
      isSplittableText: false,
      blockAlign: block.blockAlign,
      blockDir: block.blockDir,
      plainText: prefixText,
    },
    suffix: {
      index: block.index,
      html: buildPartialParagraphHtml(block.tagName, suffixText, block.blockAlign, block.blockDir),
      textLength: Math.max(1, suffixText.length),
      startCharOffset: splitCharOffset,
      endCharOffset: block.endCharOffset,
      tagName: block.tagName,
      isSplittableText: true,
      blockAlign: block.blockAlign,
      blockDir: block.blockDir,
      plainText: suffixText,
    },
  };
}

/**
 * Measures rendered block elements incrementally inside `measureHost` and packs them
 * tightly into full, Word-style book pages based on actual measured DOM heights.
 * - Splits overflowing paragraphs at exact word boundaries via binary search
 * - Prevents orphan headings at the bottom of a page
 * - Avoids single tiny trailing lines where possible
 */
export function paginateBlocksMeasured(
  blocks: DocumentBlock[],
  measureHost: HTMLElement,
  geometry: PaginationGeometry
): PaginatedPage[] {
  if (blocks.length === 0) return [];

  const { maxPageHeightPx, lineHeightPx, firstPageReservedHeightPx = 0 } = geometry;
  const minSplitSpacePx = Math.max(lineHeightPx * 2.1, 48);

  const queue: DocumentBlock[] = [...blocks];
  const pages: PaginatedPage[] = [];

  const createDomNode = (blk: DocumentBlock): HTMLElement => {
    const tmp = document.createElement('div');
    tmp.innerHTML = blk.html;
    const node = tmp.firstElementChild as HTMLElement | null;
    if (node) return node;
    const p = document.createElement('p');
    p.textContent = blk.plainText;
    return p;
  };

  let guard = 0;
  const maxIterations = Math.max(2000, blocks.length * 12);

  while (queue.length > 0 && guard < maxIterations) {
    guard += 1;
    measureHost.innerHTML = '';

    const pageLimitPx =
      pages.length === 0 && firstPageReservedHeightPx > 0
        ? Math.max(180, maxPageHeightPx - firstPageReservedHeightPx)
        : maxPageHeightPx;

    const pageBlocks: DocumentBlock[] = [];
    const pageNodes: HTMLElement[] = [];
    let currentHeight = 0;

    while (queue.length > 0 && guard < maxIterations) {
      guard += 1;
      const blk = queue[0];

      // Never start a page with an empty spacer
      if (pageBlocks.length === 0 && blk.isSpacer) {
        queue.shift();
        continue;
      }

      const node = createDomNode(blk);
      measureHost.appendChild(node);
      const nextHeight = measureHost.scrollHeight;

      if (nextHeight <= pageLimitPx) {
        // Heading keep-with-next protection: don't strand a heading on the very last line of a page
        if (blk.isHeading && pageBlocks.length > 0 && pageLimitPx - nextHeight < lineHeightPx * 2.1) {
          measureHost.removeChild(node);
          break;
        }

        queue.shift();
        pageBlocks.push(blk);
        pageNodes.push(node);
        currentHeight = nextHeight;
        continue;
      }

      // Does NOT fit whole -> remove probe child
      measureHost.removeChild(node);

      const remainingSpace = pageLimitPx - currentHeight;

      // Try splitting splittable text paragraph at word boundary to fill remaining page height
      if (blk.isSplittableText) {
        const words = blk.plainText.split(/\s+/).filter(Boolean);
        const canAttemptSplit =
          words.length >= 10 &&
          (pageBlocks.length === 0 || remainingSpace >= minSplitSpacePx);

        if (canAttemptSplit) {
          const probe = document.createElement(blk.tagName === 'BLOCKQUOTE' ? 'blockquote' : 'p');
          if (blk.blockDir) probe.dir = blk.blockDir;
          if (blk.blockAlign && ['center', 'left', 'right', 'justify'].includes(blk.blockAlign)) {
            probe.style.textAlign = blk.blockAlign;
          }
          measureHost.appendChild(probe);

          let lo = 1;
          let hi = words.length - 1;
          let best = 0;

          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            probe.textContent = words.slice(0, mid).join(' ');
            if (measureHost.scrollHeight <= pageLimitPx) {
              best = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }

          measureHost.removeChild(probe);

          const minWordsOnCurrentPage = pageBlocks.length === 0 ? 4 : 6;
          // Avoid leaving a single tiny widow fragment (< 5 words) on next page if easy to balance
          if (best >= minWordsOnCurrentPage && words.length - best < 5 && best > minWordsOnCurrentPage + 5) {
            best = Math.max(minWordsOnCurrentPage, words.length - 5);
          }

          if (best >= minWordsOnCurrentPage && best < words.length) {
            queue.shift();
            const { prefix, suffix } = splitSingleBlockAtWordIndex(blk, words, best);
            pageBlocks.push(prefix);
            queue.unshift(suffix);
            break;
          }
        }
      }

      // If page is still empty and an indivisible block (like tall image or short line block) overflowed,
      // place it alone on this page so pagination always terminates safely.
      if (pageBlocks.length === 0) {
        queue.shift();
        pageBlocks.push(blk);
      }

      break;
    }

    // Strip any trailing scene spacers at bottom of page
    while (pageBlocks.length > 0 && pageBlocks[pageBlocks.length - 1].isSpacer) {
      pageBlocks.pop();
    }

    if (pageBlocks.length > 0) {
      pages.push({
        pageIndex: pages.length,
        blocks: pageBlocks,
        startBlockIndex: pageBlocks[0].index,
        endBlockIndex: pageBlocks[pageBlocks.length - 1].index,
        startCharOffset: pageBlocks[0].startCharOffset,
        endCharOffset: pageBlocks[pageBlocks.length - 1].endCharOffset,
      });
    }
  }

  measureHost.innerHTML = '';
  return pages;
}

/**
 * Finds the best matching paginated page index for a saved content character offset
 * (falling back to blockIndex if needed), keeping the reader at the exact same passage
 * across font size, margin, width, and viewport recalculations.
 */
export function findPageForPosition(
  pages: PaginatedPage[],
  savedCharOffset: number,
  savedBlockIndex = 0
): number {
  if (!pages || pages.length === 0) return 0;

  if (savedCharOffset > 0) {
    const matchByChar = pages.findIndex(
      (p) => savedCharOffset >= p.startCharOffset && savedCharOffset < p.endCharOffset
    );
    if (matchByChar >= 0) return matchByChar;

    let bestIdx = 0;
    for (let i = 0; i < pages.length; i++) {
      if (pages[i].startCharOffset <= savedCharOffset) bestIdx = i;
      else break;
    }
    return bestIdx;
  }

  if (savedBlockIndex > 0) {
    const matchByBlock = pages.findIndex(
      (p) => savedBlockIndex >= p.startBlockIndex && savedBlockIndex <= p.endBlockIndex
    );
    if (matchByBlock >= 0) return matchByBlock;
  }

  return 0;
}
