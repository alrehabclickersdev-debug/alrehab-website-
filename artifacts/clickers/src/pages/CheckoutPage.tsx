import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, useLocation } from 'wouter';
import { ShoppingBag, CheckCircle, CreditCard, ArrowRight, AlertCircle, Copy, Check, Tablet, BookOpen, Layers } from 'lucide-react';
import { useCart, getCartKey } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/useAuth';
import { useCreateOrder } from '@/services/supabase.hooks';
import { useLanguage } from '@/i18n/LanguageContext';
import { useToast } from '@/hooks/use-toast';

type Step = 'cart' | 'details' | 'confirmation';

export function CheckoutPage() {
  const { items, totalPrice, totalItems, hasPhysicalItems, hasEbookItems, clear } = useCart();
  const { profile } = useAuth();
  const { isRTL, t } = useLanguage();
  const { toast } = useToast();
  const createOrder = useCreateOrder();
  const [, navigate] = useLocation();

  const [step, setStep] = useState<Step>('cart');
  const [paymentMethod, setPaymentMethod] = useState<'instapay' | 'vodafone_cash'>('instapay');
  const [transactionId, setTransactionId] = useState('');
  const [copied, setCopied] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [confirmedHadEbook, setConfirmedHadEbook] = useState(false);
  const [formData, setFormData] = useState({ name: profile?.full_name || '', phone: profile?.phone || '', address: '', notes: '' });

  const formatLabel = (fmt: string) => {
    if (fmt === 'ebook') return isRTL ? 'كتاب إلكتروني (قراءة داخل الموقع)' : 'Digital Ebook Edition';
    if (fmt === 'both') return isRTL ? 'النسخة الورقية + الإلكترونية' : 'Physical + Ebook Bundle';
    return isRTL ? 'نسخة ورقية فاخرة' : 'Hardcover / Physical';
  };

  const handlePlaceOrder = async () => {
    if (!profile) { navigate('/auth'); return; }
    setOrderError(null);
    try {
      const hadEbook = hasEbookItems;
      const order = await createOrder.mutateAsync({
        userId: profile.id,
        items: items.map((i) => ({ bookId: i.bookId, format: i.format, quantity: i.quantity })),
        paymentMethod,
        shippingAddress: hasPhysicalItems ? formData.address : '',
        phone: formData.phone.trim(),
        notes: formData.notes,
        transactionId: transactionId.trim() || undefined,
      });
      setOrderId(order.id as string);
      setConfirmedHadEbook(hadEbook);
      clear();
      setStep('confirmation');
      toast({
        title: isRTL ? 'تم إرسال طلبك بنجاح!' : 'Order placed successfully!',
        description: hadEbook
          ? isRTL
            ? 'سيتم تفعيل الكتاب الإلكتروني في مكتبتك الرقمية فور مراجعة التحويل.'
            : 'Your ebook access will unlock in My Library once payment is verified.'
          : undefined,
      });
    } catch (err: any) {
      const msg = err?.message || (isRTL ? 'تعذر إرسال الطلب، يرجى المحاولة مرة أخرى' : 'Failed to place order');
      setOrderError(msg);
      toast({ title: msg, variant: 'destructive' });
    }
  };

  const steps = [
    { key: 'cart', label: isRTL ? 'مراجعة السلة' : 'Review Cart', num: 1 },
    { key: 'details', label: isRTL ? 'تفاصيل الطلب' : 'Order Details', num: 2 },
    { key: 'confirmation', label: isRTL ? 'التأكيد' : 'Confirmation', num: 3 },
  ] as const;

  return (
    <div className="min-h-screen pt-32 pb-32" style={{ background: '#FDF8F0' }}>
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        {/* Progress Steps */}
        {step !== 'confirmation' && (
          <div className={`flex items-center justify-center gap-4 mb-16 ${isRTL ? 'flex-row-reverse' : ''}`}>
            {steps.filter((s) => s.key !== 'confirmation').map((s, i, arr) => {
              const isCurrent = step === s.key;
              const isPassed = steps.findIndex((x) => x.key === step) > i;
              return (
                <div key={s.key} className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all"
                      style={{
                        background: isCurrent ? '#8B0025' : isPassed ? '#E8D5A3' : '#F9EDE8',
                        color: isCurrent ? '#FFFAF4' : isPassed ? '#6B0020' : '#8B5A65',
                        border: `1px solid ${isCurrent ? '#8B0025' : isPassed ? '#E8D5A3' : '#E8C9C9'}`,
                      }}
                    >
                      {isPassed ? '✓' : s.num}
                    </div>
                    <span
                      className="font-bold text-sm font-arabic"
                      style={{ color: isCurrent ? '#8B0025' : '#8B5A65' }}
                    >
                      {s.label}
                    </span>
                  </div>
                  {i < arr.length - 1 && <div className="h-px w-12" style={{ background: '#E8C9C9' }} />}
                </div>
              );
            })}
          </div>
        )}

        <AnimatePresence mode="wait">
          {/* Step 1: Cart Review */}
          {step === 'cart' && (
            <motion.div key="cart" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
              <div className="text-center mb-10">
                <span className="font-bold uppercase tracking-[0.3em] text-xs font-arabic" style={{ color: '#8B5A65' }}>
                  {isRTL ? 'خطوة الشراء' : 'Checkout'}
                </span>
                <h1 className="text-4xl font-black mt-2 font-arabic" style={{ color: '#8B0025' }}>
                  {isRTL ? 'مراجعة طلبك' : 'Review Your Order'}
                </h1>
              </div>

              {items.length === 0 ? (
                <div className="text-center py-20 px-6 rounded-3xl" style={{ background: '#FFFAF4', border: '1px solid #E8C9C9' }}>
                  <ShoppingBag size={56} className="mx-auto mb-4" style={{ color: '#E8D5A3' }} />
                  <p className="font-bold text-xl mb-6 font-arabic" style={{ color: '#8B0025' }}>
                    {isRTL ? 'سلة المشتريات فارغة' : 'Your cart is empty'}
                  </p>
                  <Link href="/store">
                    <button
                      className="px-8 py-3.5 rounded-full font-bold transition-all shadow-md font-arabic"
                      style={{ background: '#8B0025', color: '#FFFAF4' }}
                    >
                      {isRTL ? 'تصفح إصداراتنا' : 'Browse Books'}
                    </button>
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-2 space-y-4">
                    {items.map((item) => (
                      <div
                        key={getCartKey(item.bookId, item.format)}
                        className={`flex gap-5 p-5 rounded-2xl transition-all ${isRTL ? 'flex-row-reverse' : ''}`}
                        style={{
                          background: '#FFFAF4',
                          border: '1px solid #E8C9C9',
                          boxShadow: '0 4px 20px rgba(139,0,37,0.04)',
                        }}
                      >
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-20 h-28 object-cover rounded-xl shadow-sm flex-shrink-0"
                          style={{ border: '1px solid #E8C9C9' }}
                        />
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <h3 className={`font-bold text-lg mb-1 font-arabic ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B0025' }}>
                              {item.title}
                            </h3>
                            <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold font-arabic ${
                              item.format === 'ebook' ? 'bg-[#8B0025]/10 text-[#8B0025]' : item.format === 'both' ? 'bg-[#E8D5A3]/30 text-[#6B0020]' : 'bg-[#F9EDE8] text-[#8B5A65]'
                            }`}>
                              {item.format === 'ebook' ? <Tablet size={12} /> : item.format === 'both' ? <Layers size={12} /> : <BookOpen size={12} />}
                              <span>{formatLabel(item.format)}</span>
                            </div>
                          </div>
                          <div className={`flex items-center justify-between mt-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <span className="font-black text-lg" style={{ color: '#8B0025' }}>
                              {(item.price * item.quantity).toFixed(2)} <span className="text-xs font-normal" style={{ color: '#8B5A65' }}>{t.common.currency}</span>
                            </span>
                            <span className="text-sm font-bold px-3 py-1 rounded-full" style={{ background: '#F9EDE8', color: '#3D0010' }}>
                              × {item.quantity}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Order Summary */}
                  <div
                    className="p-7 rounded-3xl h-fit sticky top-32"
                    style={{
                      background: '#FFFAF4',
                      border: '1px solid #E8C9C9',
                      boxShadow: '0 10px 30px rgba(139,0,37,0.06)',
                    }}
                  >
                    <h3 className={`text-lg font-black mb-6 font-arabic ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B0025' }}>
                      {isRTL ? 'ملخص الطلب' : 'Order Summary'}
                    </h3>
                    <div className="space-y-4 mb-6">
                      <div className={`flex justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <span className="font-bold text-sm font-arabic" style={{ color: '#8B5A65' }}>
                          {isRTL ? `${totalItems} عنصر` : `${totalItems} item(s)`}
                        </span>
                        <span className="font-bold text-sm" style={{ color: '#8B0025' }}>
                          {totalPrice.toFixed(2)} {t.common.currency}
                        </span>
                      </div>
                      <div className={`flex justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <span className="font-bold text-sm font-arabic" style={{ color: '#8B5A65' }}>
                          {isRTL ? 'التسليم والشحن' : 'Delivery'}
                        </span>
                        <span className="font-bold text-sm font-arabic" style={{ color: '#8B0025' }}>
                          {hasPhysicalItems
                            ? (isRTL ? 'شحن مميز مجاني' : 'Free Express')
                            : (isRTL ? 'تفعيل رقمي فوري' : 'Instant Digital')}
                        </span>
                      </div>
                      <div className="h-px" style={{ background: '#E8C9C9' }} />
                      <div className={`flex justify-between items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <span className="font-black font-arabic text-base" style={{ color: '#8B0025' }}>
                          {isRTL ? 'الإجمالي' : 'Total'}
                        </span>
                        <span className="font-black text-2xl" style={{ color: '#8B0025' }}>
                          {totalPrice.toFixed(2)} <span className="text-sm font-normal" style={{ color: '#8B5A65' }}>{t.common.currency}</span>
                        </span>
                      </div>
                    </div>
                    <motion.button
                      onClick={() => setStep('details')}
                      className={`w-full py-4 font-bold rounded-full transition-all flex items-center justify-center gap-3 font-arabic ${isRTL ? 'flex-row-reverse' : ''}`}
                      style={{
                        background: '#8B0025',
                        color: '#FFFAF4',
                        boxShadow: '0 8px 20px rgba(139,0,37,0.25)',
                      }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span>{isRTL ? 'متابعة إلى إتمام الطلب' : 'Continue to Checkout'}</span>
                      <ArrowRight size={18} className={isRTL ? 'rotate-180' : ''} />
                    </motion.button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* Step 2: Details & Payment */}
          {step === 'details' && (
            <motion.div key="details" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="text-center mb-10">
                <span className="font-bold uppercase tracking-[0.3em] text-xs font-arabic" style={{ color: '#8B5A65' }}>
                  {hasPhysicalItems ? (isRTL ? 'بيانات الشحن والدفع' : 'Shipping & Payment') : (isRTL ? 'تفعيل النسخة الإلكترونية والدفع' : 'Digital Fulfillment & Payment')}
                </span>
                <h1 className="text-4xl font-black mt-2 font-arabic" style={{ color: '#8B0025' }}>
                  {isRTL ? 'إتمام تفاصيل الطلب' : 'Order Details'}
                </h1>
              </div>

              {!profile && (
                <div
                  className={`flex items-start gap-3 p-5 rounded-2xl mb-8 ${isRTL ? 'flex-row-reverse text-right' : ''}`}
                  style={{ background: '#F9EDE8', border: '1px solid #8B0025' }}
                >
                  <AlertCircle className="flex-shrink-0 mt-0.5" size={20} style={{ color: '#8B0025' }} />
                  <div>
                    <p className="font-bold font-arabic text-sm" style={{ color: '#8B0025' }}>
                      {isRTL ? 'يُرجى تسجيل الدخول أو إنشاء حساب لربط طلبك ومكتبتك الرقمية بحسابك' : 'Please sign in to link this order and ebooks to your account'}
                    </p>
                    <Link href="/auth">
                      <span className="font-black text-sm underline cursor-pointer font-arabic" style={{ color: '#8B0025' }}>
                        {isRTL ? 'تسجيل الدخول الآن' : 'Sign in now'}
                      </span>
                    </Link>
                  </div>
                </div>
              )}

              {orderError && (
                <div className="flex items-center gap-3 p-4 rounded-2xl mb-6 bg-red-50 border border-red-200 text-red-700 font-arabic text-sm font-bold">
                  <AlertCircle size={18} />
                  <span>{orderError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-6">
                  {/* Shipping / Account Form */}
                  <div
                    className="p-8 rounded-3xl"
                    style={{
                      background: '#FFFAF4',
                      border: '1px solid #E8C9C9',
                      boxShadow: '0 4px 20px rgba(139,0,37,0.04)',
                    }}
                  >
                    <h3 className={`text-lg font-bold font-arabic mb-6 pb-3 border-b ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B0025', borderColor: '#F9EDE8' }}>
                      {hasPhysicalItems
                        ? (isRTL ? 'بيانات المستلم وعنوان التوصيل' : 'Recipient & Shipping Details')
                        : (isRTL ? 'بيانات الحساب للتفعيل الرقمي' : 'Account Details for Digital Access')}
                    </h3>

                    {hasEbookItems && (
                      <div className="mb-5 p-4 rounded-2xl bg-[#8B0025]/[0.05] border border-[#8B0025]/20 flex items-center gap-3">
                        <Tablet size={20} className="text-[#8B0025] flex-shrink-0" />
                        <p className="text-xs font-bold text-[#8B0025] font-arabic leading-relaxed">
                          {hasPhysicalItems
                            ? (isRTL
                                ? 'طلب مختلط: سيتم شحن النسخ الورقية إلى عنوانك، بينما تفتح الكتب الإلكترونية في "مكتبتي الرقمية" فور تأكيد التحويل.'
                                : 'Mixed order: Physical copies will be shipped to your address, while ebooks unlock in My Library once payment is verified.')
                            : (isRTL
                                ? 'طلب رقمي بالكامل: لا يتطلب شحن أو عنوان توصيل. ستظهر كتبك الإلكترونية في "مكتبتي الرقمية" فور التحقق من التحويل.'
                                : 'Digital-only order: No shipping address needed. Your ebooks will unlock in My Library upon payment verification.')}
                        </p>
                      </div>
                    )}

                    <div className="space-y-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                          <label className={`block text-xs font-bold font-arabic mb-2 ${isRTL ? 'text-right' : ''}`} style={{ color: '#3D0010' }}>
                            {isRTL ? 'الاسم بالكامل' : 'Full Name'} <span style={{ color: '#8B0025' }}>*</span>
                          </label>
                          <input
                            required
                            value={formData.name}
                            onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                            dir={isRTL ? 'rtl' : 'ltr'}
                            placeholder={isRTL ? 'مثال: أحمد عبد الله' : 'e.g. John Doe'}
                            className="w-full px-4 py-3.5 rounded-xl font-bold font-arabic text-sm transition-all focus:outline-none"
                            style={{ background: '#FDF8F0', border: '1px solid #E8C9C9', color: '#3D0010' }}
                          />
                        </div>
                        <div>
                          <label className={`block text-xs font-bold font-arabic mb-2 ${isRTL ? 'text-right' : ''}`} style={{ color: '#3D0010' }}>
                            {isRTL ? 'رقم الهاتف للتواصل' : 'Phone Number'} <span style={{ color: '#8B0025' }}>*</span>
                          </label>
                          <input
                            required
                            type="tel"
                            value={formData.phone}
                            onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value }))}
                            dir="ltr"
                            className="w-full px-4 py-3.5 rounded-xl font-bold text-sm transition-all focus:outline-none text-left"
                            style={{ background: '#FDF8F0', border: '1px solid #E8C9C9', color: '#3D0010' }}
                            placeholder="+20 ..."
                          />
                        </div>
                      </div>

                      {hasPhysicalItems && (
                        <div>
                          <label className={`block text-xs font-bold font-arabic mb-2 ${isRTL ? 'text-right' : ''}`} style={{ color: '#3D0010' }}>
                            {isRTL ? 'عنوان التوصيل التفصيلي' : 'Shipping Address'} <span style={{ color: '#8B0025' }}>*</span>
                          </label>
                          <textarea
                            required
                            value={formData.address}
                            onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))}
                            rows={3}
                            dir={isRTL ? 'rtl' : 'ltr'}
                            className="w-full px-4 py-3.5 rounded-xl font-bold font-arabic text-sm transition-all focus:outline-none resize-none"
                            style={{ background: '#FDF8F0', border: '1px solid #E8C9C9', color: '#3D0010' }}
                            placeholder={isRTL ? 'المدينة، الحي، اسم الشارع، رقم البناية...' : 'City, district, street, building...'}
                          />
                        </div>
                      )}

                      <div>
                        <label className={`block text-xs font-bold font-arabic mb-2 ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B5A65' }}>
                          {isRTL ? 'ملاحظات إضافية (اختياري)' : 'Additional Notes (Optional)'}
                        </label>
                        <textarea
                          value={formData.notes}
                          onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
                          rows={2}
                          dir={isRTL ? 'rtl' : 'ltr'}
                          className="w-full px-4 py-3 rounded-xl font-arabic text-sm transition-all focus:outline-none resize-none"
                          style={{ background: '#FDF8F0', border: '1px solid #E8C9C9', color: '#3D0010' }}
                          placeholder={isRTL ? 'أي ملاحظات إضافية...' : 'Any special instructions...'}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Payment Method Section */}
                  <div
                    className="p-8 rounded-3xl"
                    style={{
                      background: '#FFFAF4',
                      border: '1px solid #E8C9C9',
                      boxShadow: '0 4px 20px rgba(139,0,37,0.04)',
                    }}
                  >
                    <h3 className={`text-lg font-bold font-arabic mb-6 pb-3 border-b ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B0025', borderColor: '#F9EDE8' }}>
                      {isRTL ? 'طريقة الدفع المعتمدة' : 'Select Payment Method'}
                    </h3>

                    <div className="space-y-4">
                      {/* Method 1: InstaPay */}
                      <div
                        onClick={() => { setPaymentMethod('instapay'); setCopied(false); }}
                        className={`p-5 rounded-2xl flex items-center justify-between cursor-pointer border-2 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}
                        style={{
                          borderColor: paymentMethod === 'instapay' ? '#8B0025' : '#E8C9C9',
                          background: paymentMethod === 'instapay' ? 'rgba(139,0,37,0.05)' : '#FFFAF4',
                        }}
                      >
                        <div className={`flex items-center gap-3.5 ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className="w-5 h-5 rounded-full border-2 flex items-center justify-center" style={{ borderColor: paymentMethod === 'instapay' ? '#8B0025' : '#E8C9C9' }}>
                            {paymentMethod === 'instapay' && <div className="w-2.5 h-2.5 rounded-full" style={{ background: '#8B0025' }} />}
                          </div>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-base font-arabic" style={{ color: '#8B0025' }}>
                                {isRTL ? 'إنستاباي (InstaPay)' : 'InstaPay'}
                              </p>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F9EDE8] text-[#8B0025]">
                                {isRTL ? 'تحويل فوري' : 'Instant'}
                              </span>
                            </div>
                            <p className="text-xs font-arabic text-[#8B5A65] mt-0.5">
                              {isRTL ? 'تحويل فوري ومجاني عبر تطبيق إنستاباي' : 'Direct instant transfer via InstaPay app'}
                            </p>
                          </div>
                        </div>
                        <CreditCard size={22} style={{ color: paymentMethod === 'instapay' ? '#8B0025' : '#E8D5A3' }} />
                      </div>

                      {/* Method 2: Vodafone Cash */}
                      <div
                        onClick={() => { setPaymentMethod('vodafone_cash'); setCopied(false); }}
                        className={`p-5 rounded-2xl flex items-center justify-between cursor-pointer border-2 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}
                        style={{
                          borderColor: paymentMethod === 'vodafone_cash' ? '#8B0025' : '#E8C9C9',
                          background: paymentMethod === 'vodafone_cash' ? 'rgba(139,0,37,0.05)' : '#FFFAF4',
                        }}
                      >
                        <div className={`flex items-center gap-3.5 ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className="w-5 h-5 rounded-full border-2 flex items-center justify-center" style={{ borderColor: paymentMethod === 'vodafone_cash' ? '#8B0025' : '#E8C9C9' }}>
                            {paymentMethod === 'vodafone_cash' && <div className="w-2.5 h-2.5 rounded-full" style={{ background: '#8B0025' }} />}
                          </div>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-base font-arabic" style={{ color: '#8B0025' }}>
                                {isRTL ? 'فودافون كاش (Vodafone Cash)' : 'Vodafone Cash'}
                              </p>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F9EDE8] text-[#8B0025]">
                                {isRTL ? 'محفظة إلكترونية' : 'Wallet'}
                              </span>
                            </div>
                            <p className="text-xs font-arabic text-[#8B5A65] mt-0.5">
                              {isRTL ? 'تحويل فوري ومباشر إلى محفظة فودافون كاش' : 'Direct transfer to Vodafone Cash wallet'}
                            </p>
                          </div>
                        </div>
                        <CreditCard size={22} style={{ color: paymentMethod === 'vodafone_cash' ? '#8B0025' : '#E8D5A3' }} />
                      </div>

                      {/* Active Method Payment Steps */}
                      {(() => {
                        const activeNumber = paymentMethod === 'instapay' ? '01154761493' : '01062260194';
                        const activeLabel = paymentMethod === 'instapay'
                          ? (isRTL ? 'حساب إنستاباي دار الرحاب للنشر والتوزيع' : 'Dar Al-Rehab InstaPay Account')
                          : (isRTL ? 'محفظة فودافون كاش دار الرحاب للنشر والتوزيع' : 'Dar Al-Rehab Vodafone Cash Wallet');

                        return (
                          <div className={`p-6 rounded-2xl ${isRTL ? 'text-right' : ''}`} style={{ background: '#FDF8F0', border: '1px solid #E8C9C9' }}>
                            <p className="text-xs font-bold font-arabic uppercase tracking-wider mb-3 flex items-center gap-2" style={{ color: '#8B0025' }}>
                              <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-black" style={{ background: '#E8D5A3', color: '#6B0020' }}>1</span>
                              {paymentMethod === 'instapay'
                                ? (isRTL ? 'حوّل المبلغ الإجمالي إلى حساب إنستاباي التالي:' : 'Transfer the total amount to this InstaPay number:')
                                : (isRTL ? 'حوّل المبلغ الإجمالي إلى رقم محفظة فودافون كاش:' : 'Transfer the total amount to this Vodafone Cash wallet:')}
                            </p>
                            <div className={`flex items-center justify-between p-4 rounded-xl ${isRTL ? 'flex-row-reverse' : ''}`} style={{ background: '#FFFAF4', border: '1px solid #E8C9C9' }}>
                              <div>
                                <p className="font-mono font-black text-2xl tracking-wider" style={{ color: '#8B0025' }}>{activeNumber}</p>
                                <p className="text-xs font-arabic font-bold text-[#8B5A65] mt-0.5">{activeLabel}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(activeNumber);
                                  setCopied(true);
                                  setTimeout(() => setCopied(false), 2000);
                                }}
                                className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold font-arabic transition-all"
                                style={{
                                  background: copied ? '#8B0025' : '#F9EDE8',
                                  color: copied ? '#FFFAF4' : '#8B0025',
                                  border: '1px solid #E8C9C9',
                                }}
                              >
                                {copied ? <Check size={14} /> : <Copy size={14} />}
                                <span>{copied ? (isRTL ? 'تم النسخ!' : 'Copied!') : (isRTL ? 'نسخ الرقم' : 'Copy')}</span>
                              </button>
                            </div>

                            <div className="mt-5">
                              <label className="block text-xs font-bold font-arabic mb-2 flex items-center gap-2" style={{ color: '#8B0025' }}>
                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-black" style={{ background: '#8B0025', color: '#FFFAF4' }}>2</span>
                                {paymentMethod === 'instapay'
                                  ? (isRTL ? 'أدخل الرقم المرجعي للتحويل (Reference No) من تطبيق إنستاباي' : 'Enter InstaPay Reference Number')
                                  : (isRTL ? 'أدخل رقم العملية / المرجع من رسالة فودافون كاش' : 'Enter Vodafone Cash Transaction ID')}{' '}
                                <span style={{ color: '#8B0025' }}>*</span>
                              </label>
                              <input
                                required
                                value={transactionId}
                                onChange={(e) => setTransactionId(e.target.value)}
                                dir="ltr"
                                className="w-full px-4 py-3.5 rounded-xl font-bold text-sm transition-all focus:outline-none text-left"
                                style={{ background: '#FFFAF4', border: '1px solid #E8C9C9', color: '#3D0010' }}
                                placeholder={paymentMethod === 'instapay' ? (isRTL ? 'مثال: 948271038' : 'e.g. 948271038') : (isRTL ? 'مثال: TXN123456789' : 'e.g. TXN123456789')}
                              />
                              <p className="text-xs mt-2 font-arabic" style={{ color: '#8B5A65' }}>
                                {paymentMethod === 'instapay'
                                  ? (isRTL ? 'ستجد الرقم المرجعي بعد إتمام التحويل في تطبيق إنستاباي.' : 'You will find the reference number on your InstaPay receipt.')
                                  : (isRTL ? 'ستجد رقم العملية في رسالة التأكيد النصية (SMS) المرسلة من فودافون كاش.' : 'You will find the transaction ID in the Vodafone Cash confirmation SMS.')}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* Right Side Order Summary */}
                <div
                  className="p-7 rounded-3xl h-fit sticky top-32"
                  style={{
                    background: '#FFFAF4',
                    border: '1px solid #E8C9C9',
                    boxShadow: '0 10px 30px rgba(139,0,37,0.06)',
                  }}
                >
                  <h3 className={`text-lg font-black mb-6 font-arabic ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B0025' }}>
                    {isRTL ? 'ملخص الحساب' : 'Payment Summary'}
                  </h3>
                  <div className="space-y-3 mb-6">
                    {items.map((item) => (
                      <div key={getCartKey(item.bookId, item.format)} className={`flex justify-between items-center text-sm ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <span className={`truncate flex-1 font-arabic ${isRTL ? 'text-right' : ''}`} style={{ color: '#8B5A65' }}>
                          {item.title} ({item.format === 'ebook' ? (isRTL ? 'رقمي' : 'Ebook') : item.format === 'both' ? (isRTL ? 'ورقي+رقمي' : 'Bundle') : (isRTL ? 'ورقي' : 'Physical')}) × {item.quantity}
                        </span>
                        <span className="font-bold ml-3" style={{ color: '#8B0025' }}>
                          {(item.price * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                    <div className="h-px pt-2" style={{ background: '#E8C9C9' }} />
                    <div className={`flex justify-between items-center pt-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <span className="font-black font-arabic text-base" style={{ color: '#8B0025' }}>
                        {isRTL ? 'المجموع المستحق' : 'Amount Due'}
                      </span>
                      <span className="font-black text-2xl" style={{ color: '#8B0025' }}>
                        {totalPrice.toFixed(2)} <span className="text-sm font-normal" style={{ color: '#8B5A65' }}>{t.common.currency}</span>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {(() => {
                      const isPaymentIncomplete = !transactionId.trim();
                      const missingAddress = hasPhysicalItems && !formData.address.trim();
                      const isDisabled = !profile || createOrder.isPending || missingAddress || !formData.phone.trim() || isPaymentIncomplete;

                      return (
                        <motion.button
                          onClick={handlePlaceOrder}
                          disabled={isDisabled}
                          className={`w-full py-4 font-bold rounded-full transition-all flex items-center justify-center gap-3 font-arabic ${isRTL ? 'flex-row-reverse' : ''}`}
                          style={{
                            background: isDisabled ? '#F9EDE8' : '#8B0025',
                            color: isDisabled ? '#8B5A65' : '#FFFAF4',
                            cursor: isDisabled ? 'not-allowed' : 'pointer',
                            boxShadow: isDisabled ? 'none' : '0 8px 20px rgba(139,0,37,0.25)',
                          }}
                          whileTap={isDisabled ? {} : { scale: 0.98 }}
                        >
                          {createOrder.isPending ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <span>{isRTL ? 'تأكيد وإرسال الطلب' : 'Place Order'}</span>
                              <ShoppingBag size={18} />
                            </>
                          )}
                        </motion.button>
                      );
                    })()}
                    <button
                      onClick={() => setStep('cart')}
                      className="w-full py-3 rounded-full font-bold font-arabic text-sm transition-all"
                      style={{ background: 'transparent', border: '1px solid #E8C9C9', color: '#3D0010' }}
                    >
                      {isRTL ? 'العودة لتعديل السلة' : 'Back to Cart'}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Step 3: Confirmation */}
          {step === 'confirmation' && (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-16 px-6 max-w-lg mx-auto rounded-3xl"
              style={{
                background: '#FFFAF4',
                border: '1px solid #E8C9C9',
                boxShadow: '0 20px 60px rgba(139,0,37,0.08)',
              }}
            >
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6"
                style={{ background: 'rgba(139,0,37,0.1)', color: '#8B0025' }}
              >
                <CheckCircle size={44} />
              </div>
              <h1 className="text-3xl font-black mb-3 font-arabic" style={{ color: '#8B0025' }}>
                {isRTL ? 'تم استلام طلبكم بنجاح' : 'Order Received Successfully!'}
              </h1>
              <p className="text-base mb-4 font-arabic leading-relaxed" style={{ color: '#8B5A65' }}>
                {confirmedHadEbook
                  ? isRTL
                    ? 'شكراً لثقتكم بدار الرحاب. فور مراجعة وتأكيد التحويل، سيتم تفعيل النسخة الإلكترونية في قسم "مكتبتي الرقمية" فوراً.'
                    : 'Thank you for choosing Dar Al-Rehab. As soon as your payment is verified, your ebooks will unlock in My Library.'
                  : isRTL
                    ? 'شكراً لثقتكم بدار الرحاب. سيقوم فريقنا بمراجعة تفاصيل التحويل والتواصل معكم لتسليم إصداراتكم.'
                    : 'Thank you for choosing Dar Al-Rehab. Our team will verify your transfer and arrange prompt delivery.'}
              </p>
              {orderId && (
                <div className="inline-block px-4 py-2 rounded-xl mb-8 font-mono text-xs font-bold" style={{ background: '#F9EDE8', color: '#8B0025' }}>
                  {isRTL ? `رقم الطلب: ${orderId.slice(0, 8).toUpperCase()}` : `Order #${orderId.slice(0, 8).toUpperCase()}`}
                </div>
              )}
              <div className={`flex flex-col sm:flex-row gap-3 justify-center ${isRTL ? 'sm:flex-row-reverse' : ''}`}>
                {confirmedHadEbook && (
                  <Link href="/my-library">
                    <button
                      className="w-full sm:w-auto px-6 py-3.5 rounded-full font-bold font-arabic transition-all"
                      style={{ background: '#8B0025', color: '#FFFAF4' }}
                    >
                      {isRTL ? 'مكتبتي الرقمية' : 'My Library'}
                    </button>
                  </Link>
                )}
                <Link href="/my-orders">
                  <button
                    className="w-full sm:w-auto px-6 py-3.5 rounded-full font-bold font-arabic transition-all"
                    style={{ background: confirmedHadEbook ? '#F9EDE8' : '#8B0025', color: confirmedHadEbook ? '#8B0025' : '#FFFAF4', border: '1px solid #E8C9C9' }}
                  >
                    {isRTL ? 'متابعة حالة الطلب' : 'Track My Orders'}
                  </button>
                </Link>
                <Link href="/store">
                  <button
                    className="w-full sm:w-auto px-6 py-3.5 rounded-full font-bold font-arabic transition-all"
                    style={{ background: '#F9EDE8', color: '#8B0025', border: '1px solid #E8C9C9' }}
                  >
                    {isRTL ? 'تصفح المزيد من الكتب' : 'Continue Browsing'}
                  </button>
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
