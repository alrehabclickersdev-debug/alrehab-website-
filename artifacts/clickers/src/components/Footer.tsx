import { Link } from 'wouter';
import { motion } from 'framer-motion';
import { FaInstagram, FaFacebookF } from 'react-icons/fa';
import { Phone, ArrowRight, ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

export function Footer() {
  const { isRTL } = useLanguage();

  return (
    <footer
      className="relative text-[#FFFAF4] overflow-hidden"
      style={{
        backgroundColor: '#6B0020',
        borderTop: '2px solid #E8D5A3',
      }}
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      {/* Decorative Botanical & Gold Glow in Background */}
      <div
        className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none opacity-10 blur-3xl"
        style={{ background: '#E8D5A3' }}
      />
      <div
        className="absolute bottom-0 left-0 w-96 h-96 rounded-full pointer-events-none opacity-10 blur-3xl"
        style={{ background: '#8B0025' }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-12 font-arabic">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 mb-14">

          {/* ── Brand Col (5 cols) ── */}
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div>
              {/* Logo */}
              <Link href="/">
                <div className="flex items-center gap-3.5 mb-5 cursor-pointer w-fit group">
                  <img
                    src="/logo.png"
                    alt="دار الرحاب للنشر والتوزيع"
                    className="w-12 h-12 rounded-2xl object-cover shadow-lg group-hover:scale-105 transition-transform duration-300 border border-[#E8D5A3]/70 p-0.5 bg-[#8B0025]"
                  />
                  <div className="flex flex-col">
                    <span className="font-arabic font-extrabold text-2xl text-[#FFFAF4] leading-none">
                      دار الرحاب
                    </span>
                    <span className="font-arabic text-xs font-bold text-[#E8D5A3] tracking-widest mt-1">
                      {isRTL ? 'للنشر والتوزيع' : 'Publishing & Distribution'}
                    </span>
                  </div>
                </div>
              </Link>

              <p className="text-sm leading-relaxed text-[#E8C9C9] max-w-md mb-6">
                {isRTL
                  ? 'من رحاب الفكرة... إلى خلود الحكاية. نمنح الكلمات بيتاً والأفكار طريقاً إلى القارئ، مع التزام تام بالتميز التحريري والجمالي في صناعة الكتاب العربي.'
                  : 'From the space of an idea to the eternity of a story. Providing words a sanctuary and ideas an enduring path to the reader.'}
              </p>

              {/* Contact Phone */}
              <div className="space-y-3 text-sm text-[#E8C9C9]">
                <a
                  href="tel:01062260194"
                  className="inline-flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#8B0025] border border-[#E8D5A3]/40 text-[#FFFAF4] hover:border-[#E8D5A3] hover:text-[#E8D5A3] transition-all shadow-xs"
                >
                  <Phone size={16} className="text-[#E8D5A3] flex-shrink-0" />
                  <span className="font-bold tracking-wider" dir="ltr">01062260194</span>
                </a>
              </div>
            </div>

            {/* Official Social Links (Facebook & Instagram Only) */}
            <div className="flex items-center gap-3 mt-6">
              <span className="text-xs text-[#E8C9C9] font-bold">
                {isRTL ? 'تابعنا على:' : 'Follow us:'}
              </span>
              <motion.a
                href="https://www.facebook.com/share/1KdVJ4noLx/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-300 border border-[#E8D5A3]/40 bg-[#8B0025] text-[#E8D5A3] hover:text-[#FFFAF4] hover:border-[#E8D5A3] hover:bg-[#1877F2]/20"
                whileHover={{ y: -3, scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                aria-label="Facebook"
              >
                <FaFacebookF size={16} />
              </motion.a>

              <motion.a
                href="https://www.instagram.com/dare_lrehab?vrfl=c3lwZnA3YmFwOW1u"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-300 border border-[#E8D5A3]/40 bg-[#8B0025] text-[#E8D5A3] hover:text-[#FFFAF4] hover:border-[#E8D5A3] hover:bg-[#E4405F]/20"
                whileHover={{ y: -3, scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                aria-label="Instagram"
              >
                <FaInstagram size={17} />
              </motion.a>
            </div>
          </div>

          {/* ── Quick Links (3 cols) ── */}
          <div className="lg:col-span-3">
            <h4 className="text-sm font-bold text-[#E8D5A3] uppercase tracking-wider mb-6 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E8D5A3]" />
              <span>{isRTL ? 'أقسام الدار' : 'Navigation'}</span>
            </h4>
            <ul className="space-y-3.5 text-sm text-[#E8C9C9]">
              {[
                { href: '/', label: isRTL ? 'الرئيسية' : 'Home' },
                { href: '/store', label: isRTL ? 'أحدث الإصدارات' : 'Latest Releases' },
                { href: '/about', label: isRTL ? 'عن دار الرحاب' : 'About Dar Al-Rehab' },
                { href: '/authors', label: isRTL ? 'مؤلفو الدار' : 'Authors' },
                { href: '/blog', label: isRTL ? 'الأخبار والفعاليات' : 'News & Events' },
                { href: '/auth', label: isRTL ? 'انشر كتابك معنا' : 'Publish With Us' },
              ].map((link) => (
                <li key={link.label}>
                  <Link href={link.href}>
                    <span className="hover:text-[#FFFAF4] hover:translate-x-1 transition-all inline-block cursor-pointer">
                      {link.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* ── Newsletter & Support (4 cols) ── */}
          <div className="lg:col-span-4">
            <h4 className="text-sm font-bold text-[#E8D5A3] uppercase tracking-wider mb-6 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E8D5A3]" />
              <span>{isRTL ? 'النشرة الأدبية' : 'Literary Gazette'}</span>
            </h4>
            <p className="text-sm text-[#E8C9C9] leading-relaxed mb-5">
              {isRTL
                ? 'انضم إلى رواد دار الرحاب وكن أول من يطلع على إصداراتنا الحصرية وفعاليات توقيع الكتب.'
                : 'Subscribe to receive the latest releases, author dialogues, and literary event updates.'}
            </p>
            
            <form onSubmit={(e) => e.preventDefault()} className="flex flex-col sm:flex-row gap-2 mb-6">
              <input
                type="email"
                placeholder={isRTL ? 'بريدك الإلكتروني...' : 'Your email address...'}
                className="px-4 py-3 rounded-full bg-[#8B0025] border border-[#E8C9C9]/40 text-[#FFFAF4] placeholder-[#E8C9C9]/60 text-xs focus:outline-none focus:border-[#E8D5A3] flex-1"
              />
              <button
                type="submit"
                className="px-6 py-3 rounded-full bg-[#E8D5A3] text-[#6B0020] font-bold text-xs hover:bg-[#F0E6C8] transition-colors flex items-center justify-center gap-1.5 flex-shrink-0"
              >
                <span>{isRTL ? 'اشتراك' : 'Join'}</span>
                {isRTL ? <ArrowLeft size={14} /> : <ArrowRight size={14} />}
              </button>
            </form>

            <div className="p-4 rounded-2xl bg-[#8B0025]/60 border border-[#E8C9C9]/20 text-xs text-[#E8C9C9] leading-relaxed">
              <span className="text-[#E8D5A3] font-bold block mb-1">
                {isRTL ? '✦ معايير النشر الرفيعة' : '✦ Refined Standards'}
              </span>
              {isRTL
                ? 'تخضع جميع المخطوطات للجنة تحكيم متخصصة لضمان جودة المحتوى وقيمته الفكرية والأدبية.'
                : 'All manuscripts undergo specialized editorial review to ensure intellectual and artistic excellence.'}
            </div>
          </div>

        </div>

        {/* ── Bottom Bar: Copyright & Created by Clickers Creations ── */}
        <div className="pt-8 border-t border-[#E8C9C9]/20 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#E8C9C9]">
          <p className="text-center md:text-right">
            {isRTL
              ? '© 2026 دار الرحاب للنشر والتوزيع. جميع الحقوق محفوظة.'
              : '© 2026 Dar Al-Rehab Publishing House. All rights reserved.'}
          </p>

          {/* Clickers Creations Attribution */}
          <div className="flex items-center gap-2 bg-[#8B0025] px-4 py-2 rounded-full border border-[#E8D5A3]/30 shadow-xs">
            <span className="text-[#E8C9C9] text-[11px]">
              {isRTL ? 'تصميم وتطوير:' : 'Designed & Developed by:'}
            </span>
            <div className="inline-flex items-center gap-2 font-bold text-[#FFFAF4]">
              <img
                src="/clickers-logo.jpg"
                alt="Clickers Creations"
                className="w-5 h-5 rounded-md object-cover border border-[#E8D5A3]/40"
              />
              <span className="text-xs text-[#FFFAF4] tracking-wide">Clickers Creations</span>
            </div>
          </div>

          <div className="flex gap-6">
            <Link href="/about">
              <span className="hover:text-[#FFFAF4] cursor-pointer">
                {isRTL ? 'سياسة النشر والخصوصية' : 'Publishing & Privacy Policy'}
              </span>
            </Link>
            <Link href="/about#contact">
              <span className="hover:text-[#FFFAF4] cursor-pointer">
                {isRTL ? 'شروط الخدمة' : 'Terms of Service'}
              </span>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
