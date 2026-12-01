import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRoute, Link, useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen, ArrowLeft, ArrowRight, ChevronLeft, ChevronRight,
  Settings, X, Minus, Plus, Maximize2, Minimize2,
  Lock, ShieldAlert, Clock, Type, Hash
} from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useAuth } from '@/contexts/useAuth';
import { sanitizeHTML } from '@/lib/sanitize';
import {
  extractDocumentBlocks,
  paginateBlocksMeasured,
  findPageForPosition,
  type DocumentBlock,
  type PaginatedPage,
} from '@/lib/ebookUtils';
import {
  ebookApi,
  type EbookDocumentData,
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
  narrow: 620,
  medium: 780,
  wide: 940,
};

const MARGIN_PX: Record<ReaderMargin, number> = {
  compact: 28,
  comfortable: 48,
  generous: 72,
};

function computeReaderGeometry(viewportW: number, viewportH: number, prefs: ReaderPreferencesData) {
  const isMobile = viewportW < 640;
  const horizMargin = isMobile
    ? prefs.margin_size === 'compact'
      ? 14
      : prefs.margin_size === 'generous'
      ? 24
      : 18
    : MARGIN_PX[prefs.margin_size];

  const desiredContentW = WIDTH_PX[prefs.reading_width];
  const outerAllowance = isMobile ? viewportW - 16 : viewportW - 32;
  const sheetOuterW = Math.min(outerAllowance, desiredContentW + horizMargin * 2);
  const contentWidthPx = Math.max(240, sheetOuterW - horizMargin * 2);

  const vertSheetPad = isMobile ? 18 : viewportH < 720 ? 22 : 28;
  const headerFooterChrome = isMobile ? 124 : 132;
  const sheetOuterH = Math.max(380, viewportH - headerFooterChrome);
  const folioReserve = 34;
  const maxPageHeightPx = Math.max(280, sheetOuterH - vertSheetPad * 2 - folioReserve);

  return {
    sheetOuterW,
    sheetOuterH,
    horizMargin,
    vertSheetPad,
    contentWidthPx,
    maxPageHeightPx,
  };
}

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

  // Access & Document State
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [accessError, setAccessError] = useState<'none' | 'auth' | 'forbidden' | 'not_found'>('none');
  const [book, setBook] = useState<any>(null);
  const [docData, setDocData] = useState<EbookDocumentData | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [watermark, setWatermark] = useState<WatermarkData | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Stable reading position anchor (survives font/width/viewport reflow)
  const anchorPosRef = useRef<{ charOffset: number; blockIndex: number }>({ charOffset: 0, blockIndex: 0 });
  const [savedInitialPosLoaded, setSavedInitialPosLoaded] = useState(false);

  // Reader Preferences
  const [prefs, setPrefs] = useState<ReaderPreferencesData>({
    theme: 'light',
    font_family: 'amiri',
    font_size: 18,
    line_height: 1.8,
    reading_width: 'medium',
    margin_size: 'comfortable',
  });
  const [dirOverride, setDirOverride] = useState<'auto' | 'rtl' | 'ltr'>('auto');
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  // Dynamic Pagination State
  const [pages, setPages] = useState<PaginatedPage[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pageDirAnim, setPageDirAnim] = useState<1 | -1>(1);

  // UI Controls
  const [showSettings, setShowSettings] = useState(false);
  const [showJumpPage, setShowJumpPage] = useState(false);
  const [jumpPageInput, setJumpPageInput] = useState('');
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

  // 1. Load Protected Single Document + Preferences + Saved Position
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setAccessError('auth');
      setLoadingDoc(false);
      return;
    }
    if (!bookId) {
      setAccessError('not_found');
      setLoadingDoc(false);
      return;
    }

    let cancelled = false;
    setLoadingDoc(true);
    setAccessError('none');

    ebookApi
      .getDocument(bookId, wantPreview)
      .then((res) => {
        if (cancelled) return;
        setBook(res.book);
        setDocData(res.document);
        setIsPreviewMode(res.isPreview);
        setWatermark(res.watermark);
        if (res.preferences) {
          setPrefs(res.preferences);
        }
        anchorPosRef.current = {
          charOffset: Number(res.progress?.char_offset || 0),
          blockIndex: Number(res.progress?.block_index || 0),
        };
        setSavedInitialPosLoaded(true);
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (err?.status === 401) setAccessError('auth');
        else if (err?.status === 403) setAccessError('forbidden');
        else setAccessError('not_found');
      })
      .finally(() => {
        if (!cancelled) setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, user?.id, authLoading, wantPreview]);

  // 2. Sanitized HTML & Semantic Blocks
  const sanitizedHtml = useMemo(() => {
    return docData?.content_html ? sanitizeHTML(docData.content_html) : '';
  }, [docData?.content_html]);

  const rawBlocks: DocumentBlock[] = useMemo(() => {
    return extractDocumentBlocks(sanitizedHtml);
  }, [sanitizedHtml]);

  const effectiveDirection: 'rtl' | 'ltr' = useMemo(() => {
    if (dirOverride !== 'auto') return dirOverride;
    if (docData?.direction === 'rtl' || docData?.direction === 'ltr') return docData.direction;
    return book?.language === 'en' ? 'ltr' : 'rtl';
  }, [dirOverride, docData?.direction, book?.language]);

  const geo = useMemo(
    () => computeReaderGeometry(viewportSize.w, viewportSize.h, prefs),
    [viewportSize.w, viewportSize.h, prefs]
  );

  // 3. Automatic Dynamic Pagination Engine (Measured Real DOM Height)
  const lastLayoutSigRef = useRef<string>('');
  const paginateDocument = useCallback(() => {
    if (rawBlocks.length === 0) {
      lastLayoutSigRef.current = '';
      setPages([]);
      setCurrentPageIndex(0);
      return;
    }

    const host = measureHostRef.current;
    if (!host) {
      setPages([
        {
          pageIndex: 0,
          blocks: rawBlocks,
          startBlockIndex: rawBlocks[0].index,
          endBlockIndex: rawBlocks[rawBlocks.length - 1].index,
          startCharOffset: rawBlocks[0].startCharOffset,
          endCharOffset: rawBlocks[rawBlocks.length - 1].endCharOffset,
        },
      ]);
      return;
    }

    const sig = `${docData?.content_version || 1}:${rawBlocks.length}:${geo.contentWidthPx}:${geo.maxPageHeightPx}:${prefs.font_family}:${prefs.font_size}:${prefs.line_height}:${effectiveDirection}`;
    if (lastLayoutSigRef.current === sig) return;
    lastLayoutSigRef.current = sig;

    host.style.width = `${geo.contentWidthPx}px`;
    host.style.fontFamily = FONT_FAMILIES[prefs.font_family].css;
    host.style.fontSize = `${prefs.font_size}px`;
    host.style.lineHeight = String(prefs.line_height);
    host.dir = effectiveDirection;

    const lineHeightPx = Math.max(20, prefs.font_size * prefs.line_height);
    const builtPages = paginateBlocksMeasured(rawBlocks, host, {
      contentWidthPx: geo.contentWidthPx,
      maxPageHeightPx: geo.maxPageHeightPx,
      lineHeightPx,
      firstPageReservedHeightPx: 92,
    });

    setPages(builtPages);

    const targetIdx = findPageForPosition(
      builtPages,
      anchorPosRef.current.charOffset,
      anchorPosRef.current.blockIndex
    );
    setCurrentPageIndex(targetIdx);
  }, [rawBlocks, docData?.content_version, geo.contentWidthPx, geo.maxPageHeightPx, prefs.font_family, prefs.font_size, prefs.line_height, effectiveDirection]);

  useEffect(() => {
    const onResize = () => {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!savedInitialPosLoaded && rawBlocks.length === 0) return;
    let cancelled = false;
    let rafId = 0;

    const run = () => {
      if (cancelled) return;
      rafId = requestAnimationFrame(() => {
        if (!cancelled) paginateDocument();
      });
    };

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(run).catch(run);
    } else {
      run();
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [paginateDocument, savedInitialPosLoaded, rawBlocks.length]);

  const totalPages = Math.max(1, pages.length);
  const currentPage = pages[currentPageIndex] || null;

  // Keep anchor updated whenever currentPageIndex changes intentionally
  useEffect(() => {
    if (currentPage) {
      anchorPosRef.current = {
        charOffset: currentPage.startCharOffset,
        blockIndex: currentPage.startBlockIndex,
      };
    }
  }, [currentPageIndex, currentPage?.startCharOffset]);

  const progressPercent = useMemo(() => {
    if (pages.length === 0) return 0;
    return Math.min(100, Math.round(((currentPageIndex + 1) / pages.length) * 100));
  }, [pages.length, currentPageIndex]);

  // 4. Save Content-Based Reading Position & Session Heartbeat
  const sendProgressUpdate = useCallback(
    async (deltaSeconds = 0, startNew = false) => {
      if (!bookId || !docData || !user || isPreviewMode || accessError !== 'none' || !currentPage) return;
      try {
        const res = await ebookApi.saveProgress(bookId, {
          blockIndex: currentPage.startBlockIndex,
          charOffset: currentPage.startCharOffset,
          totalBlocks: rawBlocks.length,
          contentVersion: docData.content_version || 1,
          pageIndex: currentPageIndex,
          totalPages,
          scrollRatio: Number(((currentPageIndex + 1) / totalPages).toFixed(4)),
          progressPercent,
          sessionId,
          durationDeltaSeconds: deltaSeconds,
          startNewSession: startNew,
        });
        if (res.sessionId && res.sessionId !== sessionId) {
          setSessionId(res.sessionId);
        }
      } catch {
        // Silent retry on next update cycle
      }
    },
    [bookId, docData, user, isPreviewMode, accessError, currentPage, rawBlocks.length, currentPageIndex, totalPages, progressPercent, sessionId]
  );

  const startedSessionRef = useRef(false);
  useEffect(() => {
    if (!loadingDoc && docData && currentPage && !startedSessionRef.current && !isPreviewMode) {
      startedSessionRef.current = true;
      sendProgressUpdate(0, true);
    }
  }, [loadingDoc, docData, currentPage, isPreviewMode, sendProgressUpdate]);

  useEffect(() => {
    if (!docData || !currentPage || isPreviewMode) return;
    if (progressSaveTimerRef.current) clearTimeout(progressSaveTimerRef.current);
    progressSaveTimerRef.current = setTimeout(() => {
      sendProgressUpdate(0, false);
    }, 1200);
    return () => {
      if (progressSaveTimerRef.current) clearTimeout(progressSaveTimerRef.current);
    };
  }, [currentPageIndex]);

  useEffect(() => {
    if (!docData || isPreviewMode) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendProgressUpdate(25, false);
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [docData, isPreviewMode, sendProgressUpdate]);

  const updatePrefs = (patch: Partial<ReaderPreferencesData>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (prefSaveTimerRef.current) clearTimeout(prefSaveTimerRef.current);
      prefSaveTimerRef.current = setTimeout(() => {
        if (user) {
          ebookApi.savePreferences(next).catch(() => {});
        }
      }, 800);
      return next;
    });
  };

  // 5. Page Navigation
  const goToPage = useCallback(
    (targetIdx: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, targetIdx));
      if (clamped === currentPageIndex) return;
      setPageDirAnim(clamped > currentPageIndex ? 1 : -1);
      setCurrentPageIndex(clamped);
      stageRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [totalPages, currentPageIndex]
  );

  const handleNextPage = useCallback(() => {
    if (currentPageIndex < totalPages - 1) goToPage(currentPageIndex + 1);
  }, [currentPageIndex, totalPages, goToPage]);

  const handlePrevPage = useCallback(() => {
    if (currentPageIndex > 0) goToPage(currentPageIndex - 1);
  }, [currentPageIndex, goToPage]);

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(jumpPageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed - 1);
    }
    setJumpPageInput('');
    setShowJumpPage(false);
  };

  // Keyboard navigation + Anti-Copy Shortcut Blocking
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;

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

  useEffect(() => {
    const timer = setInterval(() => {
      setWatermarkShift((s) => (s + 1) % 6);
      setWatermarkTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 16000);
    return () => clearInterval(timer);
  }, []);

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

  const th = THEME_STYLES[prefs.theme];

  if (authLoading || loadingDoc) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#FDF8F0] font-arabic text-[#8B0025]">
        <div className="w-12 h-12 rounded-full border-4 border-[#E8C9C9] border-t-[#8B0025] animate-spin" />
        <p className="text-sm font-bold">{isRTL ? 'جاري التحقق من ترخيص القراءة وتحضير الصفحات...' : 'Verifying access & preparing pages...'}</p>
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
        {/* Offscreen Measurement Container matching Reader Typography & Width */}
        <div
          ref={measureHostRef}
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 pointer-events-none opacity-0 reader-book-prose"
        />

        {/* Top Distraction-Free Reader Toolbar */}
        <header
          className="sticky top-0 z-40 border-b backdrop-blur-md transition-colors"
          style={{ backgroundColor: `${th.surface}EE`, borderColor: th.border }}
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2 flex items-center justify-between gap-3" dir={isRTL ? 'rtl' : 'ltr'}>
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
                      {isRTL ? 'معاينة' : 'PREVIEW'}
                    </span>
                  )}
                </div>
                <p className="text-xs truncate font-arabic" style={{ color: th.muted }}>
                  {pages.length > 0
                    ? (isRTL ? `صفحة ${currentPageIndex + 1} من ${totalPages} • ${progressPercent}%` : `Page ${currentPageIndex + 1} of ${totalPages} • ${progressPercent}%`)
                    : (isRTL ? 'دار الرحاب' : 'Dar Al-Rehab')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {docData?.estimated_read_minutes ? (
                <span className="hidden md:inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full" style={{ color: th.muted, backgroundColor: `${th.border}35` }}>
                  <Clock size={12} />
                  <span>{docData.estimated_read_minutes} {isRTL ? 'د' : 'm'}</span>
                </span>
              ) : null}

              {pages.length > 1 && (
                <button
                  onClick={() => setShowJumpPage((v) => !v)}
                  className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold hover:opacity-80 transition-all"
                  style={{ color: showJumpPage ? th.accent : th.text, backgroundColor: `${th.border}35` }}
                  title={isRTL ? 'الانتقال لصفحة محددة' : 'Jump to Page'}
                >
                  <Hash size={15} />
                  <span className="hidden sm:inline font-arabic">{isRTL ? 'انتقال' : 'Go to'}</span>
                </button>
              )}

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
              style={{ width: `${progressPercent}%`, backgroundColor: th.accent }}
            />
          </div>
        </header>

        {/* Jump to Page Popover */}
        <AnimatePresence>
          {showJumpPage && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="fixed top-20 left-1/2 -translate-x-1/2 z-50 p-4 rounded-2xl shadow-2xl border flex flex-col gap-3 w-72 font-arabic"
              style={{ backgroundColor: th.surface, borderColor: th.border, color: th.text }}
              dir={isRTL ? 'rtl' : 'ltr'}
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{isRTL ? `الانتقال إلى صفحة (1 - ${totalPages})` : `Jump to Page (1 - ${totalPages})`}</span>
                <button onClick={() => setShowJumpPage(false)}><X size={15} /></button>
              </div>
              <form onSubmit={handleJumpSubmit} className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpPageInput}
                  onChange={(e) => setJumpPageInput(e.target.value)}
                  placeholder={String(currentPageIndex + 1)}
                  className="flex-1 px-3 py-2 rounded-xl border text-sm font-bold focus:outline-none"
                  style={{ backgroundColor: th.bg, borderColor: th.border, color: th.text }}
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-black"
                  style={{ backgroundColor: th.accent, color: prefs.theme === 'dark' ? '#14090C' : '#FFFAF4' }}
                >
                  {isRTL ? 'انتقال' : 'Go'}
                </button>
              </form>
              <input
                type="range"
                min={0}
                max={Math.max(0, totalPages - 1)}
                value={currentPageIndex}
                onChange={(e) => goToPage(Number(e.target.value))}
                className="w-full accent-[#8B0025]"
              />
            </motion.div>
          )}
        </AnimatePresence>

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
          {/* Dynamic Anti-Leak Watermark Overlay */}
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

          {/* Paginated Word / Printed Book Sheet */}
          <div className="flex-1 flex flex-col items-center justify-start py-2.5 sm:py-4 px-2 sm:px-4 relative z-10 w-full">
            {pages.length === 0 ? (
              <div className="text-center py-24 font-arabic space-y-3" style={{ color: th.muted }}>
                <BookOpen size={40} className="mx-auto opacity-50" />
                <p className="font-bold text-base">
                  {isRTL ? 'لا يوجد محتوى مضاف لهذا الكتاب الإلكتروني بعد.' : 'No ebook content has been added yet.'}
                </p>
              </div>
            ) : (
              <div
                className="w-full mx-auto rounded-xl sm:rounded-2xl border shadow-[0_12px_40px_-14px_rgba(42,18,21,0.12)] flex flex-col justify-between transition-all duration-300"
                style={{
                  maxWidth: `${geo.sheetOuterW}px`,
                  minHeight: `${geo.sheetOuterH}px`,
                  backgroundColor: th.surface,
                  borderColor: th.border,
                  paddingLeft: `${geo.horizMargin}px`,
                  paddingRight: `${geo.horizMargin}px`,
                  paddingTop: `${geo.vertSheetPad}px`,
                  paddingBottom: `${Math.max(14, geo.vertSheetPad - 8)}px`,
                }}
              >
                <AnimatePresence mode="wait">
                  <motion.article
                    key={`${currentPageIndex}`}
                    initial={{ opacity: 0, x: pageDirAnim * (effectiveDirection === 'rtl' ? -14 : 14) }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: pageDirAnim * (effectiveDirection === 'rtl' ? 14 : -14) }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="flex-1 flex flex-col justify-start"
                    dir={effectiveDirection}
                  >
                    {/* Compact Title Header on Page 1 */}
                    {currentPageIndex === 0 && (
                      <div className="mb-4 pb-3 border-b text-center" style={{ borderColor: `${th.border}70` }}>
                        <h1
                          className="text-xl sm:text-2xl font-black mb-1"
                          style={{ fontFamily: FONT_FAMILIES[prefs.font_family].css, color: th.text }}
                        >
                          {bookTitle}
                        </h1>
                        {book?.authors && (
                          <p className="text-xs sm:text-sm font-bold" style={{ color: th.muted }}>
                            {language === 'ar' ? book.authors.name_ar : book.authors.name_en}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Current Page Blocks — Exact shared .reader-book-prose class */}
                    <div
                      data-testid="reader-page-content"
                      className={`reader-book-prose max-w-none ${effectiveDirection === 'rtl' ? 'text-right' : 'text-left'}`}
                      style={{
                        fontFamily: FONT_FAMILIES[prefs.font_family].css,
                        fontSize: `${prefs.font_size}px`,
                        lineHeight: prefs.line_height,
                        color: th.text,
                      }}
                      dangerouslySetInnerHTML={{
                        __html: (currentPage?.blocks || []).map((b) => b.html).join(''),
                      }}
                    />
                  </motion.article>
                </AnimatePresence>

                {/* Book Sheet Running Folio Footer */}
                <div
                  className="pt-2.5 mt-3 border-t flex items-center justify-between text-[11px] font-arabic select-none"
                  style={{ borderColor: `${th.border}55`, color: th.muted }}
                >
                  <span className="truncate max-w-[60%]">{bookTitle}</span>
                  <span className="font-bold">
                    {currentPageIndex + 1} / {totalPages}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Page Navigation Footer */}
          {pages.length > 0 && (
            <footer
              className="sticky bottom-0 z-30 border-t backdrop-blur-md"
              style={{ backgroundColor: `${th.surface}EE`, borderColor: th.border }}
            >
              <div className="max-w-5xl mx-auto px-4 py-2 flex items-center justify-between gap-4" dir={effectiveDirection}>
                <button
                  onClick={handlePrevPage}
                  disabled={currentPageIndex === 0}
                  data-testid="reader-prev-page"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-30 font-arabic"
                  style={{ backgroundColor: `${th.border}50`, color: th.text }}
                >
                  {effectiveDirection === 'rtl' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                  <span>{effectiveDirection === 'rtl' ? 'الصفحة السابقة' : 'Previous Page'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowJumpPage(true)}
                  className="text-center font-arabic px-3 py-1 rounded-xl hover:opacity-80 transition-opacity"
                  title={isRTL ? 'انقر للانتقال إلى صفحة معينة' : 'Click to jump to page'}
                >
                  <p className="text-xs font-bold" style={{ color: th.text }}>
                    {effectiveDirection === 'rtl'
                      ? `صفحة ${currentPageIndex + 1} من ${totalPages}`
                      : `Page ${currentPageIndex + 1} of ${totalPages}`}
                  </p>
                  <p className="text-[10px]" style={{ color: th.muted }}>
                    {progressPercent}% {effectiveDirection === 'rtl' ? 'مكتمل' : 'complete'}
                  </p>
                </button>

                <button
                  onClick={handleNextPage}
                  disabled={currentPageIndex >= totalPages - 1}
                  data-testid="reader-next-page"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-30 font-arabic"
                  style={{ backgroundColor: th.accent, color: prefs.theme === 'dark' ? '#14090C' : '#FFFAF4' }}
                >
                  <span>{effectiveDirection === 'rtl' ? 'الصفحة التالية' : 'Next Page'}</span>
                  {effectiveDirection === 'rtl' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>
              </div>
            </footer>
          )}
        </main>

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
