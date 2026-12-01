import { useRoute, Link } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect, useMemo } from 'react';
import { 
  Star, ShoppingCart, BookOpen, Play, 
  ArrowLeft, ArrowRight, ShieldCheck, MessageCircle,
  X, Check, Tablet, Layers, Lock
} from 'lucide-react';
import { BookCard } from '@/components/BookCard';
import { useLanguage } from '@/i18n/LanguageContext';
import { useCart, type CartItemFormat } from '@/contexts/CartContext';
import { useBook, useBooks, useBookRating, useRateBook, useBookReviews, useBookOwnership } from '@/services/supabase.hooks';
import { useAuth } from '@/contexts/useAuth';
import { useToast } from '@/hooks/use-toast';
import { sanitizeHTML } from '@/lib/sanitize';
import { SEO } from '@/components/SEO';
import { useDiscovery } from '@/hooks/useDiscovery';

// Extract YouTube ID Utility
function getYouTubeID(url: string) {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
}

export function BookDetail() {
  const { t, isRTL, language } = useLanguage();
  const [, paramsBook] = useRoute('/book/:id');
  const [, paramsBooks] = useRoute('/books/:id');
  const bookId = paramsBook?.id || paramsBooks?.id;
  const { user } = useAuth();
  const { toast } = useToast();
  
  const { data: book, isLoading: bookLoading } = useBook(bookId);
  const { addItem, openCart } = useCart();
  const { data: recommendedData } = useBooks({ genre: book?.genre });
  const { data: rating } = useBookRating(bookId);
  const { data: reviews, isLoading: reviewsLoading } = useBookReviews(bookId);
  const { data: ebookOwnership } = useBookOwnership(user?.id, bookId);
  const rateBook = useRateBook();

  const [hoverRating, setHoverRating] = useState(0);
  const [isRating, setIsRating] = useState(false);
  const [showTrailer, setShowTrailer] = useState(false);
  const { trackView } = useDiscovery();

  const physicalAvailable = useMemo(() => {
    if (!book) return true;
    return book.physical_available ?? (book.format === 'physical' || book.format === 'both');
  }, [book]);

  const ebookAvailable = useMemo(() => {
    if (!book) return false;
    return Boolean(book.ebook_available) && book.ebook_status === 'published';
  }, [book]);

  const [selectedFormat, setSelectedFormat] = useState<CartItemFormat>('physical');

  useEffect(() => {
    if (!book) return;
    if (!physicalAvailable && ebookAvailable) {
      setSelectedFormat('ebook');
    } else if (physicalAvailable) {
      setSelectedFormat('physical');
    }
  }, [book, physicalAvailable, ebookAvailable]);

  useEffect(() => {
    if (book) trackView(book);
  }, [book, trackView]);

  const userReview = useMemo(() => {
    if (!user || !reviews) return { rating: 0, comment: '' };
    const myReview = (reviews as any[]).find((r: { user_id: string }) => r.user_id === user.id);
    return myReview ? { rating: myReview.rating, comment: myReview.comment || '' } : { rating: 0, comment: '' };
  }, [user, reviews]);

  const userRating = userReview.rating;
  const [draftRating, setDraftRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');

  useEffect(() => {
    if (userRating > 0) setDraftRating(userRating);
    if (userReview.comment) setReviewComment(userReview.comment);
  }, [userRating, userReview.comment]);

  const youtubeId = useMemo(() => book?.trailer_url ? getYouTubeID(book.trailer_url) : null, [book?.trailer_url]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTrailer(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  if (bookLoading) {
    return (
      <div className="min-h-screen pt-24 flex items-center justify-center bg-[#FDF8F0]">
        <div className="w-12 h-12 border-4 border-[#E8C9C9] border-t-[#8B0025] rounded-full animate-spin" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="min-h-screen pt-24 flex items-center justify-center bg-[#FDF8F0] font-arabic">
        <div className="text-center p-8 bg-[#FFFAF4] rounded-3xl border border-[#E8C9C9]">
          <h2 className="text-[#8B0025] text-xl font-bold mb-4">{isRTL ? 'الكتاب غير موجود' : 'Book Not Found'}</h2>
          <Link href="/store">
            <span className="text-[#E8D5A3] font-bold text-sm cursor-pointer hover:underline">{t.common.backToHome}</span>
          </Link>
        </div>
      </div>
    );
  }

  const title = language === 'ar' ? book.title_ar : book.title_en;
  const authorRecord = Array.isArray(book.authors) ? book.authors[0] : book.authors;
  const authorName = authorRecord ? (language === 'ar' ? authorRecord.name_ar : authorRecord.name_en) : (isRTL ? 'دار الرحاب' : 'Dar Al-Rehab');
  const description = language === 'ar' ? book.description_ar : book.description_en;
  const recommended = (recommendedData ?? []).filter((b: any) => b.id !== book.id).slice(0, 4);
  const discount = book.original_price ? Math.round((1 - book.price / book.original_price) * 100) : null;

  const handleSubmitReview = async () => {
    if (!user?.id) {
      toast({ title: language === 'ar' ? 'سجّل دخولك للتقييم' : 'Please login to rate', variant: 'destructive' });
      return;
    }
    if (draftRating === 0) {
      toast({ title: language === 'ar' ? 'الرجاء اختيار تقييم' : 'Please select a star rating', variant: 'destructive' });
      return;
    }
    setIsRating(true);
    try {
      await rateBook.mutateAsync({ 
        bookId: book.id, 
        rating: draftRating, 
        userId: user.id as string,
        comment: reviewComment.trim()
      });
      toast({ title: language === 'ar' ? 'تم تسجيل تقييمك بنجاح!' : 'Your review has been recorded!' });
    } catch (err: any) {
      console.error('[Rating Error]', err?.message || err);
      toast({ title: err?.message || 'Failed to save review', variant: 'destructive' });
    } finally {
      setIsRating(false);
    }
  };

  return (
    <div className="min-h-screen pt-24 bg-[#FDF8F0] pb-32 font-arabic text-[#3D0010]">
      
      {/* Video Trailer Modal */}
      <AnimatePresence>
        {showTrailer && youtubeId && (
          <motion.div 
            className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 md:p-8"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button 
              onClick={() => setShowTrailer(false)}
              className="absolute top-6 right-6 w-12 h-12 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-all z-[110]"
            >
              <X size={24} />
            </button>
            <motion.div 
              className="w-full max-w-5xl aspect-video rounded-3xl overflow-hidden shadow-2xl border border-white/20 bg-black relative"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
            >
              <iframe
                src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&rel=0&modestbranding=1`}
                title="Trailer"
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <SEO
        title={`${title} — دار الرحاب للنشر والتوزيع`}
        description={language === 'ar'
          ? (book.description_ar?.slice(0, 160) || book.title_ar)
          : (book.description_en?.slice(0, 160) || book.title_en)}
        image={book.cover_url || undefined}
        type="book"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        
        {/* Breadcrumb Navigation */}
        <Link href="/store">
          <motion.button
            className={`inline-flex items-center gap-2 text-xs font-bold text-[#8B5A65] hover:text-[#8B0025] transition-colors mb-10 ${isRTL ? 'flex-row' : ''}`}
            whileHover={{ x: isRTL ? 3 : -3 }}
          >
            {isRTL ? <ArrowRight size={14} className="text-[#E8D5A3]" /> : <ArrowLeft size={14} className="text-[#E8D5A3]" />}
            <span>{isRTL ? 'العودة إلى متجر الكتب' : 'Back to Book Catalog'}</span>
          </motion.button>
        </Link>

        {/* Book Overview Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start mb-24">
          
          {/* Cover Art Column (5 cols) */}
          <motion.div
            className="lg:col-span-5 flex justify-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7 }}
          >
            <div className="relative w-full max-w-sm">
              {/* Pedestal shadow and card */}
              <div className="relative rounded-[2rem] overflow-hidden bg-[#FFFAF4] p-3 border border-[#E8C9C9] shadow-[0_24px_50px_-15px_rgba(35,67,46,0.18)]">
                <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#F9EDE8]">
                  {book.cover_url ? (
                    <img
                      src={book.cover_url}
                      alt={title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#F9EDE8] text-[#E8D5A3]">
                      <BookOpen size={48} />
                    </div>
                  )}

                  {youtubeId && (
                    <button 
                      onClick={() => setShowTrailer(true)}
                      className="absolute inset-0 bg-[#8B0025]/30 hover:bg-[#8B0025]/40 transition-colors flex items-center justify-center group"
                    >
                      <div className="w-16 h-16 rounded-full bg-[#FFFAF4] text-[#8B0025] flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                        <Play size={24} className="ml-0.5 text-[#E8D5A3]" fill="#E8D5A3" />
                      </div>
                    </button>
                  )}
                </div>

                {book.is_new && (
                  <div className={`absolute top-6 ${isRTL ? 'right-6' : 'left-6'} px-3.5 py-1 rounded-full bg-[#E8D5A3] text-[#6B0020] text-xs font-bold shadow-md`}>
                    {isRTL ? 'إصدار حديث' : 'NEW'}
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          {/* Book Information Column (7 cols) */}
          <motion.div
            className={`lg:col-span-7 ${isRTL ? 'text-right' : 'text-left'}`}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            {/* Genre & Discount Badges */}
            <div className={`flex items-center gap-2 mb-4 ${isRTL ? 'justify-start' : ''}`}>
              <span className="px-3.5 py-1 rounded-full bg-[#F9EDE8] text-[#8B0025] text-xs font-bold border border-[#E8C9C9]">
                {language === 'ar' ? (book.genre_ar || book.genre) : book.genre}
              </span>
              {discount && (
                <span className="px-3 py-1 rounded-full bg-[#A33B32] text-[#FFFAF4] text-xs font-bold">
                  -{discount}%
                </span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#8B0025] leading-tight mb-4 tracking-tight">
              {title}
            </h1>

            {/* Author */}
            {book.author_id ? (
              <Link href={`/authors/${book.author_id}`}>
                <p className="text-lg font-bold text-[#8B5A65] mb-6 hover:text-[#8B0025] transition-colors inline-flex items-center gap-2 cursor-pointer">
                  <ShieldCheck size={18} className="text-[#8B0025]" />
                  <span>{authorName}</span>
                </p>
              </Link>
            ) : (
              <p className="text-lg font-bold text-[#8B5A65] mb-6">
                {authorName}
              </p>
            )}

            {/* Owned Ebook Banner — Instant Read Access */}
            {ebookOwnership && (
              <div className="mb-6 p-5 rounded-3xl bg-gradient-to-l from-[#8B0025] to-[#6B0020] text-[#FFFAF4] shadow-lg border border-[#E8D5A3]/40 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#E8D5A3] text-[#6B0020] flex items-center justify-center flex-shrink-0">
                    <BookOpen size={22} />
                  </div>
                  <div>
                    <p className="font-black text-sm">
                      {isRTL ? 'أنت تمتلك النسخة الإلكترونية من هذا الكتاب' : 'You own the Digital Ebook edition'}
                    </p>
                    <p className="text-xs text-[#E8D5A3]">
                      {isRTL ? 'متاح للقراءة الفورية عبر قارئ دار الرحاب المحمي' : 'Available to read immediately in Dar Al-Rehab Reader'}
                    </p>
                  </div>
                </div>
                <Link href={`/reader/${book.id}`}>
                  <motion.span
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#E8D5A3] text-[#6B0020] font-black text-xs cursor-pointer shadow-md hover:bg-[#F0E6C8] transition-all"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                  >
                    <BookOpen size={15} />
                    <span>{isRTL ? 'اقرأ الكتاب الآن' : 'Read Ebook Now'}</span>
                  </motion.span>
                </Link>
              </div>
            )}

            {/* Purchasing Options Selector (Physical / Ebook / Both) */}
            {(() => {
              const physicalPrice = Number(book.price || 0);
              const ebookPrice = Number(book.ebook_price ?? book.price ?? 0);
              const bundlePrice =
                book.bundle_price !== null && book.bundle_price !== undefined
                  ? Number(book.bundle_price)
                  : physicalPrice + ebookPrice;

              const formatOptions: {
                key: CartItemFormat;
                available: boolean;
                title: string;
                subtitle: string;
                price: number;
                icon: typeof BookOpen;
              }[] = [
                {
                  key: 'physical',
                  available: physicalAvailable,
                  title: isRTL ? 'النسخة الورقية المطبوعة' : 'Physical Hardcover',
                  subtitle: isRTL ? 'توصيل لباب المنزل' : 'Printed edition delivered',
                  price: physicalPrice,
                  icon: BookOpen,
                },
                {
                  key: 'ebook',
                  available: ebookAvailable,
                  title: isRTL ? 'الكتاب الإلكتروني (Ebook)' : 'Digital Ebook Edition',
                  subtitle: isRTL ? 'قراءة فورية داخل الموقع' : 'Read immediately on website',
                  price: ebookPrice,
                  icon: Tablet,
                },
                {
                  key: 'both',
                  available: physicalAvailable && ebookAvailable,
                  title: isRTL ? 'النسخة الورقية + الإلكترونية' : 'Physical + Ebook Bundle',
                  subtitle: isRTL ? 'احصل على النسختين معاً' : 'Get both editions together',
                  price: bundlePrice,
                  icon: Layers,
                },
              ];

              const visibleOptions = formatOptions.filter((o) => o.available);
              const activeOption =
                visibleOptions.find((o) => o.key === selectedFormat) || visibleOptions[0] || formatOptions[0];

              const ctaLabel =
                activeOption.key === 'ebook'
                  ? isRTL
                    ? 'شراء النسخة الإلكترونية — أضف للسلة'
                    : 'Purchase Ebook — Add to Cart'
                  : activeOption.key === 'both'
                    ? isRTL
                      ? 'أضف النسختين (ورقي + إلكتروني) للسلة'
                      : 'Add Physical + Ebook to Cart'
                    : isRTL
                      ? 'أضف النسخة الورقية للسلة'
                      : 'Add Physical Book to Cart';

              const alreadyOwnsSelectedEbook =
                Boolean(ebookOwnership) && (activeOption.key === 'ebook' || activeOption.key === 'both');

              return (
                <>
                  {visibleOptions.length > 0 && (
                    <div className="mb-6">
                      <p className="text-xs font-bold text-[#8B5A65] mb-3">
                        {isRTL ? 'اختر صيغة الشراء المناسبة:' : 'Select Edition Format:'}
                      </p>
                      <div className={`grid gap-3 ${visibleOptions.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : visibleOptions.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                        {visibleOptions.map((opt) => {
                          const Icon = opt.icon;
                          const isSelected = activeOption.key === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setSelectedFormat(opt.key)}
                              data-testid={`select-format-${opt.key}`}
                              className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2 ${isRTL ? 'text-right' : 'text-left'} ${
                                isSelected
                                  ? 'border-[#8B0025] bg-[#8B0025]/[0.04] shadow-md'
                                  : 'border-[#E8C9C9] bg-[#FFFAF4] hover:border-[#E8D5A3]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 w-full">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${isSelected ? 'bg-[#8B0025] text-[#E8D5A3]' : 'bg-[#F9EDE8] text-[#8B0025]'}`}>
                                  <Icon size={16} />
                                </div>
                                {isSelected && (
                                  <span className="w-5 h-5 rounded-full bg-[#8B0025] text-[#FFFAF4] flex items-center justify-center">
                                    <Check size={12} />
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className="font-extrabold text-sm text-[#8B0025]">{opt.title}</p>
                                <p className="text-[11px] text-[#8B5A65] mt-0.5">{opt.subtitle}</p>
                              </div>
                              <p className="font-black text-lg text-[#8B0025]">
                                {opt.price} <span className="text-xs font-bold text-[#8B5A65]">{t.common.currency}</span>
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Price and Cart Action */}
                  <div className={`flex flex-wrap items-center gap-6 p-6 rounded-3xl bg-[#FFFAF4] border border-[#E8C9C9] shadow-sm mb-10 ${isRTL ? 'flex-row' : ''}`}>
                    <div>
                      <span className="text-xs text-[#8B5A65] block mb-1">
                        {activeOption.key === 'ebook'
                          ? isRTL
                            ? 'سعر النسخة الإلكترونية'
                            : 'Ebook Price'
                          : activeOption.key === 'both'
                            ? isRTL
                              ? 'سعر الباقة المزدوجة'
                              : 'Bundle Price'
                            : isRTL
                              ? 'سعر النسخة الورقية'
                              : 'Physical Price'}
                      </span>
                      <div className="flex items-baseline gap-3">
                        <span className="text-3xl sm:text-4xl font-black text-[#8B0025]">
                          {activeOption.price} <span className="text-sm text-[#8B5A65] font-bold">{t.common.currency}</span>
                        </span>
                        {activeOption.key === 'physical' && book.original_price && book.original_price > book.price && (
                          <span className="text-lg text-[#8B5A65] line-through font-semibold">
                            {book.original_price} {t.common.currency}
                          </span>
                        )}
                      </div>
                      {activeOption.key === 'ebook' && (
                        <p className="text-[11px] text-[#8B5A65] font-bold mt-1 flex items-center gap-1">
                          <Lock size={11} className="text-[#8B0025]" />
                          <span>{isRTL ? 'قراءة محمية داخل المنصة — بدون شحن' : 'Protected online reader — no shipping needed'}</span>
                        </p>
                      )}
                    </div>

                    {alreadyOwnsSelectedEbook ? (
                      <Link href={`/reader/${book.id}`} className="mr-auto">
                        <motion.span
                          className="inline-flex items-center gap-3 px-8 py-4 rounded-full font-bold text-sm bg-[#8B0025] text-[#FFFAF4] hover:bg-[#6B0020] shadow-lg shadow-[#8B0025]/15 transition-all cursor-pointer"
                          whileHover={{ scale: 1.02, y: -2 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          <BookOpen size={18} className="text-[#E8D5A3]" />
                          <span>{isRTL ? 'تمتلك هذا الكتاب — اقرأ الآن' : 'Owned — Open Ebook Reader'}</span>
                        </motion.span>
                      </Link>
                    ) : (
                      <motion.button
                        onClick={() => {
                          addItem({
                            bookId: book.id,
                            title: title,
                            coverUrl: book.cover_url || '',
                            price: Number(activeOption.price),
                            quantity: 1,
                            format: activeOption.key,
                          });
                          openCart();
                        }}
                        data-testid="add-to-cart-btn"
                        className="mr-auto inline-flex items-center gap-3 px-8 py-4 rounded-full font-bold text-sm bg-[#8B0025] text-[#FFFAF4] hover:bg-[#6B0020] shadow-lg shadow-[#8B0025]/15 transition-all"
                        whileHover={{ scale: 1.02, y: -2 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        {activeOption.key === 'ebook' ? (
                          <Tablet size={18} className="text-[#E8D5A3]" />
                        ) : (
                          <ShoppingCart size={18} className="text-[#E8D5A3]" />
                        )}
                        <span>{ctaLabel}</span>
                      </motion.button>
                    )}
                  </div>
                </>
              );
            })()}

            {/* Meta Specifications */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-10 text-center">
              {[
                { label: t.book.pages, value: `${book.pages || 0} ${isRTL ? 'صفحة' : 'Pages'}` },
                { label: isRTL ? 'التجليد' : 'Format', value: book.format === 'physical' ? 'ورقي فاخر' : book.format === 'digital' ? 'رقمي' : 'ورقي فاخر' },
                { label: isRTL ? 'سنة النشر' : 'Year', value: book.published_date ? new Date(book.published_date).getFullYear() : '2025' },
                { label: t.book.language, value: book.language === 'en' ? 'الإنجليزية' : 'العربية' },
              ].map(({ label, value }) => (
                <div key={label} className="bg-[#FFFAF4] rounded-2xl p-4 border border-[#E8C9C9]">
                  <p className="text-[11px] font-bold text-[#8B5A65] mb-1">{label}</p>
                  <p className="font-extrabold text-xs text-[#8B0025]">{value}</p>
                </div>
              ))}
            </div>

            {/* Description & Synopsis */}
            <div className="bg-[#FFFAF4] rounded-3xl p-6 sm:p-8 border border-[#E8C9C9] shadow-sm mb-10">
              <h3 className="text-lg font-bold text-[#8B0025] mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#E8D5A3]" />
                <span>{isRTL ? 'عن هذا الإصدار' : 'About This Book'}</span>
              </h3>
              <div 
                className="text-base text-[#3D0010]/90 leading-relaxed font-arabic"
                dangerouslySetInnerHTML={{ __html: sanitizeHTML(description?.replace(/\n/g, '<br/>') || '') }}
              />
            </div>

          </motion.div>

        </div>

        {/* Rating and Reviews Section */}
        <section className="mb-24">
          <div className="bg-[#FFFAF4] rounded-3xl p-8 sm:p-12 border border-[#E8C9C9] shadow-sm">
            <h3 className="text-2xl font-bold text-[#8B0025] mb-8 flex items-center gap-3">
              <MessageCircle size={22} className="text-[#E8D5A3]" />
              <span>{isRTL ? 'تقييمات وآراء القراء' : 'Reader Reviews & Ratings'}</span>
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Rating Summary */}
              <div className="lg:col-span-5 p-6 rounded-2xl bg-[#F9EDE8]/40 border border-[#E8C9C9]">
                <div className="flex items-center gap-4 mb-6">
                  <span className="text-5xl font-black text-[#8B0025]">
                    {(rating?.average || 5).toFixed(1)}
                  </span>
                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} size={16} className="fill-[#E8D5A3] text-[#E8D5A3]" />
                      ))}
                    </div>
                    <span className="text-xs text-[#8B5A65] font-bold">
                      {rating?.count || 1} {isRTL ? 'تقييماً معتمداً' : 'Verified Reviews'}
                    </span>
                  </div>
                </div>

                {/* Rating Input Form */}
                <div className="pt-6 border-t border-[#E8C9C9]/60">
                  <p className="text-xs font-bold text-[#8B0025] mb-3">
                    {userRating > 0 ? (isRTL ? 'تعديل تقييمك:' : 'Edit review:') : (isRTL ? 'أضف تقييمك ورأيك:' : 'Add your rating:')}
                  </p>
                  <div className="flex items-center gap-1.5 mb-4">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setDraftRating(star)}
                        className="transition-transform hover:scale-110"
                      >
                        <Star
                          size={24}
                          className={`${
                            star <= (hoverRating || draftRating || 0)
                              ? 'fill-[#E8D5A3] text-[#E8D5A3]'
                              : 'text-[#E8C9C9]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={isRTL ? 'شاركنا انطباعك عن الكتاب...' : 'Share your impressions...'}
                    className="w-full bg-[#FFFAF4] border border-[#E8C9C9] rounded-xl p-3 text-sm text-[#3D0010] placeholder-[#8B5A65]/60 focus:outline-none focus:border-[#E8D5A3] mb-3 resize-none"
                    rows={3}
                  />

                  <button
                    onClick={handleSubmitReview}
                    disabled={isRating}
                    className="w-full py-2.5 rounded-full font-bold text-xs bg-[#8B0025] text-[#FFFAF4] hover:bg-[#6B0020] transition-colors"
                  >
                    {isRating ? (isRTL ? 'جاري الحفظ...' : 'Saving...') : (isRTL ? 'إرسال التقييم' : 'Submit Review')}
                  </button>
                </div>
              </div>

              {/* Review List */}
              <div className="lg:col-span-7 space-y-4">
                {reviewsLoading ? (
                  <div className="h-28 bg-[#F9EDE8] rounded-2xl animate-pulse" />
                ) : reviews && (reviews as any[]).length > 0 ? (
                  (reviews as any[]).map((rev: any) => (
                    <div key={rev.id} className="p-5 rounded-2xl bg-[#F9EDE8]/20 border border-[#E8C9C9]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-sm text-[#8B0025]">
                          {rev.profiles?.full_name || (isRTL ? 'قارئ موثوق' : 'Verified Reader')}
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={12}
                              className={s <= rev.rating ? 'fill-[#E8D5A3] text-[#E8D5A3]' : 'text-[#E8C9C9]'}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-[#3D0010]/80 leading-relaxed">
                        "{rev.comment || (isRTL ? 'إصدار استثنائي ومتقن الإخراج.' : 'Exceptional edition.')}"
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center bg-[#F9EDE8]/20 rounded-2xl border border-[#E8C9C9]">
                    <p className="text-sm text-[#8B5A65]">
                      {isRTL ? 'كن أول من يشاركنا انطباعه عن هذا الإصدار الرفيع.' : 'Be the first to share your review of this book.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Recommended Books Section */}
        {recommended.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-8">
              <div>
                <span className="text-xs font-bold text-[#E8D5A3] tracking-widest uppercase block mb-1">
                  {isRTL ? 'مختارات مماثلة' : 'Related Titles'}
                </span>
                <h3 className="text-2xl font-bold text-[#8B0025]">
                  {isRTL ? 'إصدارات قد تنال إعجابك' : 'You May Also Enjoy'}
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {recommended.map((b: any, i: number) => (
                <BookCard key={b.id} book={b} index={i} />
              ))}
            </div>
          </section>
        )}

      </div>
    </div>
  );
}
