import { motion } from 'framer-motion';
import { Link } from 'wouter';
import { Star, Eye, BookOpen, Tablet } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/i18n/LanguageContext';
import { supabase } from '@/lib/supabase';

interface BookCardProps {
  book: Record<string, any>;
  variant?: 'default' | 'compact' | 'featured';
  index?: number;
}

export function BookCard({ book, variant = 'default' }: BookCardProps) {
  const { t, isRTL, language } = useLanguage();
  const queryClient = useQueryClient();

  const handlePrefetch = () => {
    queryClient.prefetchQuery({
      queryKey: ['book', book.id],
      queryFn: async () => {
        const { data } = await supabase
          .from('books')
          .select('*, authors(*), worlds(*)')
          .eq('id', book.id)
          .single();
        return data;
      },
      staleTime: 5 * 60 * 1000,
    });
  };

  const title = language === 'ar' ? (book.title_ar || book.titleAr) : (book.title_en || book.titleEn);

  const authorData = Array.isArray(book.authors) ? book.authors[0] : book.authors;
  let authorName = authorData ? (language === 'ar' ? authorData.name_ar : authorData.name_en) : null;
  if (!authorName) {
    authorName = language === 'ar' ? book.authorNameAr : book.authorNameEn;
  }

  const physicalEnabled = book.physical_available ?? (book.format === 'physical' || book.format === 'both');
  const ebookEnabled = Boolean(book.ebook_available) && book.ebook_status === 'published';

  const displayPrice =
    !physicalEnabled && ebookEnabled && book.ebook_price !== null && book.ebook_price !== undefined
      ? book.ebook_price
      : book.price;

  const discount =
    (book.original_price || book.originalPrice) && Number(book.original_price || book.originalPrice) > Number(displayPrice)
      ? Math.round((1 - Number(displayPrice) / Number(book.original_price || book.originalPrice)) * 100)
      : null;

  return (
    <motion.div
      className="group relative bg-[#FFFAF4] border border-[#E8C9C9] rounded-3xl p-3 shadow-[0_8px_24px_-8px_rgba(139,0,37,0.08)] hover:shadow-[0_16px_36px_-10px_rgba(139,0,37,0.14)] hover:border-[#E8D5A3] transition-all duration-300"
      data-testid={`card-book-${book.id}`}
      onMouseEnter={handlePrefetch}
      whileHover={{ y: -4 }}
    >
      <Link href={`/book/${book.id}`}>
        <div className="cursor-pointer">
          {/* Cover Image Container */}
          <div className={`relative overflow-hidden rounded-2xl bg-[#F9EDE8] mb-3.5 shadow-md group-hover:shadow-lg transition-all ${
            variant === 'compact' ? 'aspect-[2/3] h-48' : 'aspect-[2/3]'
          }`}>
            {book.cover_url || book.coverUrl ? (
              <img
                src={book.cover_url || book.coverUrl}
                alt={title}
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#F9EDE8] text-[#E8D5A3]">
                <BookOpen size={36} />
              </div>
            )}

            {/* Price Tag Floating */}
            <div className={`absolute bottom-2.5 ${isRTL ? 'left-2.5' : 'right-2.5'}`}>
              <div className="bg-[#8B0025]/95 backdrop-blur-md px-3 py-1 rounded-full border border-[#E8D5A3]/60 shadow-md">
                <span className="text-[#FFFAF4] font-bold text-xs font-arabic">
                  {displayPrice} <span className="text-[10px] text-[#E8D5A3]">{t.common.currency}</span>
                </span>
              </div>
            </div>

            {/* Badges */}
            <div className={`absolute top-2.5 ${isRTL ? 'right-2.5' : 'left-2.5'} flex flex-col gap-1.5`}>
              {(book.is_new || book.isNew) && (
                <span className="px-2.5 py-0.5 bg-[#E8D5A3] text-[#6B0020] text-[10px] font-black rounded-full shadow-sm font-arabic">
                  {isRTL ? 'جديد' : 'NEW'}
                </span>
              )}
              {ebookEnabled && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#6B0020]/90 text-[#E8D5A3] text-[10px] font-bold rounded-full shadow-sm font-arabic border border-[#E8D5A3]/40">
                  <Tablet size={9} />
                  <span>{isRTL ? 'كتاب إلكتروني' : 'Ebook'}</span>
                </span>
              )}
              {discount && (
                <span className="px-2 py-0.5 bg-[#A33B32] text-[#FFFAF4] text-[10px] font-bold rounded-full shadow-sm">
                  -{discount}%
                </span>
              )}
            </div>

            {/* Hover View Detail Icon */}
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300 bg-[#8B0025]/20 backdrop-blur-[2px]">
              <div className="w-11 h-11 bg-[#E8D5A3] text-[#6B0020] rounded-full flex items-center justify-center shadow-lg scale-90 group-hover:scale-100 transition-transform duration-300">
                <Eye size={18} />
              </div>
            </div>
          </div>

          {/* Info Area */}
          <div className={`${isRTL ? 'text-right' : 'text-left'} px-1 pb-1 font-arabic`}>
            <p className="text-[#8B5A65] font-bold text-xs mb-1 line-clamp-1">
              {authorName || (isRTL ? 'دار الرحاب' : 'Dar Al-Rehab')}
            </p>
            <h3 className="font-extrabold text-[#8B0025] text-sm leading-snug line-clamp-1 mb-2 group-hover:text-[#6B0020] transition-colors">
              {title}
            </h3>

            {/* Rating & Format Footer */}
            <div className={`flex items-center justify-between text-xs pt-2 border-t border-[#E8C9C9]/40 ${isRTL ? 'flex-row' : ''}`}>
              <div className="flex items-center gap-1">
                <Star size={12} className="fill-[#E8D5A3] text-[#8B0025]" />
                <span className="font-bold text-[#8B0025] text-[11px]">{book.rating || '5.0'}</span>
              </div>
              <span className="text-[11px] font-semibold text-[#8B5A65]">
                {book.genre_ar || book.genre || (isRTL ? 'أدب' : 'Literature')}
              </span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
