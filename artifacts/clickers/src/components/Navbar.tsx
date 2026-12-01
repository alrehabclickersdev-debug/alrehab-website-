import { useState, useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import { ShoppingCart, Menu, X, LogOut, LayoutDashboard, Compass, ChevronDown, User, BookOpen } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useAuth } from '@/contexts/useAuth';
import { useCart } from '@/contexts/CartContext';

// ── NAV LINK CONFIG ──────────────────────────────────────────────
const NAV_LINKS_AR = [
  { href: '/', label: 'الرئيسية' },
  { href: '/store', label: 'إصداراتنا' },
  { href: '/about', label: 'عن دار الرحاب' },
  { href: '/authors', label: 'المؤلفون' },
  { href: '/blog', label: 'الأخبار والمقالات' },
  { href: '/about#contact', label: 'تواصل معنا' },
];

const NAV_LINKS_EN = [
  { href: '/', label: 'Home' },
  { href: '/store', label: 'Publications' },
  { href: '/about', label: 'About Us' },
  { href: '/authors', label: 'Authors' },
  { href: '/blog', label: 'News & Articles' },
  { href: '/about#contact', label: 'Contact' },
];

export function Navbar() {
  const { isRTL, toggleLanguage } = useLanguage();
  const { profile, isAdmin, signOut } = useAuth();
  const { totalItems, toggleCart } = useCart();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [location] = useLocation();

  const navLinks = isRTL ? NAV_LINKS_AR : NAV_LINKS_EN;

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 15);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const close = () => setShowUserMenu(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  return (
    <>
      <motion.nav
        className="fixed top-0 left-0 right-0 z-50 transition-all duration-300"
        style={{
          backgroundColor: isScrolled ? 'rgba(245, 240, 227, 0.94)' : 'rgba(245, 240, 227, 0.88)',
          backdropFilter: 'blur(16px)',
          borderBottom: isScrolled ? '1px solid rgba(214, 198, 168, 0.8)' : '1px solid rgba(214, 198, 168, 0.35)',
          boxShadow: isScrolled ? '0 4px 20px -2px rgba(139, 0, 37, 0.05)' : 'none',
        }}
        initial={{ y: -70, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20 gap-4">

            {/* ── Brand Logo ── */}
            <Link href="/">
              <motion.div
                className={`flex items-center gap-3 cursor-pointer flex-shrink-0 ${isRTL ? 'flex-row' : ''}`}
                whileHover={{ scale: 1.02 }}
                data-testid="nav-logo"
              >
                {/* Emblem */}
                <img
                  src="/logo.png"
                  alt="دار الرحاب للنشر والتوزيع"
                  className="w-11 h-11 rounded-2xl object-cover shadow-sm flex-shrink-0 border border-[#E8D5A3]/60 p-0.5 bg-[#8B0025]"
                />

                {/* Typography */}
                <div className={`flex flex-col leading-none ${isRTL ? 'text-right' : 'text-left'}`}>
                  <span className="font-arabic font-extrabold text-xl md:text-2xl text-[#8B0025] tracking-tight">
                    دار الرحاب
                  </span>
                  <span className="font-arabic text-[11px] font-bold text-[#E8D5A3] tracking-widest mt-1">
                    {isRTL ? 'للنشر والتوزيع' : 'Publishing & Distribution'}
                  </span>
                </div>
              </motion.div>
            </Link>

            {/* ── Centered Desktop Navigation Links ── */}
            <div className="hidden lg:flex items-center gap-1 xl:gap-2 justify-center">
              {navLinks.map((link) => {
                const isActive = location === link.href || (link.href !== '/' && location.startsWith(link.href));
                return (
                  <Link key={link.label} href={link.href}>
                    <motion.span
                      className={`relative px-4 py-2 text-sm font-semibold cursor-pointer transition-colors duration-200 font-arabic whitespace-nowrap ${
                        isActive ? 'text-[#8B0025] font-bold' : 'text-[#8B5A65] hover:text-[#8B0025]'
                      }`}
                      data-testid={`nav-link-${link.label}`}
                    >
                      {link.label}
                      {/* Active delicate antique-gold underline */}
                      {isActive && (
                        <motion.div
                          layoutId="nav-active-indicator"
                          className="absolute -bottom-1 left-3 right-3 h-[2px] rounded-full"
                          style={{ backgroundColor: '#E8D5A3' }}
                        />
                      )}
                    </motion.span>
                  </Link>
                );
              })}
            </div>

            {/* ── Left Controls (Actions) ── */}
            <div className={`flex items-center gap-3 flex-shrink-0 ${isRTL ? 'mr-0' : 'ml-0'}`}>

              {/* Browse CTA Button */}
              <Link href="/store">
                <motion.span
                  className="hidden md:inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer font-arabic shadow-sm"
                  style={{
                    backgroundColor: '#8B0025',
                    color: '#FFFAF4',
                  }}
                  whileHover={{ backgroundColor: '#6B0020', y: -1, scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Compass size={14} className="text-[#E8D5A3]" />
                  <span>{isRTL ? 'تصفح الكتب' : 'Explore Books'}</span>
                </motion.span>
              </Link>

              {/* Shopping Cart Button */}
              <motion.button
                className="relative w-10 h-10 flex items-center justify-center rounded-full transition-all border border-[#E8C9C9] hover:border-[#E8D5A3] bg-[#FFFAF4] text-[#3D0010]"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={toggleCart}
                data-testid="cart-button"
                aria-label="Shopping Cart"
              >
                <ShoppingCart size={18} />
                {totalItems > 0 && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute -top-1 -right-1 w-5 h-5 text-[10px] font-black rounded-full flex items-center justify-center text-[#6B0020] shadow-sm"
                    style={{ backgroundColor: '#E8D5A3' }}
                  >
                    {totalItems > 9 ? '9+' : totalItems}
                  </motion.span>
                )}
              </motion.button>

              {/* Language Switcher */}
              <button
                onClick={toggleLanguage}
                className="hidden sm:flex text-xs font-bold px-3 py-1.5 rounded-full border border-[#E8C9C9] text-[#8B5A65] hover:text-[#8B0025] hover:border-[#E8D5A3] bg-[#FFFAF4] transition-all"
              >
                {isRTL ? 'EN' : 'عربي'}
              </button>

              {/* User Authentication Menu (Top Bar) */}
              {profile ? (
                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowUserMenu(!showUserMenu);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#E8C9C9] bg-[#FFFAF4] text-[#3D0010] text-xs font-bold hover:border-[#E8D5A3] transition-all"
                  >
                    <User size={14} className="text-[#E8D5A3]" />
                    <span className="max-w-[70px] sm:max-w-[100px] truncate">{profile.full_name || 'حسابي'}</span>
                    <ChevronDown size={12} className="text-[#8B5A65]" />
                  </button>

                  <AnimatePresence>
                    {showUserMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                        className="absolute left-0 mt-2 w-48 rounded-2xl bg-[#FFFAF4] border border-[#E8C9C9] shadow-xl p-2 z-50 text-right font-arabic"
                      >
                        {isAdmin && (
                          <Link href="/admin">
                            <span className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#8B0025] hover:bg-[#F9EDE8] rounded-xl cursor-pointer">
                              <span>لوحة التحكم</span>
                              <LayoutDashboard size={14} className="text-[#E8D5A3]" />
                            </span>
                          </Link>
                        )}
                        <Link href="/my-library">
                          <span className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#8B0025] hover:bg-[#F9EDE8] rounded-xl cursor-pointer">
                            <span>{isRTL ? 'مكتبتي الرقمية' : 'My Ebooks'}</span>
                            <BookOpen size={14} className="text-[#8B0025]" />
                          </span>
                        </Link>
                        <Link href="/my-orders">
                          <span className="block px-3 py-2 text-xs text-[#3D0010] hover:bg-[#F9EDE8] rounded-xl cursor-pointer">
                            {isRTL ? 'طلباتي' : 'My Orders'}
                          </span>
                        </Link>
                        <hr className="my-1 border-[#E8C9C9]/50" />
                        <button
                          onClick={() => signOut()}
                          className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 rounded-xl"
                        >
                          <span>تسجيل الخروج</span>
                          <LogOut size={14} />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <Link href="/auth">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#E8D5A3]/60 bg-[#FFFAF4] hover:bg-[#F9EDE8] text-xs font-bold text-[#8B0025] cursor-pointer font-arabic transition-all shadow-xs">
                    <User size={13} className="text-[#E8D5A3]" />
                    <span>{isRTL ? 'دخول' : 'Sign In'}</span>
                  </span>
                </Link>
              )}

              {/* Mobile Menu Toggle */}
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="lg:hidden p-2 rounded-xl text-[#8B0025] hover:bg-[#F9EDE8] transition-colors"
                aria-label="Toggle Menu"
              >
                {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>

            </div>

          </div>
        </div>

        {/* ── Mobile Menu Dropdown ── */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="lg:hidden bg-[#FFFAF4] border-b border-[#E8C9C9] px-6 py-5 shadow-xl font-arabic max-h-[85vh] overflow-y-auto"
            >
              <div className="flex flex-col gap-3">

                {/* ── Mobile User / Auth Card at top of Drawer ── */}
                {profile ? (
                  <div className="p-4 rounded-2xl bg-[#F9EDE8]/60 border border-[#E8C9C9] mb-1 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#8B0025] text-[#E8D5A3] font-bold flex items-center justify-center text-sm shadow-sm border border-[#E8D5A3]/40 flex-shrink-0">
                        {(profile.full_name || profile.email || 'U')[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0 text-right">
                        <p className="font-bold text-sm text-[#8B0025] truncate">
                          {profile.full_name || (isRTL ? 'مرحباً بك' : 'Welcome')}
                        </p>
                        <p className="text-xs text-[#8B5A65] truncate">{profile.email}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {isAdmin && (
                        <Link href="/admin">
                          <span
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold bg-[#8B0025] text-[#FFFAF4] cursor-pointer"
                          >
                            <LayoutDashboard size={14} className="text-[#E8D5A3]" />
                            <span>{isRTL ? 'لوحة التحكم' : 'Admin'}</span>
                          </span>
                        </Link>
                      )}
                      <Link href="/my-library" className={isAdmin ? '' : 'col-span-2'}>
                        <span
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold bg-[#8B0025]/10 text-[#8B0025] border border-[#8B0025]/25 hover:bg-[#F9EDE8] cursor-pointer"
                        >
                          <BookOpen size={14} className="text-[#8B0025]" />
                          <span>{isRTL ? 'مكتبتي الرقمية' : 'My Ebooks'}</span>
                        </span>
                      </Link>
                      <Link href="/my-orders" className="col-span-2">
                        <span
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold bg-[#FFFAF4] text-[#8B0025] border border-[#E8C9C9] hover:bg-[#F9EDE8] cursor-pointer"
                        >
                          <User size={14} className="text-[#E8D5A3]" />
                          <span>{isRTL ? 'طلباتي' : 'My Orders'}</span>
                        </span>
                      </Link>
                    </div>

                    <button
                      onClick={() => {
                        signOut();
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
                    >
                      <LogOut size={14} />
                      <span>{isRTL ? 'تسجيل الخروج' : 'Sign Out'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-[#F9EDE8]/60 border border-[#E8C9C9] mb-1 flex flex-col gap-2.5">
                    <p className="text-xs text-[#8B5A65] text-center font-medium">
                      {isRTL ? 'سجّل الدخول للوصول إلى طلباتك وإصداراتك' : 'Sign in to access your orders and library'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Link href="/auth">
                        <span
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full text-xs font-bold bg-[#8B0025] text-[#FFFAF4] shadow-sm hover:bg-[#6B0020] cursor-pointer"
                        >
                          <User size={13} className="text-[#E8D5A3]" />
                          <span>{isRTL ? 'تسجيل الدخول' : 'Sign In'}</span>
                        </span>
                      </Link>
                      <Link href="/auth">
                        <span
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="flex items-center justify-center py-2.5 px-3 rounded-full text-xs font-bold bg-[#FFFAF4] text-[#8B0025] border border-[#E8D5A3]/70 hover:bg-[#F9EDE8] cursor-pointer"
                        >
                          <span>{isRTL ? 'إنشاء حساب' : 'Register'}</span>
                        </span>
                      </Link>
                    </div>
                  </div>
                )}

                {/* ── Navigation Links ── */}
                {navLinks.map((link) => (
                  <Link key={link.label} href={link.href}>
                    <span
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={`block py-2.5 text-base font-semibold border-b border-[#E8C9C9]/40 ${
                        location === link.href ? 'text-[#8B0025] font-bold' : 'text-[#8B5A65]'
                      }`}
                    >
                      {link.label}
                    </span>
                  </Link>
                ))}

                <div className="pt-3 flex flex-col gap-2.5">
                  <Link href="/store">
                    <span
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full flex items-center justify-center gap-2 py-3 rounded-full text-sm font-bold bg-[#8B0025] text-[#FFFAF4]"
                    >
                      <Compass size={16} className="text-[#E8D5A3]" />
                      <span>{isRTL ? 'تصفح جميع الكتب' : 'Explore Books'}</span>
                    </span>
                  </Link>
                  <button
                    onClick={() => {
                      toggleLanguage();
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full py-2.5 rounded-full border border-[#E8C9C9] text-sm font-bold text-[#8B5A65]"
                  >
                    {isRTL ? 'English Version' : 'النسخة العربية'}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.nav>
    </>
  );
}
