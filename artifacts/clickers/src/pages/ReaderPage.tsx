import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRoute, Link, useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen, Bookmark, BookmarkCheck, ArrowLeft, ArrowRight,
  ChevronLeft, ChevronRight, Settings, List, X, Minus, Plus,
  Maximize2, Minimize2, Lock, ShieldAlert, Clock, Type
} from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useAuth } from '@/contexts/useAuth';
import { sanitizeHTML } from '@/lib/sanitize';
import { splitHtmlIntoBlocks } from '@/lib/ebookUtils';
import {
  ebookApi,
  type EbookChapterMeta,
  type EbookChapterContent,
  type ReaderPreferencesData,
  type ReaderTheme,
  type ReaderFontFamily,
  type ReaderWidth,
  type ReaderMargin,
  type WatermarkData,
} from '@/services/ebook.api';

const THEME_STYLES: Record<ReaderTheme, { bg: string; surface: string; text: string; muted: string; border: string; accent: string }> = {
  light: {
    bg: '#FDF8F0',
    surface: '#FFFAF4',
    text: '#2A1215',
    muted: '#8B5A65',
    border: '#E8C9C9',
    accent: '#8B0025',
  },
  sepia: {
    bg: '#F4E8D1',
    surface: '#FAF0DC',
    text: '#3D2314',
    muted: '#7E5E49',
    border: '#DFCBB0',
    accent: '#7A162B',
  },
  dark: {
    bg: '#14090C',
    surface: '#1F0E13',
    text: '#F2E6D8',
    muted: '#B59B9F',
    border: '#3B1C24',
    accent: '#E8D5A3',
  },
};

const FONT_FAMILIES: Record<ReaderFontFamily, { labelAr: string; labelEn: string; css: string }> = {
  alexandria: { labelAr: 'الإسكندرية (حديث)', labelEn: 'Alexandria', css: "'Alexandria', 'IBM Plex Sans Arabic', sans-serif" },
  amiri: { labelAr: 'أميري (أدبي كلاسيكي)', labelEn: 'Amiri (Literary)', css: "'Amiri', Georgia, serif" },
  cairo: { labelAr: 'القاهرة', labelEn: 'Cairo', css: "'Cairo', sans-serif" },
  'ibm-arabic': { labelAr: 'IBM العربي', labelEn: 'IBM Plex Arabic', css: "'IBM Plex Sans Arabic', sans-serif" },
  serif: { labelAr: 'كلاسيك (Serif)', labelEn: 'Classic Serif', css: "'Cinzel', Georgia, 'Amiri', serif" },
  inter: { labelAr: 'Inter (لاتيني)', labelEn: 'Inter', css: "'Inter', 'Alexandria', sans-serif" },
};

const WIDTH_PX: Record<ReaderWidth, number> = {
  narrow: 560,
  medium: 700,
  wide: 880,
};

const MARGIN_PX: Record<ReaderMargin, number> = {
  compact: 18,
  comfortable: 34,
  generous: 56,
};

export function ReaderPage() {
  const { isRTL, language } = useLanguage();
  const { user, isLoading: authLoading } = useAuth();
  const [, params] = useRoute('/reader/:id');
  const [location] = useLocation();
  const bookId = params?.id || '';

  const wantPreview = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('preview') === '1';
  }, [location]);

  // Access & Data State
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [accessError, setAccessError] = useState<'none' | 'auth' | 'forbidden' | 'not_found'>('none');
  const [book, setBook] = useState<any>(null);
  const [edition, setEdition] = useState<any>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [chapters, setChapters] = useState<EbookChapterMeta[]>([]);
  const [currentChapterId, setCurrentChapterId] = useState<string | null>(null);
  const [chapterData, setChapterData] = useState<EbookChapterContent | null>(null);
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [watermark, setWatermark] = useState<WatermarkData | null>(null);
  const [bookmarkedChapters, setBookmarkedChapters] = useState<string[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Reader Preferences
  const [prefs, setPrefs] = useState<ReaderPreferencesData>({
    theme: 'light',
    font_family: 'amiri',
    font_size: 20,
    line_height: 1.95,
    reading_width: 'medium',
    margin_size: 'comfortable',
  });
  const [dirOverride, setDirOverride] = useState<'auto' | 'rtl' | 'ltr'>('auto');

  // Pagination State
  const [pages, setPages] = useState<string[][]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pageDirAnim, setPageDirAnim] = useState<1 | -1>(1);
  const pendingRestorePageRef = useRef<number | null>(null);

  // UI Controls
  const [showTOC, setShowTOC] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [watermarkShift, setWatermarkShift] = useState(0);
  const [watermarkTime, setWatermarkTime] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [privacyVeil, setPrivacyVeil] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const measureHostRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const prefSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 1. Load Manifest & Check Server Authorization
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setAccessError('auth');
      setLoadingManifest(false);
      return;
    }
    if (!bookId) {
      setAccessError('not_found');
      setLoadingManifest(false);
      return;
    }

    let cancelled = false;
    setLoadingManifest(true);
    setAccessError('none');

    ebookApi
      .getManifest(bookId, wantPreview)
      .then((res) => {
        if (cancelled) return;
        setBook(res.book);
        setEdition(res.edition);
        setIsPreviewMode(res.isPreview);
        setChapters(res.chapters || []);
        setWatermark(res.watermark);
        if (res.preferences) {
          setPrefs(res.preferences);
        }
        if (res.progress?.bookmarked_chapters) {
          setBookmarkedChapters(res.progress.bookmarked_chapters);
        }

        const list = res.chapters || [];
        if (list.length > 0) {
          const savedChapter = res.progress?.chapter_id && list.some((c) => c.id === res.progress.chapter_id)
            ? res.progress.chapter_id
            : list[0].id;
          pendingRestorePageRef.current = res.progress?.chapter_id === savedChapter ? Number(res.progress?.page_index || 0) : 0;
          setCurrentChapterId(savedChapter);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (err?.status === 401) setAccessError('auth');
        else if (err?.status === 403) setAccessError('forbidden');
        else setAccessError('not_found');
      })
      .finally(() => {
        if (!cancelled) setLoadingManifest(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, user?.id, authLoading, wantPreview]);

  // 2. Fetch Single Protected Chapter On Demand
  useEffect(() => {
    if (!bookId || !currentChapterId || !user || accessError !== 'none') return;
    let cancelled = false;
    setLoadingChapter(true);

    ebookApi
      .getChapter(bookId, currentChapterId, wantPreview)
      .then((res) => {
        if (cancelled) return;
        setChapterData(res.chapter);
        setWatermark(res.watermark);
        setDirOverride('auto');
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (err?.status === 403) setAccessError('forbidden');
      })
      .finally(() => {
        if (!cancelled) setLoadingChapter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, currentChapterId, user?.id, wantPreview, accessError]);

  // Combined Chapter + Sections sanitized HTML
  const combinedHtml = useMemo(() => {
    if (!chapterData) return '';
    const parts: string[] = [];
    if (chapterData.content_html) {
      parts.push(sanitizeHTML(chapterData.content_html));
    }
    for (const sec of chapterData.sections || []) {
      const secTitle = (chapterData.direction === 'ltr' ? sec.title_en || sec.title_ar : sec.title_ar || sec.title_en) || '';
      if (secTitle) {
        parts.push(`<h2 class="reader-section-heading">${secTitle}</h2>`);
      }
      if (sec.content_html) {
        parts.push(sanitizeHTML(sec.content_html));
      }
    }
    return parts.join('\n');
  }, [chapterData]);

  const effectiveDirection: 'rtl' | 'ltr' = useMemo(() => {
    if (dirOverride !== 'auto') return dirOverride;
    if (chapterData?.direction === 'rtl' || chapterData?.direction === 'ltr') return chapterData.direction;
    return book?.language === 'en' ? 'ltr' : 'rtl';
  }, [dirOverride, chapterData?.direction, book?.language]);

  // 3. Dynamic Page-Like Layout Calculation
  const computePages = useCallback(() => {
    if (!combinedHtml) {
      setPages([[]]);
      setCurrentPageIndex(0);
      return;
    }

    const blocks = splitHtmlIntoBlocks(combinedHtml);
    if (blocks.length === 0) {
      setPages([[]]);
      setCurrentPageIndex(0);
      return;
    }

    const host = measureHostRef.current;
    if (!host) {
      setPages([blocks]);
      return;
    }

    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const marginPx = viewportW < 640 ? 16 : MARGIN_PX[prefs.margin_size];
    const targetWidth = Math.min(WIDTH_PX[prefs.reading_width], Math.max(260, viewportW - marginPx * 2 - 24));
    const maxPageHeight = Math.max(300, viewportH - 220);

    host.style.width = `${targetWidth}px`;
    host.style.fontFamily = FONT_FAMILIES[prefs.font_family].css;
    host.style.fontSize = `${prefs.font_size}px`;
    host.style.lineHeight = String(prefs.line_height);
    host.dir = effectiveDirection;

    const builtPages: string[][] = [];
    let currentPageBlocks: string[] = [];

    for (let i = 0; i < blocks.length; i++) {
      const candidate = [...currentPageBlocks, blocks[i]];
      host.innerHTML = candidate.join('');
      const h = host.scrollHeight;

      if (h > maxPageHeight && currentPageBlocks.length > 0) {
        builtPages.push(currentPageBlocks);
        currentPageBlocks = [blocks[i]];
      } else {
        currentPageBlocks = candidate;
      }
    }

    if (currentPageBlocks.length > 0) {
      builtPages.push(currentPageBlocks);
    }

    host.innerHTML = '';

    setPages((prevPages) => {
      const targetIndex =
        pendingRestorePageRef.current !== null
          ? Math.min(pendingRestorePageRef.current, Math.max(0, builtPages.length - 1))
          : prevPages.length > 1
            ? Math.min(Math.round((currentPageIndex / Math.max(1, prevPages.length - 1)) * Math.max(0, builtPages.length - 1)), builtPages.length - 1)
            : 0;
      pendingRestorePageRef.current = null;
      setCurrentPageIndex(Math.max(0, targetIndex));
      return builtPages;
    });
  }, [combinedHtml, prefs.font_family, prefs.font_size, prefs.line_height, prefs.reading_width, prefs.margin_size, effectiveDirection]);

  useEffect(() => {
    const t = setTimeout(computePages, 40);
    const onResize = () => computePages();
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
  }, [computePages]);

  // 4. Overall Book Progress Computation & Auto-Save
  const currentChapterIndex = chapters.findIndex((c) => c.id === currentChapterId);
  const currentChapterMeta = currentChapterIndex >= 0 ? chapters[currentChapterIndex] : null;
  const totalPages = Math.max(1, pages.length);

  const overallProgressPercent = useMemo(() => {
    if (chapters.length === 0 || currentChapterIndex < 0) return 0;
    const chapterWeight = 1 / chapters.length;
    const pageFraction = (currentPageIndex + 1) / totalPages;
    return Math.min(100, Math.round((currentChapterIndex * chapterWeight + chapterWeight * pageFraction) * 100));
  }, [chapters.length, currentChapterIndex, currentPageIndex, totalPages]);

  const sendProgressUpdate = useCallback(
    async (deltaSeconds = 0, startNew = false) => {
      if (!bookId || !currentChapterId || !user || isPreviewMode || accessError !== 'none') return;
      try {
        const res = await ebookApi.saveProgress(bookId, {
          chapterId: currentChapterId,
          chapterNumber: currentChapterMeta?.chapter_number || currentChapterIndex + 1 || 1,
          pageIndex: currentPageIndex,
          totalPagesInChapter: totalPages,
          scrollRatio: Number(((currentPageIndex + 1) / totalPages).toFixed(4)),
          progressPercent: overallProgressPercent,
          bookmarkedChapters,
          sessionId,
          durationDeltaSeconds: deltaSeconds,
          startNewSession: startNew,
        });
        if (res.sessionId && res.sessionId !== sessionId) {
          setSessionId(res.sessionId);
        }
      } catch {
        // Silent retry on next save cycle
      }
    },
    [bookId, currentChapterId, user, isPreviewMode, accessError, currentChapterMeta?.chapter_number, currentChapterIndex, currentPageIndex, totalPages, overallProgressPercent, bookmarkedChapters, sessionId]
  );

  // Start initial reading session once manifest + chapter loaded
  const startedSessionRef = useRef(false);
  useEffect(() => {
    if (!loadingChapter && chapterData && !startedSessionRef.current && !isPreviewMode) {
      startedSessionRef.current = true;
      sendProgressUpdate(0, true);
    }
  }, [loadingChapter, chapterData, isPreviewMode, sendProgressUpdate]);

  // Debounced save whenever page/chapter/bookmarks change
  useEffect(() => {
    if (!chapterData || isPreviewMode) return;
    if (progressSaveTimerRef.current) clearTimeout(progressSaveTimerRef.current);
    progressSaveTimerRef.current = setTimeout(() => {
      sendProgressUpdate(0, false);
    }, 1500);
    return () => {
      if (progressSaveTimerRef.current) clearTimeout(progressSaveTimerRef.current);
    };
  }, [currentChapterId, currentPageIndex, bookmarkedChapters]);

  // Reading Duration Heartbeat (every 25s while tab visible)
  useEffect(() => {
    if (!chapterData || isPreviewMode) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendProgressUpdate(25, false);
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [chapterData, isPreviewMode, sendProgressUpdate]);

  // Save Preferences (debounced)
  const updatePrefs = (patch: Partial<ReaderPreferencesData>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (prefSaveTimerRef.current) clearTimeout(prefSaveTimerRef.current);
      prefSaveTimerRef.current = setTimeout(() => {
        if (user) {
          ebookApi.savePreferences(next).catch(() => {});
        }
      }, 900);
      return next;
    });
  };

  // 5. Navigation Helpers
  const goToChapter = (chapterId: string, startAtLastPage = false) => {
    pendingRestorePageRef.current = startAtLastPage ? 99999 : 0;
    setCurrentChapterId(chapterId);
    setShowTOC(false);
  };

  const handleNextPage = useCallback(() => {
    if (currentPageIndex < totalPages - 1) {
      setPageDirAnim(1);
      setCurrentPageIndex((p) => p + 1);
      stageRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (currentChapterIndex >= 0 && currentChapterIndex < chapters.length - 1) {
      setPageDirAnim(1);
      goToChapter(chapters[currentChapterIndex + 1].id, false);
    }
  }, [currentPageIndex, totalPages, currentChapterIndex, chapters]);

  const handlePrevPage = useCallback(() => {
    if (currentPageIndex > 0) {
      setPageDirAnim(-1);
      setCurrentPageIndex((p) => p - 1);
      stageRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (currentChapterIndex > 0) {
      setPageDirAnim(-1);
      goToChapter(chapters[currentChapterIndex - 1].id, true);
    }
  }, [currentPageIndex, currentChapterIndex, chapters]);

  // Keyboard navigation + Anti-Copy Shortcut Blocking
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      if (ctrlOrMeta && ['c', 'x', 'a', 's', 'p', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        setSecurityNotice(isRTL ? 'النسخ والطباعة معطلان لحماية حقوق المؤلف ودار الرحاب.' : 'Copying & printing are disabled to protect author copyright.');
        setTimeout(() => setSecurityNotice(null), 2600);
        return;
      }
      if (e.key === 'PrintScreen') {
        setPrivacyVeil(true);
        setSecurityNotice(isRTL ? 'هذا المحتوى محمي بحقوق النشر الرقمية ومسجل برمز حسابك.' : 'This content is protected and watermarked with your account reference.');
        setTimeout(() => {
          setPrivacyVeil(false);
          setSecurityNotice(null);
        }, 2200);
        return;
      }
      if (e.key === 'ArrowLeft') {
        effectiveDirection === 'rtl' ? handleNextPage() : handlePrevPage();
      } else if (e.key === 'ArrowRight') {
        effectiveDirection === 'rtl' ? handlePrevPage() : handleNextPage();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNextPage, handlePrevPage, effectiveDirection, isRTL]);

  // Periodic Watermark Position Shift & Timestamp Update
  useEffect(() => {
    const timer = setInterval(() => {
      setWatermarkShift((s) => (s + 1) % 6);
      setWatermarkTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 16000);
    return () => clearInterval(timer);
  }, []);

  // Fullscreen Toggle
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore if unsupported
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleBookmark = () => {
    if (!currentChapterId) return;
    setBookmarkedChapters((prev) =>
      prev.includes(currentChapterId) ? prev.filter((id) => id !== currentChapterId) : [...prev, currentChapterId]
    );
  };

  const th = THEME_STYLES[prefs.theme];
  const isBookmarked = currentChapterId ? bookmarkedChapters.includes(currentChapterId) : false;

  // Loading & Access Gates
  if (authLoading || loadingManifest) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#FDF8F0] font-arabic text-[#8B0025]">
        <div className="w-12 h-12 rounded-full border-4 border-[#E8C9C9] border-t-[#8B0025] animate-spin" />
        <p className="text-sm font-bold">{isRTL ? 'جاري التحقق من ترخيص القراءة وتحضير الكتاب...' : 'Verifying access & preparing ebook...'}</p>
      </div>
    );
  }

  if (accessError === 'auth') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FDF8F0] p-6 font-arabic">
        <div className="max-w-md w-full bg-[#FFFAF4] border border-[#E8C9C9] rounded-3xl p-8 text-center shadow-xl">
          <Lock size={48} className="mx-auto mb-4 text-[#8B0025]" />
          <h1 className="text-2xl font-black text-[#8B0025] mb-2">{isRTL ? 'تسجيل الدخول مطلوب' : 'Authentication Required'}</h1>
          <p className="text-sm text-[#8B5A65] mb-6">
            {isRTL ? 'يرجى تسجيل الدخول بحسابك لقراءة الكتب الإلكترونية المملوكة لك.' : 'Please sign in to read your purchased ebooks.'}
          </p>
          <Link href="/auth">
            <button className="w-full py-3.5 rounded-full bg-[#8B0025] text-[#FFFAF4] font-bold text-sm hover:bg-[#6B0020]">
              {isRTL ? 'تسجيل الدخول' : 'Sign In'}
            </button>
          </Link>
        </div>
      </div>
    );
  }

  if (accessError === 'forbidden' || accessError === 'not_found') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FDF8F0] p-6 font-arabic">
        <div className="max-w-md w-full bg-[#FFFAF4] border border-[#E8C9C9] rounded-3xl p-8 text-center shadow-xl">
          <ShieldAlert size={48} className="mx-auto mb-4 text-[#8B0025]" />
          <h1 className="text-2xl font-black text-[#8B0025] mb-2">
            {accessError === 'forbidden'
              ? (isRTL ? 'المحتوى متاح للمشترين فقط' : 'Purchase Required')
              : (isRTL ? 'الكتاب غير متاح حالياً' : 'Ebook Unavailable')}
          </h1>
          <p className="text-sm text-[#8B5A65] mb-6 leading-relaxed">
            {accessError === 'forbidden'
              ? (isRTL ? 'للوصول إلى قراءة هذا الكتاب الإلكتروني، يرجى شراء النسخة الرقمية أولاً.' : 'Purchase the digital ebook edition to unlock full access inside Dar Al-Rehab Reader.')
              : (isRTL ? 'لم نتمكن من العثور على هذا الكتاب الإلكتروني أو لم يتم نشره بعد.' : 'This ebook edition could not be found or is not yet published.')}
          </p>
          <div className="flex flex-col gap-3">
            {bookId && (
              <Link href={`/book/${bookId}`}>
                <button className="w-full py-3.5 rounded-full bg-[#8B0025] text-[#FFFAF4] font-bold text-sm hover:bg-[#6B0020]">
                  {isRTL ? 'الانتقال إلى صفحة الكتاب والشراء' : 'View Book & Purchase Ebook'}
                </button>
              </Link>
            )}
            <Link href="/my-library">
              <button className="w-full py-3 rounded-full bg-[#F9EDE8] text-[#8B0025] font-bold text-sm border border-[#E8C9C9]">
                {isRTL ? 'العودة إلى مكتبتي الرقمية' : 'Back to My Library'}
              </button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const bookTitle = language === 'ar' ? book?.title_ar : book?.title_en;
  const currentBlocks = pages[currentPageIndex] || [];
  const marginPx = MARGIN_PX[prefs.margin_size];
  const widthPx = WIDTH_PX[prefs.reading_width];

  const watermarkOffsets = [
    { x: '8%', y: '18%' },
    { x: '16%', y: '26%' },
    { x: '6%', y: '34%' },
    { x: '20%', y: '22%' },
    { x: '12%', y: '30%' },
    { x: '14%', y: '16%' },
  ];
  const wmPos = watermarkOffsets[watermarkShift % watermarkOffsets.length];

  return (
    <>
      {/* Print Block Notice */}
      <div className="protected-print-notice hidden min-h-screen items-center justify-center p-12 text-center font-arabic">
        <div>
          <h1 className="text-2xl font-bold mb-2">دار الرحاب للنشر والتوزيع</h1>
          <p>طباعة هذا المحتوى غير مصرح بها بموجب حقوق الملكية الفكرية.</p>
        </div>
      </div>

      <div
        ref={stageRef}
        onCopy={(e) => e.preventDefault()}
        onCut={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className="protected-reader-stage min-h-screen flex flex-col relative transition-colors duration-300"
        style={{ backgroundColor: th.bg, color: th.text }}
        dir={effectiveDirection}
      >
        {/* Offscreen Measurement Container for Responsive Pagination */}
        <div
          ref={measureHostRef}
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 pointer-events-none opacity-0 [&>p]:mb-5 [&>h1]:text-2xl [&>h1]:font-black [&>h1]:mb-4 [&>h2]:text-xl [&>h2]:font-bold [&>h2]:mb-3 [&>h3]:text-lg [&>h3]:font-bold [&>h3]:mb-2 [&>blockquote]:border-r-4 [&>blockquote]:pr-4 [&>blockquote]:my-5 [&>blockquote]:italic"
        />

        {/* Top Reader Toolbar */}
        <header
          className="sticky top-0 z-40 border-b backdrop-blur-md transition-colors"
          style={{ backgroundColor: `${th.surface}EE`, borderColor: th.border }}
        >
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3" dir={isRTL ? 'rtl' : 'ltr'}>
            <div className="flex items-center gap-3 min-w-0">
              <Link href={isPreviewMode ? `/admin/books/${bookId}/ebook` : '/my-library'}>
                <button
                  className="p-2 rounded-xl hover:opacity-75 transition-opacity flex-shrink-0"
                  style={{ color: th.text, backgroundColor: `${th.border}40` }}
                  title={isRTL ? 'خروج من القارئ' : 'Exit Reader'}
                >
                  {isRTL ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}
                </button>
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-black text-sm truncate font-arabic">{bookTitle}</p>
                  {isPreviewMode && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 text-[10px] font-black">
                      {isRTL ? 'وضع المعاينة' : 'PREVIEW'}
                    </span>
                  )}
                </div>
                <p className="text-xs truncate font-arabic" style={{ color: th.muted }}>
                  {currentChapterMeta
                    ? (language === 'ar' ? currentChapterMeta.title_ar || currentChapterMeta.title_en : currentChapterMeta.title_en || currentChapterMeta.title_ar)
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {edition?.estimated_read_minutes ? (
                <span className="hidden md:inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full" style={{ color: th.muted, backgroundColor: `${th.border}35` }}>
                  <Clock size={12} />
                  <span>{overallProgressPercent}%</span>
                </span>
              ) : null}

              <button
                onClick={toggleBookmark}
                className="p-2 rounded-xl hover:opacity-80 transition-all"
                style={{ color: isBookmarked ? th.accent : th.text }}
                title={isRTL ? 'إشارة مرجعية' : 'Bookmark Chapter'}
              >
                {isBookmarked ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
              </button>

              <button
                onClick={() => setShowTOC(true)}
                className="p-2 rounded-xl hover:opacity-80 transition-all"
                style={{ color: showTOC ? th.accent : th.text }}
                title={isRTL ? 'فهرس الفصول' : 'Table of Contents'}
              >
                <List size={18} />
              </button>

              <button
                onClick={() => setShowSettings((v) => !v)}
                className="p-2 rounded-xl hover:opacity-80 transition-all"
                style={{ color: showSettings ? th.accent : th.text }}
                title={isRTL ? 'إعدادات القراءة' : 'Reader Settings'}
              >
                <Settings size={18} />
              </button>

              <button
                onClick={toggleFullscreen}
                className="hidden sm:flex p-2 rounded-xl hover:opacity-80 transition-all"
                style={{ color: th.text }}
                title={isRTL ? 'ملء الشاشة' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
            </div>
          </div>

          {/* Reading Progress Bar */}
          <div className="h-1 w-full" style={{ backgroundColor: `${th.border}55` }}>
            <div
              className="h-full transition-all duration-500"
              style={{ width: `${overallProgressPercent}%`, backgroundColor: th.accent }}
            />
          </div>
        </header>

        {/* Security Notice Banner */}
        <AnimatePresence>
          {securityNotice && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full shadow-xl text-xs font-bold font-arabic flex items-center gap-2"
              style={{ backgroundColor: '#8B0025', color: '#FFFAF4', border: '1px solid #E8D5A3' }}
            >
              <Lock size={14} className="text-[#E8D5A3]" />
              <span>{securityNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Reading Stage + Dynamic Watermark */}
        <main
          className="flex-1 flex flex-col justify-between relative overflow-hidden"
          onTouchStart={(e) => { touchStartXRef.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const diff = e.changedTouches[0].clientX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(diff) < 48) return;
            if (effectiveDirection === 'rtl') {
              diff > 0 ? handleNextPage() : handlePrevPage();
            } else {
              diff < 0 ? handleNextPage() : handlePrevPage();
            }
          }}
        >
          {/* Subtle Dynamic Anti-Leak Watermark Overlay */}
          {watermark && (
            <div
              className="pointer-events-none select-none fixed inset-0 z-20 overflow-hidden transition-all duration-1000"
              aria-hidden="true"
            >
              <div
                className="absolute grid grid-cols-2 gap-24 opacity-[0.055] transition-all duration-1000 rotate-[-24deg]"
                style={{ left: wmPos.x, top: wmPos.y, width: '90vw' }}
              >
                {[0, 1, 2, 3].map((tile) => (
                  <div key={tile} className="text-xs font-mono leading-snug tracking-wider whitespace-nowrap" style={{ color: th.text }}>
                    <div>{watermark.customerRef} • {watermark.emailMasked}</div>
                    <div>{watermark.bookTitleAr || watermark.bookTitleEn} • {watermarkTime}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Privacy Veil on PrintScreen detection */}
          {privacyVeil && (
            <div className="fixed inset-0 z-50 backdrop-blur-2xl bg-black/70 flex items-center justify-center text-white font-arabic p-6 text-center">
              <div>
                <Lock size={40} className="mx-auto mb-3 text-[#E8D5A3]" />
                <p className="font-bold text-lg">محتوى رقمي محمي — دار الرحاب للنشر والتوزيع</p>
              </div>
            </div>
          )}

          {/* Paginated Book Sheet */}
          <div className="flex-1 flex flex-col items-center justify-start py-8 sm:py-12 relative z-10 w-full">
            <div
              className="w-full mx-auto transition-all duration-300"
              style={{
                maxWidth: `${widthPx + marginPx * 2}px`,
                paddingLeft: `${marginPx}px`,
                paddingRight: `${marginPx}px`,
              }}
            >
              {chapters.length === 0 ? (
                <div className="text-center py-24 font-arabic" style={{ color: th.muted }}>
                  {isRTL ? 'لا توجد فصول منشورة في هذا الكتاب الإلكتروني بعد.' : 'No published chapters are available in this ebook yet.'}
                </div>
              ) : loadingChapter ? (
                <div className="py-24 flex flex-col items-center gap-3">
                  <div className="w-8 h-8 rounded-full border-3 border-t-transparent animate-spin" style={{ borderColor: th.accent }} />
                  <p className="text-xs font-bold font-arabic" style={{ color: th.muted }}>{isRTL ? 'جاري تحميل الفصل...' : 'Loading chapter...'}</p>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.article
                    key={`${currentChapterId}-${currentPageIndex}`}
                    initial={{ opacity: 0, x: pageDirAnim * (effectiveDirection === 'rtl' ? -18 : 18) }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: pageDirAnim * (effectiveDirection === 'rtl' ? 18 : -18) }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    dir={effectiveDirection}
                  >
                    {/* Chapter Header on First Page */}
                    {currentPageIndex === 0 && chapterData && (
                      <div className="mb-8 pb-6 border-b text-center" style={{ borderColor: `${th.border}70` }}>
                        {chapterData.cover_url && (
                          <img
                            src={chapterData.cover_url}
                            alt=""
                            className="w-full max-h-60 object-cover rounded-2xl mb-6 shadow-md"
                          />
                        )}
                        <p className="text-xs font-bold uppercase tracking-[0.2em] mb-2 font-arabic" style={{ color: th.accent }}>
                          {effectiveDirection === 'rtl' ? `الفصل ${chapterData.chapter_number}` : `Chapter ${chapterData.chapter_number}`}
                        </p>
                        <h1
                          className="text-2xl sm:text-3xl font-black mb-2"
                          style={{ fontFamily: FONT_FAMILIES[prefs.font_family].css, color: th.text }}
                        >
                          {effectiveDirection === 'rtl'
                            ? chapterData.title_ar || chapterData.title_en
                            : chapterData.title_en || chapterData.title_ar}
                        </h1>
                        {(chapterData.description_ar || chapterData.description_en) && (
                          <p className="text-sm italic mt-2" style={{ color: th.muted }}>
                            {effectiveDirection === 'rtl'
                              ? chapterData.description_ar || chapterData.description_en
                              : chapterData.description_en || chapterData.description_ar}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Page Content */}
                    <div
                      className={`max-w-none [&>p]:mb-5 [&>h1]:text-2xl [&>h1]:font-black [&>h1]:mb-4 [&>h2]:text-xl [&>h2]:font-bold [&>h2]:mb-3 [&>h2]:mt-6 [&>h3]:text-lg [&>h3]:font-bold [&>h3]:mb-2 [&>blockquote]:border-r-4 [&>blockquote]:pr-4 [&>blockquote]:my-5 [&>blockquote]:italic [&>ul]:list-disc [&>ul]:pr-6 [&>ol]:list-decimal [&>ol]:pr-6 ${effectiveDirection === 'rtl' ? 'text-right' : 'text-left'}`}
                      style={{
                        fontFamily: FONT_FAMILIES[prefs.font_family].css,
                        fontSize: `${prefs.font_size}px`,
                        lineHeight: prefs.line_height,
                        color: th.text,
                      }}
                      dangerouslySetInnerHTML={{ __html: currentBlocks.join('') }}
                    />
                  </motion.article>
                </AnimatePresence>
              )}
            </div>
          </div>

          {/* Bottom Page-Turning & Chapter Footer */}
          {chapters.length > 0 && (
            <footer
              className="sticky bottom-0 z-30 border-t backdrop-blur-md"
              style={{ backgroundColor: `${th.surface}EE`, borderColor: th.border }}
            >
              <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-4" dir={effectiveDirection}>
                <button
                  onClick={handlePrevPage}
                  disabled={currentPageIndex === 0 && currentChapterIndex <= 0}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-30 font-arabic"
                  style={{ backgroundColor: `${th.border}50`, color: th.text }}
                >
                  {effectiveDirection === 'rtl' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                  <span>
                    {currentPageIndex === 0 && currentChapterIndex > 0
                      ? (effectiveDirection === 'rtl' ? 'الفصل السابق' : 'Prev Chapter')
                      : (effectiveDirection === 'rtl' ? 'الصفحة السابقة' : 'Prev Page')}
                  </span>
                </button>

                <div className="text-center font-arabic">
                  <p className="text-xs font-bold" style={{ color: th.text }}>
                    {effectiveDirection === 'rtl'
                      ? `صفحة ${currentPageIndex + 1} من ${totalPages}`
                      : `Page ${currentPageIndex + 1} of ${totalPages}`}
                  </p>
                  <p className="text-[10px]" style={{ color: th.muted }}>
                    {effectiveDirection === 'rtl'
                      ? `الفصل ${currentChapterIndex + 1} / ${chapters.length} • ${overallProgressPercent}% مكتمل`
                      : `Chapter ${currentChapterIndex + 1} / ${chapters.length} • ${overallProgressPercent}% complete`}
                  </p>
                </div>

                <button
                  onClick={handleNextPage}
                  disabled={currentPageIndex >= totalPages - 1 && currentChapterIndex >= chapters.length - 1}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-30 font-arabic"
                  style={{ backgroundColor: th.accent, color: prefs.theme === 'dark' ? '#14090C' : '#FFFAF4' }}
                >
                  <span>
                    {currentPageIndex >= totalPages - 1 && currentChapterIndex < chapters.length - 1
                      ? (effectiveDirection === 'rtl' ? 'الفصل التالي' : 'Next Chapter')
                      : (effectiveDirection === 'rtl' ? 'الصفحة التالية' : 'Next Page')}
                  </span>
                  {effectiveDirection === 'rtl' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>
              </div>
            </footer>
          )}
        </main>

        {/* Table of Contents Drawer */}
        <AnimatePresence>
          {showTOC && (
            <motion.div className="fixed inset-0 z-50 flex justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setShowTOC(false)} />
              <motion.aside
                className="relative z-10 w-80 max-w-[90vw] h-full overflow-y-auto p-6 shadow-2xl border-l"
                style={{ backgroundColor: th.surface, borderColor: th.border, color: th.text }}
                initial={{ x: 320 }}
                animate={{ x: 0 }}
                exit={{ x: 320 }}
                dir={isRTL ? 'rtl' : 'ltr'}
              >
                <div className="flex items-center justify-between mb-5 pb-4 border-b" style={{ borderColor: th.border }}>
                  <h3 className="font-black text-base font-arabic">{isRTL ? 'محتويات الكتاب' : 'Table of Contents'}</h3>
                  <button onClick={() => setShowTOC(false)} className="p-1.5 rounded-lg opacity-70 hover:opacity-100"><X size={18} /></button>
                </div>

                {/* Book Card in TOC */}
                <div className="flex items-center gap-3 mb-6 p-3 rounded-2xl" style={{ backgroundColor: `${th.border}30` }}>
                  {book?.cover_url ? (
                    <img src={book.cover_url} alt={bookTitle} className="w-12 h-16 object-cover rounded-lg flex-shrink-0" />
                  ) : (
                    <div className="w-12 h-16 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${th.border}50` }}><BookOpen size={18} /></div>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-xs line-clamp-2 font-arabic">{bookTitle}</p>
                    <p className="text-[11px] mt-1 font-arabic" style={{ color: th.muted }}>
                      {overallProgressPercent}% {isRTL ? 'مكتمل' : 'complete'}
                    </p>
                  </div>
                </div>

                {/* Chapter + Section List */}
                <div className="space-y-1.5">
                  {chapters.map((ch) => {
                    const active = ch.id === currentChapterId;
                    const marked = bookmarkedChapters.includes(ch.id);
                    return (
                      <div key={ch.id}>
                        <button
                          onClick={() => goToChapter(ch.id)}
                          className="w-full p-3 rounded-xl text-xs font-bold font-arabic flex items-center justify-between gap-2 transition-all text-start"
                          style={{
                            backgroundColor: active ? `${th.accent}20` : 'transparent',
                            color: active ? th.accent : th.text,
                          }}
                        >
                          <span className="truncate">
                            {ch.chapter_number}. {language === 'ar' ? ch.title_ar || ch.title_en : ch.title_en || ch.title_ar}
                          </span>
                          {marked && <BookmarkCheck size={13} className="flex-shrink-0" />}
                        </button>
                        {(ch.sections || []).length > 0 && (
                          <div className="pr-5 pl-3 space-y-1 mb-1">
                            {(ch.sections || []).map((sec: any, idx: number) => (
                              <button
                                key={sec.id || idx}
                                onClick={() => goToChapter(ch.id)}
                                className="w-full py-1 px-2 text-[11px] text-start truncate rounded opacity-75 hover:opacity-100"
                                style={{ color: th.muted }}
                              >
                                • {language === 'ar' ? sec.title_ar || sec.title_en : sec.title_en || sec.title_ar}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Typography & Appearance Settings Sheet */}
        <AnimatePresence>
          {showSettings && (
            <motion.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setShowSettings(false)} />
              <motion.div
                className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl border max-h-[88vh] overflow-y-auto"
                style={{ backgroundColor: th.surface, borderColor: th.border, color: th.text }}
                initial={{ y: 60, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 60, opacity: 0 }}
                dir={isRTL ? 'rtl' : 'ltr'}
              >
                <div className="flex items-center justify-between mb-5 pb-3 border-b" style={{ borderColor: th.border }}>
                  <h3 className="font-black text-base font-arabic flex items-center gap-2">
                    <Type size={17} style={{ color: th.accent }} />
                    <span>{isRTL ? 'تخصيص تجربة القراءة' : 'Reading Preferences'}</span>
                  </h3>
                  <button onClick={() => setShowSettings(false)} className="p-1.5 rounded-lg opacity-70 hover:opacity-100"><X size={18} /></button>
                </div>

                <div className="space-y-5 font-arabic">
                  {/* Theme */}
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: th.muted }}>{isRTL ? 'مظهر القراءة' : 'Color Theme'}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { key: 'light', label: isRTL ? 'نهاري' : 'Light' },
                          { key: 'sepia', label: isRTL ? 'سيبيا (ورقي)' : 'Sepia' },
                          { key: 'dark', label: isRTL ? 'ليلي' : 'Dark' },
                        ] as { key: ReaderTheme; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          onClick={() => updatePrefs({ theme: opt.key })}
                          className="p-3 rounded-2xl border-2 flex flex-col items-center gap-1.5 transition-all"
                          style={{
                            backgroundColor: THEME_STYLES[opt.key].bg,
                            color: THEME_STYLES[opt.key].text,
                            borderColor: prefs.theme === opt.key ? th.accent : THEME_STYLES[opt.key].border,
                          }}
                        >
                          <div className="w-5 h-5 rounded-full" style={{ backgroundColor: THEME_STYLES[opt.key].text }} />
                          <span className="text-xs font-bold">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Family */}
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: th.muted }}>{isRTL ? 'نوع الخط' : 'Font Family'}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(FONT_FAMILIES) as ReaderFontFamily[]).map((fk) => (
                        <button
                          key={fk}
                          onClick={() => updatePrefs({ font_family: fk })}
                          className="py-2 px-3 rounded-xl border text-xs font-bold text-start transition-all"
                          style={{
                            fontFamily: FONT_FAMILIES[fk].css,
                            borderColor: prefs.font_family === fk ? th.accent : th.border,
                            backgroundColor: prefs.font_family === fk ? `${th.accent}15` : 'transparent',
                          }}
                        >
                          {isRTL ? FONT_FAMILIES[fk].labelAr : FONT_FAMILIES[fk].labelEn}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size */}
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-2">
                      <span style={{ color: th.muted }}>{isRTL ? 'حجم الخط' : 'Font Size'}</span>
                      <span>{prefs.font_size}px</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => updatePrefs({ font_size: Math.max(14, prefs.font_size - 1) })}
                        className="w-10 h-10 rounded-xl border flex items-center justify-center"
                        style={{ borderColor: th.border }}
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        type="range"
                        min="14"
                        max="30"
                        value={prefs.font_size}
                        onChange={(e) => updatePrefs({ font_size: Number(e.target.value) })}
                        className="flex-1 accent-[#8B0025]"
                      />
                      <button
                        onClick={() => updatePrefs({ font_size: Math.min(30, prefs.font_size + 1) })}
                        className="w-10 h-10 rounded-xl border flex items-center justify-center"
                        style={{ borderColor: th.border }}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Line Height */}
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-2">
                      <span style={{ color: th.muted }}>{isRTL ? 'تباعد الأسطر' : 'Line Spacing'}</span>
                      <span>{prefs.line_height.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="1.4"
                      max="2.6"
                      step="0.05"
                      value={prefs.line_height}
                      onChange={(e) => updatePrefs({ line_height: Number(e.target.value) })}
                      className="w-full accent-[#8B0025]"
                    />
                  </div>

                  {/* Reading Width */}
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: th.muted }}>{isRTL ? 'عرض عمود القراءة' : 'Reading Width'}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { key: 'narrow', label: isRTL ? 'ضيق' : 'Narrow' },
                          { key: 'medium', label: isRTL ? 'متوسط' : 'Medium' },
                          { key: 'wide', label: isRTL ? 'عريض' : 'Wide' },
                        ] as { key: ReaderWidth; label: string }[]
                      ).map((w) => (
                        <button
                          key={w.key}
                          onClick={() => updatePrefs({ reading_width: w.key })}
                          className="py-2 rounded-xl border text-xs font-bold"
                          style={{
                            borderColor: prefs.reading_width === w.key ? th.accent : th.border,
                            backgroundColor: prefs.reading_width === w.key ? `${th.accent}15` : 'transparent',
                          }}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Margins */}
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: th.muted }}>{isRTL ? 'الهوامش الجانبية' : 'Page Margins'}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { key: 'compact', label: isRTL ? 'ضيقة' : 'Compact' },
                          { key: 'comfortable', label: isRTL ? 'مريحة' : 'Comfortable' },
                          { key: 'generous', label: isRTL ? 'واسعة' : 'Generous' },
                        ] as { key: ReaderMargin; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.key}
                          onClick={() => updatePrefs({ margin_size: m.key })}
                          className="py-2 rounded-xl border text-xs font-bold"
                          style={{
                            borderColor: prefs.margin_size === m.key ? th.accent : th.border,
                            backgroundColor: prefs.margin_size === m.key ? `${th.accent}15` : 'transparent',
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Manual RTL/LTR Direction Override */}
                  <div>
                    <p className="text-xs font-bold mb-2" style={{ color: th.muted }}>{isRTL ? 'اتجاه النص' : 'Text Direction'}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(['auto', 'rtl', 'ltr'] as const).map((d) => (
                        <button
                          key={d}
                          onClick={() => setDirOverride(d)}
                          className="py-2 rounded-xl border text-xs font-bold uppercase"
                          style={{
                            borderColor: dirOverride === d ? th.accent : th.border,
                            backgroundColor: dirOverride === d ? `${th.accent}15` : 'transparent',
                          }}
                        >
                          {d === 'auto' ? (isRTL ? 'تلقائي' : 'Auto') : d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
