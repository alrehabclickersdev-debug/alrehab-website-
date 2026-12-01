import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'wouter';
import { BookOpen, Search, Clock, Calendar, ArrowLeft, ArrowRight, Library, Sparkles } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/contexts/useAuth';
import { useMyEbookLibrary } from '@/services/supabase.hooks';
import { useLanguage } from '@/i18n/LanguageContext';

type LibraryFilter = 'all' | 'in_progress' | 'completed' | 'unread';
type LibrarySort = 'recent_read' | 'recent_purchased' | 'title';

export function MyLibraryPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { isRTL, language } = useLanguage();
  const { data, isLoading, error } = useMyEbookLibrary(user?.id);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sortBy, setSortBy] = useState<LibrarySort>('recent_read');

  const items = data?.items || [];

  const filteredItems = useMemo(() => {
    let list = [...items];

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((it) => {
        const title = `${it.book.title_ar} ${it.book.title_en}`.toLowerCase();
        const author = `${it.book.authors?.name_ar || ''} ${it.book.authors?.name_en || ''}`.toLowerCase();
        return title.includes(q) || author.includes(q);
      });
    }

    if (filter !== 'all') {
      list = list.filter((it) => {
        const pct = Number(it.progress?.progress_percent || 0);
        if (filter === 'completed') return pct >= 98 || Boolean(it.progress?.completed_at);
        if (filter === 'in_progress') return pct > 0 && pct < 98;
        if (filter === 'unread') return pct === 0;
        return true;
      });
    }

    list.sort((a, b) => {
      if (sortBy === 'recent_read') {
        const dateA = a.progress?.last_read_at ? new Date(a.progress.last_read_at).getTime() : 0;
        const dateB = b.progress?.last_read_at ? new Date(b.progress.last_read_at).getTime() : 0;
        if (dateB !== dateA) return dateB - dateA;
        return new Date(b.purchasedAt).getTime() - new Date(a.purchasedAt).getTime();
      }
      if (sortBy === 'recent_purchased') {
        return new Date(b.purchasedAt).getTime() - new Date(a.purchasedAt).getTime();
      }
      const titleA = language === 'ar' ? a.book.title_ar : a.book.title_en;
      const titleB = language === 'ar' ? b.book.title_ar : b.book.title_en;
      return titleA.localeCompare(titleB);
    });

    return list;
  }, [items, search, filter, sortBy, language]);

  if (!authLoading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center pt-32 pb-32 bg-[#FDF8F0] font-arabic">
        <div className="text-center p-10 rounded-3xl max-w-md mx-4 bg-[#FFFAF4] border border-[#E8C9C9] shadow-sm">
          <Library size={56} className="mx-auto mb-4 text-[#8B0025]" />
          <h1 className="font-black text-2xl text-[#8B0025] mb-2">
            {isRTL ? 'مكتبتي الرقمية' : 'My Ebooks Library'}
          </h1>
          <p className="text-sm text-[#8B5A65] mb-6">
            {isRTL ? 'يُرجى تسجيل الدخول للوصول إلى كتبك الإلكترونية ومتابعة القراءة.' : 'Please sign in to access your purchased ebooks.'}
          </p>
          <Link href="/auth">
            <button className="px-8 py-3.5 rounded-full font-bold bg-[#8B0025] text-[#FFFAF4] hover:bg-[#6B0020] transition-all shadow-md">
              {isRTL ? 'تسجيل الدخول' : 'Sign In'}
            </button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-32 pb-32 bg-[#FDF8F0] font-arabic text-[#3D0010]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className={`mb-10 ${isRTL ? 'text-right' : 'text-left'}`}>
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#8B5A65] block mb-2">
            {isRTL ? 'خزانتك الرقمية المحمية' : 'Protected Digital Collection'}
          </span>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-5xl font-black text-[#8B0025]">
                {isRTL ? 'مكتبتي الرقمية' : 'My Ebooks'}
              </h1>
              <p className="text-sm text-[#8B5A65] mt-2">
                {isRTL
                  ? `${items.length} كتاب إلكتروني متاح للقراءة الفورية عبر قارئ دار الرحاب`
                  : `${items.length} digital edition(s) ready to read in Dar Al-Rehab Reader`}
              </p>
            </div>
            <Link href="/store">
              <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FFFAF4] border border-[#E8C9C9] text-xs font-bold text-[#8B0025] hover:border-[#8B0025] cursor-pointer transition-all">
                <Sparkles size={14} className="text-[#8B0025]" />
                <span>{isRTL ? 'استكشف كتباً جديدة' : 'Browse More Ebooks'}</span>
              </span>
            </Link>
          </div>
        </motion.div>

        {/* Search, Filter & Sort Toolbar */}
        <div className="flex flex-col md:flex-row gap-4 mb-8 items-center">
          <div className="relative flex-1 w-full">
            <Search size={17} className={`absolute top-1/2 -translate-y-1/2 text-[#8B5A65] ${isRTL ? 'right-4' : 'left-4'}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isRTL ? 'ابحث في مكتبتك بالعنوان أو اسم المؤلف...' : 'Search your ebooks by title or author...'}
              className={`w-full py-3.5 ${isRTL ? 'pr-11 pl-4 text-right' : 'pl-11 pr-4 text-left'} bg-[#FFFAF4] border border-[#E8C9C9] rounded-full text-sm font-semibold focus:outline-none focus:border-[#8B0025]`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {(
              [
                { key: 'all', label: isRTL ? 'الكل' : 'All' },
                { key: 'in_progress', label: isRTL ? 'قيد القراءة' : 'Reading' },
                { key: 'completed', label: isRTL ? 'مكتمل' : 'Completed' },
                { key: 'unread', label: isRTL ? 'جديد' : 'Unread' },
              ] as { key: LibraryFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all ${
                  filter === f.key
                    ? 'bg-[#8B0025] text-[#FFFAF4]'
                    : 'bg-[#FFFAF4] border border-[#E8C9C9] text-[#8B5A65] hover:text-[#8B0025]'
                }`}
              >
                {f.label}
              </button>
            ))}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as LibrarySort)}
              className="px-4 py-2.5 rounded-full bg-[#FFFAF4] border border-[#E8C9C9] text-xs font-bold text-[#8B0025] focus:outline-none"
            >
              <option value="recent_read">{isRTL ? 'الأحدث قراءة' : 'Recently Read'}</option>
              <option value="recent_purchased">{isRTL ? 'الأحدث شراءً' : 'Recently Purchased'}</option>
              <option value="title">{isRTL ? 'حسب العنوان' : 'Title (A–Z)'}</option>
            </select>
          </div>
        </div>

        {/* Library Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-64 rounded-3xl bg-[#FFFAF4] border border-[#E8C9C9] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-10 text-center rounded-3xl bg-[#FFFAF4] border border-[#E8C9C9]">
            <p className="text-sm font-bold text-[#8B0025]">{(error as Error).message}</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-24 text-center rounded-3xl bg-[#FFFAF4] border border-[#E8C9C9] px-6 max-w-xl mx-auto">
            <BookOpen size={44} className="mx-auto mb-4 text-[#E8D5A3]" />
            <h2 className="text-xl font-black text-[#8B0025] mb-2">
              {items.length === 0
                ? (isRTL ? 'مكتبتك الرقمية فارغة حالياً' : 'Your digital library is empty')
                : (isRTL ? 'لا توجد كتب مطابقة للبحث' : 'No matching ebooks found')}
            </h2>
            <p className="text-sm text-[#8B5A65] mb-6">
              {items.length === 0
                ? (isRTL ? 'عند شرائك لأي كتاب إلكتروني وتأكيد الدفع سيظهر هنا مباشرة للقراءة.' : 'Purchased ebooks appear here immediately once payment is confirmed.')
                : (isRTL ? 'جرّب تغيير كلمات البحث أو الفلتر.' : 'Try adjusting your search or filter.')}
            </p>
            <Link href="/store">
              <button className="px-7 py-3 rounded-full bg-[#8B0025] text-[#FFFAF4] font-bold text-xs hover:bg-[#6B0020] transition-all">
                {isRTL ? 'تصفح الكتب الإلكترونية' : 'Explore Ebooks'}
              </button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredItems.map((item, idx) => {
              const title = language === 'ar' ? item.book.title_ar : item.book.title_en;
              const authorName = item.book.authors
                ? (language === 'ar' ? item.book.authors.name_ar : item.book.authors.name_en)
                : (isRTL ? 'دار الرحاب' : 'Dar Al-Rehab');
              const pct = Math.round(Number(item.progress?.progress_percent || 0));
              const hasStarted = pct > 0 || Number(item.progress?.char_offset || 0) > 0;

              return (
                <motion.div
                  key={item.ownershipId}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="bg-[#FFFAF4] border border-[#E8C9C9] rounded-3xl p-5 shadow-sm hover:shadow-lg hover:border-[#E8D5A3] transition-all flex flex-col justify-between gap-4"
                >
                  <div className="flex gap-4">
                    <div className="w-24 h-36 rounded-2xl overflow-hidden bg-[#F9EDE8] border border-[#E8C9C9] flex-shrink-0">
                      {item.book.cover_url ? (
                        <img src={item.book.cover_url} alt={title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#8B0025]">
                          <BookOpen size={28} />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-bold text-[#8B5A65] truncate mb-1">{authorName}</p>
                        <h3 className="font-black text-base text-[#8B0025] line-clamp-2 leading-snug mb-2">{title}</h3>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8B5A65]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={11} />
                            <span>{format(new Date(item.purchasedAt), 'dd/MM/yyyy')}</span>
                          </span>
                          {item.edition?.estimated_read_minutes ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock size={11} />
                              <span>{item.edition.estimated_read_minutes} {isRTL ? 'د' : 'm'}</span>
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                          <span className="text-[#8B5A65]">
                            {pct >= 98
                              ? (isRTL ? 'مكتمل' : 'Completed')
                              : hasStarted
                                ? (isRTL ? 'قيد القراءة' : 'In Progress')
                                : (isRTL ? 'لم يبدأ بعد' : 'Not started')}
                          </span>
                          <span className="text-[#8B0025]">{pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F9EDE8] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-l from-[#8B0025] to-[#6B0020] transition-all"
                            style={{ width: `${Math.max(pct, hasStarted ? 4 : 0)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <Link href={`/reader/${item.bookId}`}>
                    <motion.span
                      className="w-full py-3 rounded-full bg-[#8B0025] hover:bg-[#6B0020] text-[#FFFAF4] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all"
                      whileTap={{ scale: 0.98 }}
                    >
                      <BookOpen size={15} className="text-[#E8D5A3]" />
                      <span>
                        {hasStarted
                          ? (isRTL ? 'متابعة القراءة' : 'Continue Reading')
                          : (isRTL ? 'ابدأ القراءة الآن' : 'Start Reading')}
                      </span>
                      {isRTL ? <ArrowLeft size={14} /> : <ArrowRight size={14} />}
                    </motion.span>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
