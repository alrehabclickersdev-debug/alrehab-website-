import { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'wouter';
import { 
  ChevronLeft, 
  ChevronRight, 
  Sparkles, 
  BookOpen, 
  Feather, 
  Compass, 
  Award, 
  Scroll, 
  ArrowLeft, 
  ArrowRight,
  Eye,
  CheckCircle2
} from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useBooks, useAuthors } from '@/services/supabase.hooks';
import { SEO } from '@/components/SEO';

// ─── 1. HERO SECTION ──────────────────────────────────────────────────────────
function HeroSection() {
  const { isRTL } = useLanguage();

  return (
    <section 
      id="hero-section"
      className="relative flex items-center overflow-hidden bg-[#FDF8F0] pt-24 pb-12 lg:min-h-[96vh] lg:pt-28 lg:pb-20"
      style={{
        backgroundImage: `url('/alrehab-bg.png')`,
        backgroundColor: '#FDF8F0',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          
          {/* Spacer for the Left Side where the 3D Books & Pedestal live in the background image */}
          <div className="hidden lg:block lg:col-span-6" />

          {/* Right Side: Interactive Action Area */}
          <motion.div
            className={`lg:col-span-6 flex flex-col ${isRTL ? 'text-right items-start' : 'text-left items-start'}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Mobile Spacer so the background photo at the top is completely visible without any overlapping */}
            <div className="block lg:hidden w-full h-[52vw] sm:h-[46vw] max-h-[360px]" />

            {/* Semantic Heading for SEO & Screen Readers */}
            <h1 className="sr-only">
              {isRTL ? 'دار الرحاب للنشر والتوزيع — من رحاب الفكرة إلى خلود الحكاية' : 'Dar Al-Rehab Publishing — From Idea to Story'}
            </h1>
            <p className="sr-only">
              {isRTL
                ? 'نمنح الكلمات بيتاً، والأفكار طريقاً إلى القارئ. دار نشر أدبية عريقة تحتفي بجوهر الفكر، وسحر السرد، وبراعة الإبداع العربي.'
                : 'Providing words a sanctuary, and ideas an enduring path to the reader.'}
            </p>

            {/* Desktop spacer to push buttons right below the background graphic text */}
            <div className="hidden lg:block h-64 xl:h-72" />

            {/* CTA Buttons */}
            <div className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 sm:gap-4 w-full sm:w-auto mt-2 lg:mt-0 ${isRTL ? 'sm:flex-row' : ''}`}>
              <Link href="/store" className="w-full sm:w-auto">
                <motion.span
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-3 px-8 py-4 rounded-full font-arabic font-bold text-sm bg-[#8B0025] text-[#FFFAF4] shadow-xl shadow-[#8B0025]/25 hover:bg-[#6B0020] cursor-pointer transition-all border border-[#E8D5A3]/40"
                  whileHover={{ scale: 1.04, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                >
                  <span>{isRTL ? 'اكتشف إصداراتنا' : 'Explore Publications'}</span>
                  {isRTL ? <ArrowLeft size={16} className="text-[#E8D5A3]" /> : <ArrowRight size={16} className="text-[#E8D5A3]" />}
                </motion.span>
              </Link>

              <Link href="/about" className="w-full sm:w-auto">
                <motion.span
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-7 py-4 rounded-full font-arabic font-bold text-sm text-[#8B0025] bg-[#FFFAF4]/90 backdrop-blur-md border border-[#E8D5A3]/60 hover:bg-[#F9EDE8] cursor-pointer transition-all shadow-sm"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Scroll size={16} className="text-[#E8D5A3]" />
                  <span>{isRTL ? 'تعرف على دار الرحاب' : 'About Dar Al-Rehab'}</span>
                </motion.span>
              </Link>
            </div>

            {/* Editorial Mini Credo */}
            <div className="mt-6 pt-4 border-t border-[#E8C9C9]/60 flex flex-wrap items-center gap-3 sm:gap-6 text-xs text-[#3D0010] font-arabic font-bold w-full">
              <div className="flex items-center gap-2 bg-[#FFFAF4]/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-[#E8C9C9]/50 shadow-xs">
                <CheckCircle2 size={15} className="text-[#E8D5A3]" />
                <span>{isRTL ? 'طباعة فاخرة ومستدامة' : 'Fine Sustainable Printing'}</span>
              </div>
              <div className="flex items-center gap-2 bg-[#FFFAF4]/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-[#E8C9C9]/50 shadow-xs">
                <CheckCircle2 size={15} className="text-[#E8D5A3]" />
                <span>{isRTL ? 'تحكيم أدبي وفكري دقيق' : 'Rigorous Editorial Review'}</span>
              </div>
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
}

// ─── 2. BRAND VALUES SECTION ──────────────────────────────────────────────────
function BrandValuesSection() {
  const { isRTL } = useLanguage();

  const values = [
    {
      title: isRTL ? 'إصدارات منتقاة' : 'Curated Publications',
      desc: isRTL ? 'نختار لكم أجود الأعمال الأدبية والفكرية والكلاسيكية بعناية فائقة.' : 'Meticulously selecting the finest literary, intellectual, and classic titles.',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      ),
    },
    {
      title: isRTL ? 'رعاية الكلمة' : 'Guardianship of the Word',
      desc: isRTL ? 'نؤمن بقوة الكلمة في صناعة مستقبل أفضل وإثراء العقل الإنساني.' : 'Believing in the power of the word to build an enlightened and enduring future.',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      ),
    },
    {
      title: isRTL ? 'رحلة مع المؤلف' : 'A Journey with the Author',
      desc: isRTL ? 'نرافق المبدعين في مسيرتهم الكاملة من لحظة الفكرة وحتى تمام النشر.' : 'Accompanying creators on their creative path from inception to distribution.',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      ),
    },
  ];

  return (
    <section className="py-14 bg-[#F9EDE8]/60 border-y border-[#E8C9C9]/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-[#E8C9C9]/60">
          {values.map((item, idx) => (
            <motion.div
              key={idx}
              className={`flex items-start gap-4 p-6 ${idx === 0 ? 'md:pr-0' : ''} ${idx === 2 ? 'md:pl-0' : ''} font-arabic`}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.15, duration: 0.6 }}
            >
              {/* Circular Antique-Gold Outlined Icon */}
              <div 
                className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0 text-[#E8D5A3] bg-[#FFFAF4] border-2 border-[#E8D5A3] shadow-sm"
              >
                {item.icon}
              </div>

              <div>
                <h3 className="text-lg font-bold text-[#8B0025] mb-1.5">
                  {item.title}
                </h3>
                <p className="text-sm text-[#8B5A65] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── 3. LATEST PUBLICATIONS SECTION ──────────────────────────────────────────
function LatestPublicationsSection() {
  const { isRTL, language } = useLanguage();
  const { data: booksData } = useBooks({ status: undefined });
  const books = (booksData ?? []).slice(0, 8);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const amount = 340;
    scrollRef.current.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  return (
    <section className="py-24 bg-[#FDF8F0] relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 font-arabic">

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#E8D5A3] tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E8D5A3]" />
              <span>{isRTL ? 'إصدارات جديدة' : 'New Arrivals'}</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#8B0025] tracking-tight">
              {isRTL ? 'أحدث إصداراتنا' : 'Latest Publications'}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <Link href="/store">
              <motion.span
                className="inline-flex items-center gap-2 text-sm font-bold text-[#8B0025] hover:text-[#E8D5A3] transition-colors cursor-pointer"
                whileHover={{ x: isRTL ? -4 : 4 }}
              >
                <span>{isRTL ? 'استكشف جميع الإصدارات' : 'View All Publications'}</span>
                {isRTL ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
              </motion.span>
            </Link>

            {/* Slider Nav Buttons */}
            <div className="hidden sm:flex items-center gap-2">
              <button
                onClick={() => scroll(isRTL ? 'right' : 'left')}
                className="w-10 h-10 rounded-full border border-[#E8C9C9] bg-[#FFFAF4] text-[#3D0010] hover:border-[#E8D5A3] hover:text-[#E8D5A3] flex items-center justify-center transition-colors shadow-sm"
                aria-label="Previous"
              >
                <ChevronRight size={18} />
              </button>
              <button
                onClick={() => scroll(isRTL ? 'left' : 'right')}
                className="w-10 h-10 rounded-full border border-[#E8C9C9] bg-[#FFFAF4] text-[#3D0010] hover:border-[#E8D5A3] hover:text-[#E8D5A3] flex items-center justify-center transition-colors shadow-sm"
                aria-label="Next"
              >
                <ChevronLeft size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Publications Carousel */}
        <div
          ref={scrollRef}
          className="flex gap-6 overflow-x-auto pb-6 scroll-smooth scrollbar-hide"
        >
          {books.length > 0 ? (
            books.map((book, idx) => {
              const title = language === 'ar' ? book.title_ar : book.title_en;
              const author = (book as any).authors
                ? (language === 'ar' ? (book as any).authors.name_ar : (book as any).authors.name_en)
                : '';

              return (
                <motion.div
                  key={book.id}
                  className="flex-shrink-0 w-64 sm:w-72 bg-[#FFFAF4] rounded-3xl p-4 border border-[#E8C9C9] shadow-[0_8px_24px_-8px_rgba(35,67,46,0.08)] hover:shadow-[0_16px_36px_-10px_rgba(35,67,46,0.14)] hover:border-[#E8D5A3] transition-all duration-300 group flex flex-col justify-between"
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.08 }}
                >
                  <Link href={`/book/${book.id}`}>
                    <div className="cursor-pointer">
                      {/* Cover Image Container */}
                      <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#F9EDE8] mb-4 shadow-md group-hover:shadow-lg transition-shadow">
                        {book.cover_url ? (
                          <img
                            src={book.cover_url}
                            alt={title}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#F9EDE8] text-[#E8D5A3]">
                            <BookOpen size={40} />
                          </div>
                        )}

                        {/* Price Badge */}
                        <div className={`absolute top-3 ${isRTL ? 'right-3' : 'left-3'} px-3 py-1 rounded-full bg-[#FFFAF4]/95 backdrop-blur-sm border border-[#E8C9C9] text-xs font-bold text-[#8B0025] shadow-sm`}>
                          {book.price} ج.م
                        </div>
                      </div>

                      {/* Genre Tag */}
                      <span className="text-[11px] font-bold text-[#E8D5A3] uppercase tracking-wider block mb-1">
                        {book.genre_ar || book.genre || 'أدب'}
                      </span>

                      {/* Title */}
                      <h3 className="font-bold text-base text-[#8B0025] line-clamp-1 mb-1 group-hover:text-[#E8D5A3] transition-colors">
                        {title}
                      </h3>

                      {/* Author */}
                      <p className="text-xs text-[#8B5A65] mb-4">
                        {author || 'دار الرحاب'}
                      </p>
                    </div>
                  </Link>

                  {/* Card Action Link */}
                  <div className="pt-3 border-t border-[#E8C9C9]/40 flex items-center justify-between text-xs font-bold text-[#8B0025]">
                    <Link href={`/book/${book.id}`}>
                      <span className="hover:text-[#E8D5A3] transition-colors cursor-pointer flex items-center gap-1.5">
                        <Eye size={14} className="text-[#E8D5A3]" />
                        <span>{isRTL ? 'تفاصيل الكتاب' : 'View Details'}</span>
                      </span>
                    </Link>
                    <span className="text-[#E8D5A3]">✦</span>
                  </div>
                </motion.div>
              );
            })
          ) : (
            // Placeholder skeletons
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex-shrink-0 w-64 sm:w-72 bg-[#FFFAF4] rounded-3xl p-4 border border-[#E8C9C9] animate-pulse">
                <div className="aspect-[3/4] rounded-2xl bg-[#F9EDE8] mb-4" />
                <div className="h-4 bg-[#F9EDE8] rounded w-3/4 mb-2" />
                <div className="h-3 bg-[#F9EDE8] rounded w-1/2" />
              </div>
            ))
          )}
        </div>

      </div>
    </section>
  );
}

// ─── 4. PUBLISHING CATEGORIES ────────────────────────────────────────────────
function PublishingCategoriesSection() {
  const { isRTL } = useLanguage();

  const categories = [
    {
      title: isRTL ? 'الروايات والقصص الأدبية' : 'Literary Fiction & Novels',
      desc: isRTL ? 'سرد رفيع ينبض بالعمق الإنساني والخيال الخلاب.' : 'Profound narratives resonating with human depth and imagination.',
      icon: '📖',
      genre: 'Literary',
    },
    {
      title: isRTL ? 'الفكر والفلسفة' : 'Thought & Philosophy',
      desc: isRTL ? 'مؤلفات تتناول الأسئلة الكبرى وتثري العقل العربي.' : 'Works engaging with life’s major intellectual enquiries.',
      icon: '🏛️',
      genre: 'Historical',
    },
    {
      title: isRTL ? 'التاريخ والتراث' : 'History & Heritage',
      desc: isRTL ? 'إضاءات موثقة على محطات التاريخ والذاكرة الحضارية.' : 'Documented insights across historical eras and cultural memory.',
      icon: '📜',
      genre: 'Historical',
    },
    {
      title: isRTL ? 'الشعر والدراسات النقدية' : 'Poetry & Critical Studies',
      desc: isRTL ? 'أرقى القصائد والدراسات اللغوية والأدبية المتخصصة.' : 'Exquisite verses and specialized critical literary analyses.',
      icon: '✒️',
      genre: 'Literary',
    },
  ];

  return (
    <section className="py-20 bg-[#F9EDE8]/40 border-t border-[#E8C9C9]/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 font-arabic">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-bold text-[#E8D5A3] uppercase tracking-widest block mb-2">
            {isRTL ? 'أبواب المعرفة' : 'Domains of Knowledge'}
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#8B0025]">
            {isRTL ? 'تصنيفات النشر في دار الرحاب' : 'Publishing Categories'}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {categories.map((cat, idx) => (
            <Link key={idx} href={`/store?genre=${cat.genre}`}>
              <motion.div
                className="bg-[#FFFAF4] p-8 rounded-3xl border border-[#E8C9C9] hover:border-[#E8D5A3] shadow-sm hover:shadow-lg transition-all cursor-pointer flex flex-col justify-between h-full group"
                whileHover={{ y: -5 }}
              >
                <div>
                  <div className="text-3xl mb-4 group-hover:scale-110 transition-transform">
                    {cat.icon}
                  </div>
                  <h3 className="font-bold text-lg text-[#8B0025] mb-2 group-hover:text-[#E8D5A3] transition-colors">
                    {cat.title}
                  </h3>
                  <p className="text-sm text-[#8B5A65] leading-relaxed">
                    {cat.desc}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-[#E8C9C9]/40 flex items-center justify-between text-xs font-bold text-[#8B0025]">
                  <span>{isRTL ? 'تصفح القسم' : 'Browse'}</span>
                  {isRTL ? <ArrowLeft size={14} className="text-[#E8D5A3]" /> : <ArrowRight size={14} className="text-[#E8D5A3]" />}
                </div>
              </motion.div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── 5. AUTHOR SPOTLIGHT ─────────────────────────────────────────────────────
function AuthorsSection() {
  const { isRTL, language } = useLanguage();
  const { data: authorsData } = useAuthors();
  const authors = (authorsData ?? []).slice(0, 6);

  return (
    <section className="py-24 bg-[#FDF8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 font-arabic">
        
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-14 gap-6">
          <div>
            <span className="text-xs font-bold text-[#E8D5A3] tracking-widest uppercase block mb-2">
              {isRTL ? 'نخبة الفكر والأدب' : 'Literary Minds'}
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#8B0025]">
              {isRTL ? 'مؤلفو دار الرحاب' : 'Featured Authors'}
            </h2>
          </div>

          <Link href="/authors">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-[#8B0025] hover:text-[#E8D5A3] transition-colors cursor-pointer">
              <span>{isRTL ? 'عرض جميع المؤلفين' : 'View All Authors'}</span>
              {isRTL ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
            </span>
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
          {authors.length > 0 ? (
            authors.map((author, idx) => {
              const name = language === 'ar' ? author.name_ar : author.name_en;
              return (
                <Link key={author.id} href={`/authors/${author.id}`}>
                  <motion.div
                    className="bg-[#FFFAF4] p-5 rounded-3xl border border-[#E8C9C9] hover:border-[#E8D5A3] text-center shadow-sm hover:shadow-md transition-all cursor-pointer group"
                    whileHover={{ y: -4 }}
                  >
                    {/* Author Avatar with Antique-Gold Ring */}
                    <div className="relative w-24 h-24 mx-auto mb-4 rounded-full overflow-hidden p-1 border-2 border-[#E8D5A3] bg-[#F9EDE8]">
                      {author.photo_url ? (
                        <img
                          src={author.photo_url}
                          alt={name}
                          className="w-full h-full object-cover rounded-full group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full rounded-full flex items-center justify-center font-bold text-xl text-[#8B0025] bg-[#E8C9C9]">
                          {name[0] || 'أ'}
                        </div>
                      )}
                    </div>

                    <h4 className="font-bold text-sm text-[#8B0025] group-hover:text-[#E8D5A3] transition-colors line-clamp-1 mb-1">
                      {name}
                    </h4>
                    <span className="text-[11px] text-[#8B5A65]">
                      {author.nationality || (isRTL ? 'كاتب وأديب' : 'Author')}
                    </span>
                  </motion.div>
                </Link>
              );
            })
          ) : (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-[#FFFAF4] p-5 rounded-3xl border border-[#E8C9C9] text-center animate-pulse">
                <div className="w-20 h-20 rounded-full bg-[#F9EDE8] mx-auto mb-3" />
                <div className="h-3 bg-[#F9EDE8] rounded w-3/4 mx-auto" />
              </div>
            ))
          )}
        </div>

      </div>
    </section>
  );
}

// ─── 6. CALL TO ACTION: PUBLISH WITH US ───────────────────────────────────────
function CTASection() {
  const { isRTL } = useLanguage();

  return (
    <section className="py-20 bg-[#FDF8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 font-arabic">
        <div 
          className="relative rounded-[2.5rem] overflow-hidden p-10 sm:p-16 text-center text-[#FFFAF4] shadow-2xl border border-[#E8D5A3]"
          style={{
            backgroundColor: '#8B0025',
            backgroundImage: 'radial-gradient(ellipse at 50% 0%, rgba(232, 213, 163, 0.25) 0%, transparent 70%)',
          }}
        >
          {/* Subtle Decorative Golden Embellishment */}
          <div className="text-2xl text-[#E8D5A3] mb-4">✦ ✦ ✦</div>

          <h2 className="text-3xl sm:text-5xl font-extrabold leading-tight max-w-2xl mx-auto mb-6">
            {isRTL ? 'انشر كتابك مع دار الرحاب' : 'Publish Your Work with Dar Al-Rehab'}
          </h2>

          <p className="text-base sm:text-lg text-[#E8C9C9] max-w-2xl mx-auto leading-relaxed mb-10">
            {isRTL
              ? 'نرافق فكرتك بعناية فائقة، من مرحلة التدقيق والتحرير والتصميم الفني الفاخر، حتى تصل إلى أرفف المكتبات وأيدي القراء في كافة أرجاء الوطن العربي.'
              : 'From editorial refinement and luxury typography to worldwide distribution, we champion your literary voice with enduring distinction.'}
          </p>

          <div className={`flex flex-wrap items-center justify-center gap-4 ${isRTL ? 'flex-row' : ''}`}>
            <Link href="/auth">
              <motion.span
                className="px-9 py-4 rounded-full font-bold text-sm bg-[#E8D5A3] text-[#6B0020] hover:bg-[#F0E6C8] shadow-lg transition-all cursor-pointer inline-flex items-center gap-2"
                whileHover={{ scale: 1.04, y: -2 }}
                whileTap={{ scale: 0.98 }}
              >
                <span>{isRTL ? 'تقديم مخطوطة للنشر' : 'Submit Manuscript'}</span>
                {isRTL ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
              </motion.span>
            </Link>

            <Link href="/about#contact">
              <motion.span
                className="px-8 py-4 rounded-full font-bold text-sm border border-[#E8C9C9] text-[#FFFAF4] hover:bg-[#6B0020] transition-all cursor-pointer"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                {isRTL ? 'تواصل مع لجنة التحكيم' : 'Contact Editorial Board'}
              </motion.span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── MAIN HOMEPAGE COMPONENT ──────────────────────────────────────────────────
export function Homepage() {
  const { isRTL } = useLanguage();

  return (
    <div className="min-h-screen bg-[#FDF8F0]">
      <SEO
        title={isRTL ? 'دار الرحاب للنشر والتوزيع — من رحاب الفكرة إلى خلود الحكاية' : 'Dar Al-Rehab Publishing House'}
        description={isRTL
          ? 'دار الرحاب للنشر والتوزيع — نمنح الكلمات بيتاً، والأفكار طريقاً إلى القارئ.'
          : 'Dar Al-Rehab Publishing House — Providing words a sanctuary, and ideas an enduring path to the reader.'}
        type="website"
      />
      <HeroSection />
      <BrandValuesSection />
      <LatestPublicationsSection />
      <PublishingCategoriesSection />
      <AuthorsSection />
      <CTASection />
    </div>
  );
}
