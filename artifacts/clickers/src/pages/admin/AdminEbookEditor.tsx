import { useState, useEffect, useRef, useCallback } from 'react';
import { useRoute, Link } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, Save, Eye, CheckCircle2, Clock, Users,
  ShieldBan, UserPlus, BookOpen, Globe, X
} from 'lucide-react';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { RichTextEditor } from '@/components/admin/RichTextEditor';
import { ebookApi } from '@/services/ebook.api';
import { countWordsPlain } from '@/lib/ebookUtils';
import { sanitizeHTML } from '@/lib/sanitize';
import { useToast } from '@/hooks/use-toast';

export function AdminEbookEditor() {
  const [, params] = useRoute('/admin/books/:id/ebook');
  const bookId = params?.id || '';
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [book, setBook] = useState<any>(null);

  // Single-Document Manuscript State
  const [contentHtml, setContentHtml] = useState('');
  const [direction, setDirection] = useState<'rtl' | 'ltr' | 'auto'>('auto');
  const [contentVersion, setContentVersion] = useState(1);
  const [wordCount, setWordCount] = useState(0);

  // Edition Settings State
  const [physicalAvailable, setPhysicalAvailable] = useState(true);
  const [physicalPrice, setPhysicalPrice] = useState(0);
  const [ebookAvailable, setEbookAvailable] = useState(false);
  const [ebookPrice, setEbookPrice] = useState(0);
  const [bundlePrice, setBundlePrice] = useState<string>('');
  const [ebookStatus, setEbookStatus] = useState<'draft' | 'published' | 'unpublished'>('draft');
  const [savingSettings, setSavingSettings] = useState(false);

  // Save State
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingHtmlRef = useRef<{ html: string; dir: 'rtl' | 'ltr' | 'auto'; status: 'draft' | 'published' | 'unpublished' } | null>(null);

  // Modals
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);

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

      const doc = res.document;
      setContentHtml(doc?.content_html || '');
      setDirection((doc?.direction || res.edition?.default_direction || (res.book.language === 'en' ? 'ltr' : 'rtl')) as any);
      setContentVersion(doc?.content_version || 1);
      setWordCount(doc?.word_count || countWordsPlain(doc?.content_html || ''));
      setSaveState('saved');
    } catch (err: any) {
      toast({ title: err?.message || 'تعذر تحميل محرر الكتاب الإلكتروني', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [bookId, toast]);

  useEffect(() => {
    loadWorkspace();
  }, [bookId]);

  const persistDocument = useCallback(
    async (
      htmlToSave: string,
      dirToSave: 'rtl' | 'ltr' | 'auto',
      statusToSave?: 'draft' | 'published' | 'unpublished',
      silent = false
    ) => {
      if (!bookId) return;
      setSaveState('saving');
      try {
        const res = await ebookApi.saveAdminDocument(bookId, {
          content_html: htmlToSave,
          direction: dirToSave,
          status: statusToSave,
        });
        setContentVersion(res.document.content_version);
        setWordCount(res.document.word_count);
        if (statusToSave) setEbookStatus(statusToSave);
        pendingHtmlRef.current = null;
        setSaveState('saved');
        if (!silent) {
          toast({ title: 'تم حفظ محتوى الكتاب الإلكتروني بنجاح!' });
        }
      } catch (err: any) {
        setSaveState('dirty');
        toast({ title: err?.message || 'فشل حفظ محتوى الكتاب', variant: 'destructive' });
      }
    },
    [bookId, toast]
  );

  const scheduleAutoSave = (html: string, dir: 'rtl' | 'ltr' | 'auto', status: 'draft' | 'published' | 'unpublished') => {
    pendingHtmlRef.current = { html, dir, status };
    setSaveState('dirty');
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      if (pendingHtmlRef.current) {
        persistDocument(
          pendingHtmlRef.current.html,
          pendingHtmlRef.current.dir,
          undefined,
          true
        );
      }
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const handleContentChange = (html: string) => {
    setContentHtml(html);
    setWordCount(countWordsPlain(html));
    scheduleAutoSave(html, direction, ebookStatus);
  };

  const handleDirectionChange = (dir: 'rtl' | 'ltr' | 'auto') => {
    setDirection(dir);
    scheduleAutoSave(contentHtml, dir, ebookStatus);
  };

  const handleSaveSettings = async (overrideStatus?: 'draft' | 'published' | 'unpublished') => {
    setSavingSettings(true);
    const targetStatus = overrideStatus || ebookStatus;
    try {
      await ebookApi.updateAdminEbookSettings(bookId, {
        physical_available: physicalAvailable,
        price: Number(physicalPrice),
        ebook_available: ebookAvailable,
        ebook_price: Number(ebookPrice),
        bundle_price: bundlePrice.trim() ? Number(bundlePrice) : null,
        ebook_status: targetStatus,
        default_direction: direction,
      });
      setEbookStatus(targetStatus);
      toast({
        title:
          targetStatus === 'published'
            ? 'تم نشر الكتاب الإلكتروني وإتاحته للقراء!'
            : targetStatus === 'unpublished'
              ? 'تم إيقاف نشر الكتاب الإلكتروني'
              : 'تم حفظ إعدادات وأسعار الكتاب الإلكتروني',
      });
    } catch (err: any) {
      toast({ title: err?.message || 'فشل حفظ الإعدادات', variant: 'destructive' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTogglePublish = async () => {
    const nextStatus = ebookStatus === 'published' ? 'unpublished' : 'published';
    if (pendingHtmlRef.current) {
      await persistDocument(contentHtml, direction, nextStatus, true);
    }
    await handleSaveSettings(nextStatus);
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
              مستند واحد متكامل ({wordCount.toLocaleString()} كلمة • الإصدار #{contentVersion}) — يتم تقسيمه تلقائياً لصفحات في القارئ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            type="button"
            onClick={() => { setShowAccessModal(true); loadAccessList(); }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 font-bold text-xs font-arabic"
          >
            <Users size={14} />
            <span>صلاحيات القراء</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 font-bold text-xs font-arabic"
          >
            <BookOpen size={14} />
            <span>معاينة سريعة</span>
          </button>

          <Link href={`/reader/${bookId}?preview=1`}>
            <span className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600/25 border border-violet-500/40 text-violet-200 hover:bg-violet-600/40 font-black text-xs cursor-pointer font-arabic">
              <Eye size={14} />
              <span>معاينة في القارئ</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={handleTogglePublish}
            disabled={savingSettings}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs font-arabic transition-all ${
              ebookStatus === 'published'
                ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Globe size={14} />
            <span>{ebookStatus === 'published' ? 'منشور (انقر للإيقاف)' : 'نشر الكتاب للقراء'}</span>
          </button>

          <button
            type="button"
            onClick={() => persistDocument(contentHtml, direction, ebookStatus, false)}
            disabled={saveState === 'saving'}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs font-arabic disabled:opacity-50"
          >
            <Save size={14} />
            <span>حفظ المحتوى الآن</span>
          </button>
        </div>
      </div>

      {/* Format, Pricing & Status Settings Bar */}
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
          onClick={() => handleSaveSettings()}
          disabled={savingSettings}
          className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 font-black text-xs flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Save size={14} />
          <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
        </button>
      </div>

      {/* Single Continuous Book Manuscript Editor */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4" dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-base text-white font-arabic">محتوى الكتاب الكامل</h2>
            <p className="text-xs text-slate-400 font-arabic">
              الصق نص الكتاب كاملاً هنا أو حرّره مباشرة بالعربية أو الإنجليزية. يقوم القارئ تلقائياً بتقسيم الصفحات حسب إعدادات وشاشة كل قارئ.
            </p>
          </div>
        </div>

        <RichTextEditor
          value={contentHtml}
          direction={direction}
          onDirectionChange={handleDirectionChange}
          onChange={handleContentChange}
          minHeight="62vh"
          placeholder="الصق نص الكتاب بالكامل هنا أو ابدأ الكتابة..."
        />
      </div>

      {/* PREVIEW MODAL */}
      <AnimatePresence>
        {showPreviewModal && (
          <motion.div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="bg-[#FDF8F0] text-[#3D0010] border border-[#E8C9C9] rounded-3xl w-full max-w-3xl max-h-[88vh] overflow-y-auto p-8 sm:p-12 shadow-2xl" dir={direction === 'ltr' ? 'ltr' : 'rtl'}>
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E8C9C9]">
                <div>
                  <span className="text-xs font-bold text-[#8B5A65]">معاينة نص الكتاب الكامل</span>
                  <h2 className="text-2xl font-black text-[#8B0025]">{book?.title_ar || book?.title_en}</h2>
                </div>
                <button onClick={() => setShowPreviewModal(false)} className="w-9 h-9 rounded-full bg-[#F9EDE8] text-[#8B0025] flex items-center justify-center"><X size={18} /></button>
              </div>
              <div
                className="prose max-w-none leading-loose font-arabic text-lg [&_img]:rounded-xl [&_img]:max-h-96 [&_img]:mx-auto"
                dangerouslySetInnerHTML={{ __html: sanitizeHTML(contentHtml) }}
              />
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
