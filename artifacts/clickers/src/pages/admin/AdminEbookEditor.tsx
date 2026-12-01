import { useState, useEffect, useRef, useCallback } from 'react';
import { useRoute, Link } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, Plus, Save, Eye, Copy, Trash2, GripVertical,
  Upload, BookOpen, CheckCircle2, Clock, Users, ShieldBan,
  UserPlus, Layers, FileText, ChevronUp, ChevronDown, X, Sparkles
} from 'lucide-react';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { RichTextEditor } from '@/components/admin/RichTextEditor';
import { ImageUpload } from '@/components/ImageUpload';
import { ebookApi, type EbookSectionItem } from '@/services/ebook.api';
import { parseBulkManuscript, countWordsPlain } from '@/lib/ebookUtils';
import { sanitizeHTML } from '@/lib/sanitize';
import { useToast } from '@/hooks/use-toast';

interface ChapterDraft {
  id: string;
  chapter_number: number;
  sort_order: number;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  cover_url: string;
  content_html: string;
  direction: 'rtl' | 'ltr' | 'auto';
  word_count: number;
  status: 'draft' | 'published' | 'unpublished';
  sections: EbookSectionItem[];
}

export function AdminEbookEditor() {
  const [, params] = useRoute('/admin/books/:id/ebook');
  const bookId = params?.id || '';
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [book, setBook] = useState<any>(null);
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [activeChapter, setActiveChapter] = useState<ChapterDraft | null>(null);

  // Edition Settings
  const [physicalAvailable, setPhysicalAvailable] = useState(true);
  const [physicalPrice, setPhysicalPrice] = useState(0);
  const [ebookAvailable, setEbookAvailable] = useState(false);
  const [ebookPrice, setEbookPrice] = useState(0);
  const [bundlePrice, setBundlePrice] = useState<string>('');
  const [ebookStatus, setEbookStatus] = useState<'draft' | 'published' | 'unpublished'>('draft');
  const [defaultDir, setDefaultDir] = useState<'rtl' | 'ltr' | 'auto'>('rtl');
  const [savingSettings, setSavingSettings] = useState(false);

  // Auto-save state
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyChapterRef = useRef<ChapterDraft | null>(null);

  // Drag & drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Modals
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);

  // Bulk import state
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkParsed, setBulkParsed] = useState<ReturnType<typeof parseBulkManuscript>>([]);
  const [bulkReplaceExisting, setBulkReplaceExisting] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<'draft' | 'published'>('published');
  const [importingBulk, setImportingBulk] = useState(false);

  // Access manager state
  const [accessRecords, setAccessRecords] = useState<any[]>([]);
  const [grantEmail, setGrantEmail] = useState('');
  const [loadingAccess, setLoadingAccess] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!bookId) return;
    setLoading(true);
    try {
      const res = await ebookApi.getAdminEbook(bookId);
      setBook(res.book);
      setPhysicalAvailable(res.book.physical_available ?? true);
      setPhysicalPrice(Number(res.book.price || 0));
      setEbookAvailable(Boolean(res.book.ebook_available));
      setEbookPrice(Number(res.book.ebook_price ?? res.edition?.price ?? 0));
      const bp = res.book.bundle_price ?? res.edition?.bundle_price;
      setBundlePrice(bp !== null && bp !== undefined ? String(bp) : '');
      setEbookStatus((res.book.ebook_status || res.edition?.status || 'draft') as any);
      setDefaultDir((res.edition?.default_direction || (res.book.language === 'en' ? 'ltr' : 'rtl')) as any);

      const loaded: ChapterDraft[] = (res.chapters || []).map((ch: any) => ({
        id: ch.id,
        chapter_number: ch.chapter_number,
        sort_order: ch.sort_order,
        title_ar: ch.title_ar || '',
        title_en: ch.title_en || '',
        description_ar: ch.description_ar || '',
        description_en: ch.description_en || '',
        cover_url: ch.cover_url || '',
        content_html: ch.content_html || '',
        direction: ch.direction || 'auto',
        word_count: ch.word_count || 0,
        status: ch.status || 'draft',
        sections: ch.sections || [],
      }));
      setChapters(loaded);
      if (loaded.length > 0 && !activeChapterId) {
        setActiveChapterId(loaded[0].id);
        setActiveChapter(loaded[0]);
      } else if (activeChapterId) {
        const found = loaded.find((c) => c.id === activeChapterId) || loaded[0] || null;
        setActiveChapter(found);
        setActiveChapterId(found?.id || null);
      }
    } catch (err: any) {
      toast({ title: err?.message || 'تعذر تحميل محرر الكتاب الإلكتروني', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [bookId, toast]);

  useEffect(() => {
    loadWorkspace();
  }, [bookId]);

  const persistChapter = useCallback(
    async (draft: ChapterDraft, silent = false) => {
      if (!bookId || !draft?.id) return;
      setSaveState('saving');
      try {
        const res = await ebookApi.updateChapter(bookId, draft.id, {
          chapter_number: draft.chapter_number,
          sort_order: draft.sort_order,
          title_ar: draft.title_ar,
          title_en: draft.title_en,
          description_ar: draft.description_ar || null,
          description_en: draft.description_en || null,
          cover_url: draft.cover_url || null,
          content_html: draft.content_html,
          direction: draft.direction,
          status: draft.status,
          sections: draft.sections.map((s, idx) => ({
            section_number: idx + 1,
            sort_order: idx,
            title_ar: s.title_ar,
            title_en: s.title_en,
            content_html: s.content_html,
            direction: s.direction || 'auto',
            status: s.status || 'published',
          })),
        });

        setChapters((prev) =>
          prev.map((c) => (c.id === draft.id ? { ...draft, word_count: res.chapter.word_count, sections: res.chapter.sections || draft.sections } : c))
        );
        dirtyChapterRef.current = null;
        setSaveState('saved');
        if (!silent) {
          toast({ title: 'تم حفظ الفصل بنجاح' });
        }
      } catch (err: any) {
        setSaveState('dirty');
        toast({ title: err?.message || 'فشل حفظ الفصل', variant: 'destructive' });
      }
    },
    [bookId, toast]
  );

  const updateActiveChapter = (patch: Partial<ChapterDraft>) => {
    setActiveChapter((prev) => {
      if (!prev) return null;
      const updated = {
        ...prev,
        ...patch,
        word_count:
          countWordsPlain(patch.content_html !== undefined ? patch.content_html : prev.content_html) +
          (patch.sections || prev.sections).reduce((sum, s) => sum + countWordsPlain(s.content_html || ''), 0),
      };
      dirtyChapterRef.current = updated;
      setSaveState('dirty');
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => {
        if (dirtyChapterRef.current) {
          persistChapter(dirtyChapterRef.current, true);
        }
      }, 2000);
      return updated;
    });
  };

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const handleSelectChapter = async (ch: ChapterDraft) => {
    if (dirtyChapterRef.current) {
      await persistChapter(dirtyChapterRef.current, true);
    }
    setActiveChapterId(ch.id);
    setActiveChapter(ch);
    setSaveState('saved');
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await ebookApi.updateAdminEbookSettings(bookId, {
        physical_available: physicalAvailable,
        price: Number(physicalPrice),
        ebook_available: ebookAvailable,
        ebook_price: Number(ebookPrice),
        bundle_price: bundlePrice.trim() ? Number(bundlePrice) : null,
        ebook_status: ebookStatus,
        default_direction: defaultDir,
      });
      toast({ title: 'تم حفظ إعدادات وأسعار الكتاب الإلكتروني' });
    } catch (err: any) {
      toast({ title: err?.message || 'فشل حفظ الإعدادات', variant: 'destructive' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddChapter = async () => {
    if (dirtyChapterRef.current) {
      await persistChapter(dirtyChapterRef.current, true);
    }
    try {
      const nextNum = chapters.length + 1;
      const res = await ebookApi.createChapter(bookId, {
        chapter_number: nextNum,
        sort_order: chapters.length,
        title_ar: `الفصل ${nextNum}`,
        title_en: `Chapter ${nextNum}`,
        content_html: '<p></p>',
        direction: defaultDir,
        status: 'draft',
        sections: [],
      });
      const created: ChapterDraft = {
        ...res.chapter,
        description_ar: res.chapter.description_ar || '',
        description_en: res.chapter.description_en || '',
        cover_url: res.chapter.cover_url || '',
        sections: res.chapter.sections || [],
      };
      setChapters((prev) => [...prev, created]);
      setActiveChapterId(created.id);
      setActiveChapter(created);
      setSaveState('saved');
      toast({ title: 'تم إضافة فصل جديد' });
    } catch (err: any) {
      toast({ title: err?.message || 'فشل إضافة الفصل', variant: 'destructive' });
    }
  };

  const handleDuplicateChapter = async (chId: string) => {
    try {
      const res = await ebookApi.duplicateChapter(bookId, chId);
      const cloned: ChapterDraft = {
        ...res.chapter,
        description_ar: res.chapter.description_ar || '',
        description_en: res.chapter.description_en || '',
        cover_url: res.chapter.cover_url || '',
        sections: res.chapter.sections || [],
      };
      setChapters((prev) => [...prev, cloned]);
      setActiveChapterId(cloned.id);
      setActiveChapter(cloned);
      toast({ title: 'تم تكرار الفصل بنجاح' });
    } catch (err: any) {
      toast({ title: err?.message || 'تعذر تكرار الفصل', variant: 'destructive' });
    }
  };

  const handleDeleteChapter = async (chId: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا الفصل نهائياً؟')) return;
    try {
      await ebookApi.deleteChapter(bookId, chId);
      const remaining = chapters
        .filter((c) => c.id !== chId)
        .map((c, idx) => ({ ...c, sort_order: idx, chapter_number: idx + 1 }));
      setChapters(remaining);
      if (activeChapterId === chId) {
        const next = remaining[0] || null;
        setActiveChapterId(next?.id || null);
        setActiveChapter(next);
      }
      toast({ title: 'تم حذف الفصل' });
    } catch (err: any) {
      toast({ title: err?.message || 'فشل حذف الفصل', variant: 'destructive' });
    }
  };

  const applyReorder = async (reordered: ChapterDraft[]) => {
    const normalized = reordered.map((c, idx) => ({
      ...c,
      sort_order: idx,
      chapter_number: idx + 1,
    }));
    setChapters(normalized);
    if (activeChapter) {
      const updatedActive = normalized.find((c) => c.id === activeChapter.id);
      if (updatedActive) setActiveChapter(updatedActive);
    }
    try {
      await ebookApi.reorderChapters(bookId, normalized.map((c) => c.id));
      toast({ title: 'تم تحديث ترتيب الفصول' });
    } catch (err: any) {
      toast({ title: err?.message || 'فشل حفظ ترتيب الفصول', variant: 'destructive' });
    }
  };

  const handleDropChapter = async (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      return;
    }
    const copy = [...chapters];
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(targetIdx, 0, moved);
    setDragIndex(null);
    await applyReorder(copy);
  };

  const handleMoveChapter = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= chapters.length) return;
    const copy = [...chapters];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    await applyReorder(copy);
  };

  const handleAddSection = () => {
    if (!activeChapter) return;
    const nextNum = activeChapter.sections.length + 1;
    updateActiveChapter({
      sections: [
        ...activeChapter.sections,
        {
          section_number: nextNum,
          sort_order: activeChapter.sections.length,
          title_ar: `المبحث ${nextNum}`,
          title_en: `Section ${nextNum}`,
          content_html: '<p></p>',
          direction: activeChapter.direction,
          status: 'published',
        },
      ],
    });
  };

  const handleBulkAnalyze = () => {
    const parsed = parseBulkManuscript(bulkRawText);
    setBulkParsed(parsed);
  };

  const handleBulkSave = async () => {
    if (bulkParsed.length === 0) return;
    setImportingBulk(true);
    try {
      await ebookApi.bulkImportChapters(bookId, {
        replaceExisting: bulkReplaceExisting,
        status: bulkStatus,
        chapters: bulkParsed.map((ch) => ({
          title_ar: ch.title_ar,
          title_en: ch.title_en,
          content_html: ch.content_html,
          direction: ch.direction,
        })),
      });
      toast({ title: `تم استيراد ${bulkParsed.length} فصلاً بنجاح!` });
      setShowBulkImport(false);
      setBulkRawText('');
      setBulkParsed([]);
      await loadWorkspace();
    } catch (err: any) {
      toast({ title: err?.message || 'فشل الاستيراد الجماعي', variant: 'destructive' });
    } finally {
      setImportingBulk(false);
    }
  };

  const loadAccessList = async () => {
    setLoadingAccess(true);
    try {
      const res = await ebookApi.getBookAccessList(bookId);
      setAccessRecords(res.records || []);
    } catch (err: any) {
      toast({ title: err?.message || 'فشل جلب قائمة الصلاحيات', variant: 'destructive' });
    } finally {
      setLoadingAccess(false);
    }
  };

  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantEmail.trim()) return;
    try {
      await ebookApi.grantBookAccess(bookId, { email: grantEmail.trim() });
      setGrantEmail('');
      toast({ title: 'تم منح صلاحية القراءة للعميل بنجاح' });
      await loadAccessList();
    } catch (err: any) {
      toast({ title: err?.message || 'تعذر منح الصلاحية', variant: 'destructive' });
    }
  };

  const handleRevokeAccess = async (userId: string) => {
    if (!confirm('هل تريد سحب صلاحية قراءة هذا الكتاب من المستخدم؟')) return;
    try {
      await ebookApi.revokeBookAccess(bookId, { userId, reason: 'Revoked by admin' });
      toast({ title: 'تم سحب صلاحية القراءة' });
      await loadAccessList();
    } catch (err: any) {
      toast({ title: err?.message || 'فشل سحب الصلاحية', variant: 'destructive' });
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center py-32">
          <div className="w-10 h-10 border-4 border-amber-500/30 border-t-amber-400 rounded-full animate-spin" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      {/* Top Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5" dir="rtl">
        <div className="flex items-center gap-3">
          <Link href="/admin/books">
            <span className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer">
              <ArrowRight size={18} />
            </span>
          </Link>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-white font-arabic">
              محرر الكتاب الإلكتروني: {book?.title_ar || book?.title_en}
            </h1>
            <p className="text-xs text-slate-400 font-arabic mt-0.5">
              إدارة الفصول والأقسام، الاستيراد الكامل للنص، والتحكم في النشر والصلاحيات
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Auto-save indicator */}
          <span className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ${
            saveState === 'saving'
              ? 'bg-amber-500/15 text-amber-300'
              : saveState === 'dirty'
                ? 'bg-slate-800 text-slate-300'
                : 'bg-emerald-500/15 text-emerald-300'
          }`}>
            {saveState === 'saving' ? <Clock size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
            <span>{saveState === 'saving' ? 'جاري الحفظ...' : saveState === 'dirty' ? 'تغييرات غير محفوظة' : 'تم الحفظ التلقائي'}</span>
          </span>

          <button
            onClick={() => setShowBulkImport(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600/20 border border-violet-500/40 text-violet-300 hover:bg-violet-600/30 font-bold text-xs font-arabic"
          >
            <Upload size={14} />
            <span>استيراد نص كتاب كامل</span>
          </button>

          <button
            onClick={() => { setShowAccessModal(true); loadAccessList(); }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 font-bold text-xs font-arabic"
          >
            <Users size={14} />
            <span>صلاحيات القراء</span>
          </button>

          <Link href={`/reader/${bookId}?preview=1`}>
            <span className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 font-black text-xs cursor-pointer font-arabic">
              <Eye size={14} />
              <span>معاينة الكتاب كاملاً</span>
            </span>
          </Link>
        </div>
      </div>

      {/* Ebook Edition Pricing & Availability Controls */}
      <div className="mb-6 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 grid grid-cols-1 md:grid-cols-6 gap-4 items-end" dir="rtl">
        <div>
          <label className="block text-[11px] font-bold text-amber-400 mb-1.5">تفعيل النسخة الإلكترونية</label>
          <button
            type="button"
            onClick={() => setEbookAvailable((v) => !v)}
            className={`w-full py-2.5 px-3 rounded-xl font-black text-xs border transition-all ${
              ebookAvailable ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
          >
            {ebookAvailable ? '✓ مفعل ومتاح' : 'غير مفعل'}
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-amber-400 mb-1.5">تفعيل الكتاب الورقي</label>
          <button
            type="button"
            onClick={() => setPhysicalAvailable((v) => !v)}
            className={`w-full py-2.5 px-3 rounded-xl font-black text-xs border transition-all ${
              physicalAvailable ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
          >
            {physicalAvailable ? '✓ متاح ورقياً' : 'غير متاح ورقياً'}
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-amber-400 mb-1.5">سعر الورقي (ج.م)</label>
          <input
            type="number"
            min="0"
            value={physicalPrice}
            onChange={(e) => setPhysicalPrice(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm font-bold"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-amber-400 mb-1.5">سعر الإلكتروني (ج.م)</label>
          <input
            type="number"
            min="0"
            value={ebookPrice}
            onChange={(e) => setEbookPrice(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm font-bold"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-amber-400 mb-1.5">حالة النشر الرقمي</label>
          <select
            value={ebookStatus}
            onChange={(e) => setEbookStatus(e.target.value as any)}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs font-bold"
          >
            <option value="draft">مسودة (Draft)</option>
            <option value="published">منشور للعملاء (Published)</option>
            <option value="unpublished">موقوف (Unpublished)</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={savingSettings}
          className="py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Save size={14} />
          <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
        </button>
      </div>

      {/* Main Split Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" dir="rtl">
        {/* Chapters Sidebar */}
        <div className="lg:col-span-4 xl:col-span-3 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col max-h-[82vh]">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="font-black text-sm text-white font-arabic">فهرس الفصول ({chapters.length})</h2>
              <p className="text-[11px] text-slate-400">اسحب وأفلت لإعادة الترتيب</p>
            </div>
            <button
              onClick={handleAddChapter}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs"
            >
              <Plus size={14} />
              <span>فصل</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {chapters.map((ch, idx) => {
              const isSelected = ch.id === activeChapterId;
              return (
                <div
                  key={ch.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropChapter(idx)}
                  onClick={() => handleSelectChapter(ch)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all group ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-500/60'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <GripVertical size={15} className="text-slate-500 mt-1 cursor-grab flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="text-[10px] font-mono font-bold text-amber-400">#{ch.chapter_number}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                          ch.status === 'published'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : ch.status === 'unpublished'
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-slate-800 text-slate-400'
                        }`}>
                          {ch.status === 'published' ? 'منشور' : ch.status === 'unpublished' ? 'موقوف' : 'مسودة'}
                        </span>
                        <span className="text-[10px] text-slate-500 mr-auto">{ch.word_count} ك</span>
                      </div>
                      <p className="font-bold text-xs text-white truncate">
                        {ch.title_ar || ch.title_en || `الفصل ${ch.chapter_number}`}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t border-slate-800/80 opacity-80 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleMoveChapter(idx, -1); }}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 disabled:opacity-30"
                      title="تحريك لأعلى"
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleMoveChapter(idx, 1); }}
                      disabled={idx === chapters.length - 1}
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 disabled:opacity-30"
                      title="تحريك لأسفل"
                    >
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleDuplicateChapter(ch.id); }}
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-amber-400"
                      title="تكرار الفصل"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleDeleteChapter(ch.id); }}
                      className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400"
                      title="حذف الفصل"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}

            {chapters.length === 0 && (
              <div className="text-center py-12 px-4">
                <FileText size={32} className="mx-auto text-slate-600 mb-3" />
                <p className="text-xs font-bold text-slate-400 mb-4">لا توجد فصول مضافة بعد</p>
                <button
                  onClick={handleAddChapter}
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
                >
                  إنشاء الفصل الأول
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Main Chapter + Sections Editor */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-6">
          {activeChapter ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
              {/* Chapter Header Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <h3 className="font-black text-lg text-white flex items-center gap-2">
                  <BookOpen size={18} className="text-amber-400" />
                  <span>تحرير الفصل {activeChapter.chapter_number}</span>
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 font-bold text-xs"
                  >
                    <Eye size={14} />
                    <span>معاينة الفصل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => persistChapter(activeChapter)}
                    className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs"
                  >
                    <Save size={14} />
                    <span>حفظ الفصل الآن</span>
                  </button>
                </div>
              </div>

              {/* Chapter Metadata Grid */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-amber-400 mb-1.5">عنوان الفصل (بالعربية)</label>
                  <input
                    type="text"
                    value={activeChapter.title_ar}
                    onChange={(e) => updateActiveChapter({ title_ar: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm font-bold"
                    placeholder="مثال: الفصل الأول — البداية"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-amber-400 mb-1.5">عنوان الفصل (بالإنجليزية)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={activeChapter.title_en}
                    onChange={(e) => updateActiveChapter({ title_en: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm font-bold"
                    placeholder="Chapter 1 — The Beginning"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-amber-400 mb-1.5">رقم الفصل</label>
                  <input
                    type="number"
                    min="1"
                    value={activeChapter.chapter_number}
                    onChange={(e) => updateActiveChapter({ chapter_number: Number(e.target.value) || 1 })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-amber-400 mb-1.5">حالة الفصل</label>
                  <select
                    value={activeChapter.status}
                    onChange={(e) => updateActiveChapter({ status: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs font-bold"
                  >
                    <option value="published">منشور (Published)</option>
                    <option value="draft">مسودة (Draft)</option>
                    <option value="unpublished">غير منشور (Unpublished)</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-amber-400 mb-1.5">وصف مختصر للفصل (اختياري)</label>
                  <input
                    type="text"
                    value={activeChapter.description_ar}
                    onChange={(e) => updateActiveChapter({ description_ar: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm"
                    placeholder="ملخص قصير أو اقتباس تمهيدي..."
                  />
                </div>
              </div>

              {/* Optional Chapter Cover Image */}
              <details className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <summary className="cursor-pointer text-xs font-bold text-slate-300 hover:text-amber-400">
                  صورة غلاف / فاصل بصري للفصل (اختياري)
                </summary>
                <div className="mt-4 max-w-xs">
                  <ImageUpload
                    folder="stories"
                    currentImageUrl={activeChapter.cover_url}
                    aspectRatio="video"
                    onUploadComplete={(res) => updateActiveChapter({ cover_url: res.imageUrl })}
                  />
                </div>
              </details>

              {/* Rich Text Content Editor */}
              <div>
                <label className="block text-xs font-bold text-amber-400 mb-2">
                  محتوى الفصل الرئيسي (يدعم اللصق المباشر والتنسيق الكامل RTL/LTR)
                </label>
                <RichTextEditor
                  value={activeChapter.content_html}
                  direction={activeChapter.direction}
                  onDirectionChange={(dir) => updateActiveChapter({ direction: dir })}
                  onChange={(html) => updateActiveChapter({ content_html: html })}
                />
              </div>

              {/* Structured Sections inside Chapter (Book -> Chapters -> Sections -> Content) */}
              <div className="pt-6 border-t border-slate-800">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h4 className="font-black text-base text-white flex items-center gap-2">
                      <Layers size={16} className="text-amber-400" />
                      <span>الأقسام الفرعية داخل الفصل ({activeChapter.sections.length})</span>
                    </h4>
                    <p className="text-xs text-slate-400">أضف مباحث أو أقساماً منظمة تظهر ضمن هذا الفصل وفي الفهرس</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs"
                  >
                    <Plus size={14} />
                    <span>إضافة قسم فرعي</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {activeChapter.sections.map((sec, sIdx) => (
                    <div key={sec.id || sIdx} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-mono font-bold text-amber-400">قسم {sIdx + 1}</span>
                        <input
                          type="text"
                          value={sec.title_ar}
                          onChange={(e) => {
                            const updated = [...activeChapter.sections];
                            updated[sIdx] = { ...sec, title_ar: e.target.value };
                            updateActiveChapter({ sections: updated });
                          }}
                          placeholder="عنوان القسم بالعربية"
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-white text-xs font-bold"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={sec.title_en}
                          onChange={(e) => {
                            const updated = [...activeChapter.sections];
                            updated[sIdx] = { ...sec, title_en: e.target.value };
                            updateActiveChapter({ sections: updated });
                          }}
                          placeholder="Section title (EN)"
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-white text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = activeChapter.sections.filter((_, idx) => idx !== sIdx);
                            updateActiveChapter({ sections: updated });
                          }}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
                          title="حذف القسم"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <RichTextEditor
                        value={sec.content_html}
                        direction={sec.direction || activeChapter.direction}
                        minHeight="180px"
                        onChange={(html) => {
                          const updated = [...activeChapter.sections];
                          updated[sIdx] = { ...sec, content_html: html };
                          updateActiveChapter({ sections: updated });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-lg font-black text-white flex items-center gap-2">
                    <BookOpen size={20} className="text-amber-400" />
                    <span>الصق محتوى الكتاب الإلكتروني هنا أو ابدأ بفصل جديد</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    يمكنك لصق النص الكامل الآن وحفظه مباشرة (أو تقسيمه تلقائياً إلى فصول عند وجود عناوين مثل "الفصل الأول" أو "Chapter 1").
                  </p>
                </div>
                <button
                  onClick={handleAddChapter}
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-black text-xs flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>فتح محرر الفصل الأول المنسق</span>
                </button>
              </div>

              <textarea
                value={bulkRawText}
                onChange={(e) => setBulkRawText(e.target.value)}
                rows={14}
                placeholder="الصق محتوى الكتاب هنا بالكامل (أو اكتب الفصل الأول)...
إذا كان النص مقسماً بعناوين مثل:
الفصل الأول: ...
الفصل الثاني: ...
فسيتم تقسيمه تلقائياً، وإلا سيُحفظ كفصل أول جاهز للقراءة."
                className="w-full p-4 rounded-2xl bg-slate-950 border border-slate-800 text-white text-sm leading-relaxed focus:outline-none focus:border-amber-500 font-arabic"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-slate-300">
                  <span>حالة النشر عند الحفظ:</span>
                  <select
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as any)}
                    className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold"
                  >
                    <option value="published">نشر فوراً للقراء (Published)</option>
                    <option value="draft">حفظ كمسودة (Draft)</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={!bulkRawText.trim()}
                    onClick={() => {
                      handleBulkAnalyze();
                      setShowBulkImport(true);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-violet-600/25 border border-violet-500/40 text-violet-300 hover:bg-violet-600/40 font-bold text-xs disabled:opacity-40"
                  >
                    معاينة التقسيم إلى فصول
                  </button>
                  <button
                    type="button"
                    disabled={!bulkRawText.trim() || importingBulk}
                    onClick={async () => {
                      const parsed = parseBulkManuscript(bulkRawText);
                      if (parsed.length === 0) return;
                      setImportingBulk(true);
                      try {
                        await ebookApi.bulkImportChapters(bookId, {
                          replaceExisting: false,
                          status: bulkStatus,
                          chapters: parsed.map((ch) => ({
                            title_ar: ch.title_ar,
                            title_en: ch.title_en,
                            content_html: ch.content_html,
                            direction: ch.direction,
                          })),
                        });
                        toast({ title: `تم حفظ المحتوى (${parsed.length} فصل) بنجاح!` });
                        setBulkRawText('');
                        await loadWorkspace();
                      } catch (err: any) {
                        toast({ title: err?.message || 'فشل حفظ المحتوى', variant: 'destructive' });
                      } finally {
                        setImportingBulk(false);
                      }
                    }}
                    className="px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs disabled:opacity-40 flex items-center gap-2"
                  >
                    <Save size={14} />
                    <span>{importingBulk ? 'جاري الحفظ...' : 'حفظ المحتوى الآن'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BULK IMPORT MODAL */}
      <AnimatePresence>
        {showBulkImport && (
          <motion.div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 text-slate-100" dir="rtl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                <div>
                  <h3 className="text-lg font-black text-white flex items-center gap-2">
                    <Sparkles size={18} className="text-amber-400" />
                    <span>الاستيراد الذكي للنص وتقسيمه إلى فصول</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">الصق نص الكتاب كاملاً وسيتم رصد العناوين مثل "الفصل الأول" أو "Chapter 1" تلقائياً مع إمكانية التعديل اليدوي.</p>
                </div>
                <button onClick={() => setShowBulkImport(false)} className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white"><X size={16} /></button>
              </div>

              {bulkParsed.length === 0 ? (
                <div className="space-y-4">
                  <textarea
                    value={bulkRawText}
                    onChange={(e) => setBulkRawText(e.target.value)}
                    rows={14}
                    placeholder="الصق نص الكتاب بالكامل هنا... مثال:
الفصل الأول: البداية
نص الفصل الأول هنا...

الفصل الثاني: الرحلة
نص الفصل الثاني هنا..."
                    className="w-full p-4 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm leading-relaxed focus:outline-none focus:border-amber-500"
                  />
                  <div className="flex justify-end gap-3">
                    <button onClick={() => setShowBulkImport(false)} className="px-5 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs">إلغاء</button>
                    <button
                      onClick={handleBulkAnalyze}
                      disabled={!bulkRawText.trim()}
                      className="px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs disabled:opacity-50"
                    >
                      تحليل وتقسيم الفصول
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-xs font-bold text-emerald-400">تم اكتشاف {bulkParsed.length} فصول — راجع وعدّل قبل الحفظ:</span>
                    <div className="flex items-center gap-4 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={bulkReplaceExisting} onChange={(e) => setBulkReplaceExisting(e.target.checked)} />
                        <span>استبدال الفصول الحالية</span>
                      </label>
                      <select
                        value={bulkStatus}
                        onChange={(e) => setBulkStatus(e.target.value as any)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      >
                        <option value="draft">استيراد كمسودات</option>
                        <option value="published">استيراد ومنشور فوراً</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3 max-h-[50vh] overflow-y-auto">
                    {bulkParsed.map((ch, idx) => (
                      <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-amber-400">#{idx + 1}</span>
                          <input
                            type="text"
                            value={ch.title_ar}
                            onChange={(e) => {
                              const next = [...bulkParsed];
                              next[idx] = { ...ch, title_ar: e.target.value };
                              setBulkParsed(next);
                            }}
                            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-white text-xs font-bold"
                          />
                          <span className="text-[11px] text-slate-400">{ch.wordCount} كلمة</span>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...bulkParsed];
                                const mergedHtml = `${next[idx - 1].content_html}\n${ch.content_html}`;
                                next[idx - 1] = {
                                  ...next[idx - 1],
                                  content_html: mergedHtml,
                                  wordCount: countWordsPlain(mergedHtml),
                                };
                                next.splice(idx, 1);
                                setBulkParsed(next);
                              }}
                              className="px-2 py-1 rounded bg-slate-800 text-xs text-slate-300 hover:text-white"
                            >
                              دمج مع السابق
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setBulkParsed((p) => p.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded text-red-400 hover:bg-red-500/15"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-2">{ch.content_html.replace(/<[^>]+>/g, ' ').slice(0, 180)}...</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between pt-3 border-t border-slate-800">
                    <button onClick={() => setBulkParsed([])} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">تعديل النص الأصلي</button>
                    <button
                      onClick={handleBulkSave}
                      disabled={importingBulk}
                      className="px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs disabled:opacity-50"
                    >
                      {importingBulk ? 'جاري الاستيراد...' : `اعتماد واستيراد ${bulkParsed.length} فصل`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PREVIEW CHAPTER MODAL */}
      <AnimatePresence>
        {showPreviewModal && activeChapter && (
          <motion.div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="bg-[#FDF8F0] text-[#3D0010] border border-[#E8C9C9] rounded-3xl w-full max-w-3xl max-h-[88vh] overflow-y-auto p-8 sm:p-12 shadow-2xl" dir={activeChapter.direction === 'ltr' ? 'ltr' : 'rtl'}>
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E8C9C9]">
                <div>
                  <span className="text-xs font-bold text-[#8B5A65]">معاينة الفصل {activeChapter.chapter_number}</span>
                  <h2 className="text-2xl font-black text-[#8B0025]">{activeChapter.title_ar || activeChapter.title_en}</h2>
                </div>
                <button onClick={() => setShowPreviewModal(false)} className="w-9 h-9 rounded-full bg-[#F9EDE8] text-[#8B0025] flex items-center justify-center"><X size={18} /></button>
              </div>
              <div className="prose max-w-none leading-loose font-arabic text-lg" dangerouslySetInnerHTML={{ __html: sanitizeHTML(activeChapter.content_html) }} />
              {activeChapter.sections.map((s, idx) => (
                <div key={idx} className="mt-8 pt-6 border-t border-[#E8C9C9]/60">
                  <h3 className="text-xl font-bold text-[#8B0025] mb-3">{s.title_ar || s.title_en}</h3>
                  <div className="prose max-w-none leading-loose font-arabic text-lg" dangerouslySetInnerHTML={{ __html: sanitizeHTML(s.content_html) }} />
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CUSTOMER ACCESS MANAGEMENT MODAL */}
      <AnimatePresence>
        {showAccessModal && (
          <motion.div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 text-slate-100" dir="rtl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                <h3 className="text-lg font-black text-white">إدارة صلاحيات الوصول للكتاب الإلكتروني</h3>
                <button onClick={() => setShowAccessModal(false)} className="p-2 rounded-lg bg-slate-800 text-slate-300"><X size={16} /></button>
              </div>

              <form onSubmit={handleGrantAccess} className="flex gap-2 mb-6">
                <input
                  type="email"
                  required
                  value={grantEmail}
                  onChange={(e) => setGrantEmail(e.target.value)}
                  placeholder="أدخل البريد الإلكتروني للقارئ لمنحه صلاحية مجانية..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm"
                />
                <button type="submit" className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs">
                  <UserPlus size={14} />
                  <span>منح صلاحية</span>
                </button>
              </form>

              {loadingAccess ? (
                <div className="py-10 text-center text-slate-400 text-xs">جاري التحميل...</div>
              ) : accessRecords.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs">لا يوجد ملاك أو قراء مسجلين لهذا الكتاب بعد.</div>
              ) : (
                <div className="space-y-2.5">
                  {accessRecords.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                      <div>
                        <p className="font-bold text-sm text-white">{rec.profiles?.full_name || rec.profiles?.email}</p>
                        <p className="text-xs text-slate-400">{rec.profiles?.email} • {rec.grant_type}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${rec.status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                          {rec.status === 'active' ? 'مفعل' : 'مسحوب'}
                        </span>
                        {rec.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleRevokeAccess(rec.user_id)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-bold"
                          >
                            <ShieldBan size={12} />
                            <span>سحب</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AdminLayout>
  );
}
