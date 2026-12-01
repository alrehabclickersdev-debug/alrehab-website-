import { motion, AnimatePresence } from 'framer-motion';
import { X, Trash2, ShoppingBag, ArrowLeft, ArrowRight, Minus, Plus, BookOpen, Tablet, Layers } from 'lucide-react';
import { Link } from 'wouter';
import { useCart, getCartKey, type CartItemFormat } from '@/contexts/CartContext';
import { useLanguage } from '@/i18n/LanguageContext';

function FormatBadge({ format, isRTL }: { format: CartItemFormat; isRTL: boolean }) {
  if (format === 'ebook') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8B0025]/10 text-[#8B0025] border border-[#8B0025]/20">
        <Tablet size={10} />
        <span>{isRTL ? 'نسخة إلكترونية' : 'Ebook Edition'}</span>
      </span>
    );
  }
  if (format === 'both') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8D5A3]/30 text-[#6B0020] border border-[#E8D5A3]">
        <Layers size={10} />
        <span>{isRTL ? 'ورقي + إلكتروني' : 'Physical + Ebook'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F9EDE8] text-[#8B5A65] border border-[#E8C9C9]">
      <BookOpen size={10} />
      <span>{isRTL ? 'نسخة ورقية' : 'Physical Book'}</span>
    </span>
  );
}

export function CartDrawer() {
  const { items, isOpen, closeCart, removeItem, updateQuantity, totalPrice, totalItems } = useCart();
  const { isRTL, t } = useLanguage();

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-[#6B0020]/40 backdrop-blur-sm z-50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCart}
          />

          {/* Drawer */}
          <motion.div
            className={`fixed top-0 ${isRTL ? 'left-0' : 'right-0'} h-full w-full max-w-md bg-[#FFFAF4] border-${isRTL ? 'r' : 'l'} border-[#E8C9C9] shadow-2xl z-50 flex flex-col font-arabic text-[#3D0010]`}
            initial={{ x: isRTL ? '-100%' : '100%' }}
            animate={{ x: 0 }}
            exit={{ x: isRTL ? '-100%' : '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-[#E8C9C9] bg-[#F9EDE8]/40">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#8B0025] text-[#E8D5A3] flex items-center justify-center">
                  <ShoppingBag size={18} />
                </div>
                <h2 className="font-extrabold text-[#8B0025] text-lg">
                  {isRTL ? 'سلة المقتنيات' : 'Your Book Cart'}
                </h2>
                {totalItems > 0 && (
                  <span className="w-5 h-5 bg-[#E8D5A3] text-[#6B0020] rounded-full flex items-center justify-center text-xs font-bold">
                    {totalItems}
                  </span>
                )}
              </div>
              <button
                onClick={closeCart}
                className="w-9 h-9 rounded-full border border-[#E8C9C9] flex items-center justify-center text-[#8B5A65] hover:text-[#8B0025] hover:border-[#E8D5A3] transition-colors"
                aria-label="Close cart"
              >
                <X size={18} />
              </button>
            </div>

            {/* Items List */}
            <div className="flex-1 overflow-y-auto p-6 bg-[#FDF8F0]/40">
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center p-6">
                  <div className="w-16 h-16 bg-[#F9EDE8] rounded-full flex items-center justify-center mb-4 text-[#E8D5A3]">
                    <ShoppingBag size={28} />
                  </div>
                  <p className="text-[#8B0025] font-bold text-base mb-1">
                    {isRTL ? 'سلتك فارغة حالياً' : 'Your cart is empty'}
                  </p>
                  <p className="text-[#8B5A65] text-xs max-w-xs mb-6">
                    {isRTL ? 'اختر من إصدارات دار الرحاب المميزة لتضيفها إلى سلتك.' : 'Discover our curated editions to add to your library.'}
                  </p>
                  <Link href="/store">
                    <button
                      onClick={closeCart}
                      className="px-6 py-3 bg-[#8B0025] text-[#FFFAF4] font-bold rounded-full hover:bg-[#6B0020] text-xs transition-all shadow-sm"
                    >
                      {isRTL ? 'تصفح الإصدارات' : 'Explore Books'}
                    </button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item, i) => (
                    <motion.div
                      key={getCartKey(item.bookId, item.format)}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                      exit={{ opacity: 0, x: -30 }}
                      className="bg-[#FFFAF4] rounded-2xl p-4 border border-[#E8C9C9] shadow-sm"
                    >
                      <div className="flex gap-4">
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-16 h-20 object-cover rounded-xl flex-shrink-0 shadow-sm bg-[#F9EDE8]"
                        />
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-[#8B0025] text-sm line-clamp-2 mb-1">
                            {item.title}
                          </h4>
                          <div className="mb-2">
                            <FormatBadge format={item.format} isRTL={isRTL} />
                          </div>
                          <p className="text-xs font-black text-[#8B0025] mb-3">
                            {item.price} <span className="text-[#8B5A65]">{t.common.currency}</span>
                          </p>

                          <div className="flex items-center justify-between">
                            {item.format === 'ebook' ? (
                              <span className="text-[11px] font-bold text-[#8B5A65] bg-[#F9EDE8] px-3 py-1 rounded-full">
                                {isRTL ? 'ترخيص قراءة رقمي (نسخة واحدة)' : 'Digital license (1×)'}
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5 bg-[#F9EDE8] rounded-full p-1 border border-[#E8C9C9]/60">
                                <button
                                  onClick={() => updateQuantity(item.bookId, item.quantity - 1, item.format)}
                                  className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[#FFFAF4] text-[#8B0025] transition-all"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus size={12} />
                                </button>
                                <span className="text-[#8B0025] font-bold text-xs w-5 text-center select-none">
                                  {item.quantity}
                                </span>
                                <button
                                  onClick={() => updateQuantity(item.bookId, item.quantity + 1, item.format)}
                                  className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[#FFFAF4] text-[#8B0025] transition-all"
                                  aria-label="Increase quantity"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            )}

                            <button
                              onClick={() => removeItem(item.bookId, item.format)}
                              className="text-red-500 hover:text-red-700 p-1.5 rounded-lg transition-colors"
                              aria-label="Remove item"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="p-6 border-t border-[#E8C9C9] bg-[#FFFAF4]">
                <div className="flex items-center justify-between mb-5">
                  <span className="text-[#8B5A65] font-bold text-xs">
                    {isRTL ? 'إجمالي المشتريات' : 'Order Total'}
                  </span>
                  <span className="text-[#8B0025] font-extrabold text-2xl">
                    {totalPrice.toFixed(2)}{' '}
                    <span className="text-sm font-bold text-[#8B5A65]">{t.common.currency}</span>
                  </span>
                </div>
                <Link href="/checkout">
                  <motion.button
                    onClick={closeCart}
                    className="w-full py-4 bg-[#8B0025] text-[#FFFAF4] font-bold rounded-full shadow-lg hover:bg-[#6B0020] transition-all flex items-center justify-center gap-2 text-sm"
                    whileTap={{ scale: 0.98 }}
                  >
                    <span>{isRTL ? 'متابعة الشراء وإتمام الطلب' : 'Proceed to Checkout'}</span>
                    {isRTL ? <ArrowLeft size={16} className="text-[#E8D5A3]" /> : <ArrowRight size={16} className="text-[#E8D5A3]" />}
                  </motion.button>
                </Link>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
