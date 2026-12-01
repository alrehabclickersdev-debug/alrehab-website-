import { motion } from 'framer-motion';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { TrendingUp, ShoppingBag, Users, BookOpen, Tablet, Clock, Award, Activity } from 'lucide-react';
import { format } from 'date-fns';
import { useQuery } from '@tanstack/react-query';
import { AdminLayout, AdminPageHeader, StatCard } from '@/components/admin/AdminLayout';
import { useAnalytics, useBooks } from '@/services/supabase.hooks';
import { ebookApi } from '@/services/ebook.api';

const GENRE_COLORS = ['#8B1D3D', '#C9A84C', '#B5896B', '#6B4C3B', '#D4A574', '#8B3A3A', '#4A7C59', '#2C5F8A'];

export function AdminAnalytics() {
  const { data: analytics } = useAnalytics();
  const { data: books } = useBooks({ status: undefined });
  const { data: ebookAnalytics } = useQuery({
    queryKey: ['admin', 'ebook-analytics'],
    queryFn: () => ebookApi.getAdminEbookAnalytics(),
    staleTime: 0,
    refetchOnMount: true,
  });

  const revenueData = (analytics?.salesByDay ?? []).slice(0, 30).reverse().map((d) => ({
    date: format(new Date((d as { sale_date: string }).sale_date), 'MM/dd'),
    revenue: Number((d as { revenue: number }).revenue),
    orders: Number((d as { order_count: number }).order_count),
  }));

  // Genre distribution from books
  const genreMap = (books ?? []).reduce((acc: Record<string, number>, b) => {
    acc[b.genre] = (acc[b.genre] || 0) + 1;
    return acc;
  }, {});
  const genreData = Object.entries(genreMap).map(([name, value]) => ({ name, value }));

  // Format distribution
  const formatMap = (books ?? []).reduce((acc: Record<string, number>, b) => {
    acc[b.format] = (acc[b.format] || 0) + 1;
    return acc;
  }, {});
  const formatData = Object.entries(formatMap).map(([name, value]) => ({ name, value }));

  return (
    <AdminLayout>
      <AdminPageHeader title="التحليلات والإحصائيات" subtitle="رؤى المبيعات ومؤشرات نمو المنصة والكتب الأكثر طلباً" />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mb-10" dir="rtl">
        <StatCard label="إجمالي الإيرادات" value={`${(analytics?.totalRevenue ?? 0).toLocaleString()} ج.م`} icon={TrendingUp} />
        <StatCard label="إجمالي الطلبات" value={analytics?.totalOrders ?? 0} icon={ShoppingBag} />
        <StatCard label="إجمالي المستخدمين" value={analytics?.totalUsers ?? 0} icon={Users} />
        <StatCard label="إجمالي الكتب" value={books?.length ?? 0} icon={BookOpen} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6" dir="rtl">
        {/* Revenue Over Time */}
        <div className="bg-card/70 backdrop-blur-xl border-card-border/50 shadow-2xl rounded-3xl p-8 border border-border shadow-sm lg:col-span-2 text-right">
          <h2 className="text-xl font-black text-primary font-arabic mb-2">الإيرادات والطلبات — آخر 30 يوماً</h2>
          <p className="text-primary/40 text-sm font-bold mb-8 font-arabic">مؤشر أداء المبيعات والطلبات اليومية</p>
          {revenueData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={revenueData}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(345 65% 33%)" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="hsl(345 65% 33%)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ordGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C9A84C" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#C9A84C" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'hsl(345 65% 33% / 0.4)', fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip contentStyle={{ background: 'white', border: '1px solid #E8E0DC', borderRadius: '16px', boxShadow: '0 8px 32px rgba(139,29,61,0.1)', fontFamily: 'Cairo, sans-serif' }} />
                <Area type="monotone" dataKey="revenue" name="الإيرادات (ج.م)" stroke="hsl(345 65% 33%)" strokeWidth={2.5} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="orders" name="الطلبات" stroke="#C9A84C" strokeWidth={2.5} fill="url(#ordGrad)" />
                <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, fontFamily: 'Cairo, sans-serif' }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-primary/20 font-bold font-arabic">لا تتوفر بيانات مبيعات بعد</div>
          )}
        </div>

        {/* Top Books Bar Chart */}
        <div className="bg-card/70 backdrop-blur-xl border-card-border/50 shadow-2xl rounded-3xl p-8 border border-border shadow-sm text-right">
          <h2 className="text-xl font-black text-primary font-arabic mb-2">الكتب الأكثر مبيعاً</h2>
          <p className="text-primary/40 text-sm font-bold mb-8 font-arabic">مرتبة حسب عدد النسخ المباعة</p>
          {(analytics?.topBooks ?? []).length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={(analytics?.topBooks ?? []).slice(0, 6).map((b) => ({ name: ((b as any).title_ar || (b as any).title_en)?.slice(0, 15) + '…', sold: Number((b as { total_sold: number }).total_sold) }))}>
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'hsl(345 65% 33% / 0.5)', fontWeight: 700, fontFamily: 'Cairo, sans-serif' }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip contentStyle={{ background: 'white', border: '1px solid #E8E0DC', borderRadius: '16px', boxShadow: '0 8px 32px rgba(139,29,61,0.1)', fontFamily: 'Cairo, sans-serif' }} />
                <Bar dataKey="sold" name="النسخ المباعة" fill="hsl(345 65% 33%)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-primary/20 font-bold font-arabic">لا توجد مبيعات مسجلة بعد</div>
          )}
        </div>

        {/* Genre Pie Chart */}
        <div className="bg-card/70 backdrop-blur-xl border-card-border/50 shadow-2xl rounded-3xl p-8 border border-border shadow-sm text-right">
          <h2 className="text-xl font-black text-primary font-arabic mb-2">توزيع الكتالوج حسب التصنيف</h2>
          <p className="text-primary/40 text-sm font-bold mb-8 font-arabic">توزيع الكتب بين الأقسام الأدبية</p>
          {genreData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={genreData} dataKey="value" nameKey="name" cx="50%" cy="45%" outerRadius={100} innerRadius={55} paddingAngle={3}>
                  {genreData.map((_, index) => (
                    <Cell key={index} fill={GENRE_COLORS[index % GENRE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: 'white', border: '1px solid #E8E0DC', borderRadius: '16px', fontFamily: 'Cairo, sans-serif' }} />
                <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700, fontFamily: 'Cairo, sans-serif' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-primary/20 font-bold font-arabic">لا توجد كتب مسجلة بعد</div>
          )}
        </div>
      </div>

      {/* Top Books Table */}
      <div className="bg-card/70 backdrop-blur-xl border-card-border/50 shadow-2xl rounded-3xl border border-border shadow-sm overflow-hidden" dir="rtl">
        <div className="px-8 py-6 border-b border-border text-right">
          <h2 className="text-xl font-black text-primary font-arabic">الكتب الأعلى تحقيقاً للإيرادات</h2>
        </div>
        <table className="w-full text-right">
          <thead>
            <tr className="border-b border-border bg-primary/5">
              {['الترتيب', 'الكتاب', 'النسخ المباعة', 'الإيرادات (ج.م)'].map((h, idx) => (
                <th key={h} className={`px-6 py-4 text-xs font-black uppercase tracking-wider text-primary/40 font-arabic ${idx === 3 ? 'text-left' : 'text-right'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(analytics?.topBooks ?? []).map((book, i) => (
              <motion.tr
                key={(book as { id: string }).id}
                className="border-b border-border hover:bg-primary/2 transition-colors"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.04 }}
              >
                <td className="px-6 py-4">
                  <span className="text-2xl font-black text-accent/30 font-mono">0{i + 1}</span>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    {(book as { cover_url?: string }).cover_url && (
                      <img src={(book as { cover_url: string }).cover_url} alt="" className="w-8 h-12 object-cover rounded-lg shadow-sm" />
                    )}
                    <div>
                      <p className="font-bold text-primary text-sm font-arabic" dir="rtl">{(book as { title_ar: string }).title_ar || (book as { title_en: string }).title_en}</p>
                      <p className="text-primary/40 text-xs font-medium">{(book as { title_en: string }).title_en}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className="font-black text-primary font-mono">{(book as { total_sold: number }).total_sold}</span>
                </td>
                <td className="px-6 py-4 text-left">
                  <span className="font-black text-accent font-mono">{Number((book as { total_revenue: number }).total_revenue).toFixed(2)}</span>
                  <span className="text-accent/60 text-xs mr-1 font-arabic"> ج.م</span>
                </td>
              </motion.tr>
            ))}
            {(analytics?.topBooks ?? []).length === 0 && (
              <tr><td colSpan={4} className="text-center py-12 text-primary/30 font-bold font-arabic">لا تتوفر بيانات مبيعات حالياً</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Ebook Sales & Reading Engagement Analytics */}
      <div className="mt-10 space-y-6" dir="rtl">
        <div>
          <h2 className="text-2xl font-black text-white font-arabic">تحليلات الكتب الإلكترونية وتفاعل القراء</h2>
          <p className="text-slate-400 text-xs font-arabic mt-1">إحصائيات مبيعات الكتب الرقمية، جلسات القراءة، ونسب الإتمام</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <StatCard
            label="مبيعات الكتب الإلكترونية"
            value={ebookAnalytics?.summary?.totalEbookPurchases ?? 0}
            icon={Tablet}
            color="violet"
          />
          <StatCard
            label="إيرادات الكتب الإلكترونية"
            value={`${(ebookAnalytics?.summary?.totalEbookRevenue ?? 0).toLocaleString()} ج.م`}
            icon={TrendingUp}
            color="emerald"
          />
          <StatCard
            label="إجمالي جلسات القراءة"
            value={ebookAnalytics?.summary?.totalReadingSessions ?? 0}
            icon={Activity}
            color="sky"
          />
          <StatCard
            label="نسبة إتمام القراءة / المتوسط"
            value={`${ebookAnalytics?.summary?.completionRate ?? 0}% / ${ebookAnalytics?.summary?.averageProgress ?? 0}%`}
            icon={Award}
            color="amber"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Most Purchased Ebooks */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-right">
            <h3 className="text-lg font-black text-white font-arabic mb-1">الكتب الإلكترونية الأكثر شراءً</h3>
            <p className="text-xs text-slate-400 mb-5 font-arabic">
              إجمالي الملاك النشطين: {ebookAnalytics?.summary?.totalActiveOwners ?? 0} • دقائق القراءة: {ebookAnalytics?.summary?.totalReadingMinutes ?? 0} دقيقة
            </p>
            {(ebookAnalytics?.mostPurchased ?? []).length === 0 ? (
              <p className="text-slate-500 text-xs py-10 text-center font-arabic">لا توجد مبيعات كتب إلكترونية مسجلة بعد</p>
            ) : (
              <div className="space-y-3">
                {(ebookAnalytics?.mostPurchased ?? []).map((item: any, idx: number) => (
                  <div key={item.bookId} className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-sm font-mono font-black text-amber-400">#{idx + 1}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-white truncate font-arabic">{item.title_ar || item.title_en}</p>
                        <p className="text-xs text-slate-400">{item.purchases} عملية شراء • {item.activeOwners} قارئ مفعل</p>
                      </div>
                    </div>
                    <span className="font-black text-emerald-400 text-sm">{Number(item.revenue || 0).toFixed(0)} ج.م</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Most Actively Read Ebooks */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-right">
            <h3 className="text-lg font-black text-white font-arabic mb-1">الكتب الإلكترونية الأكثر قراءة</h3>
            <p className="text-xs text-slate-400 mb-5 font-arabic">حسب عدد الجلسات، مدة القراءة، ومتوسط التقدم</p>
            {(ebookAnalytics?.mostActivelyRead ?? []).length === 0 ? (
              <p className="text-slate-500 text-xs py-10 text-center font-arabic">لا توجد جلسات قراءة مسجلة بعد</p>
            ) : (
              <div className="space-y-3">
                {(ebookAnalytics?.mostActivelyRead ?? []).map((item: any, idx: number) => (
                  <div key={item.bookId} className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-sm font-mono font-black text-sky-400">#{idx + 1}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-white truncate font-arabic">{item.title_ar || item.title_en}</p>
                        <p className="text-xs text-slate-400">
                          {item.totalSessions} جلسة • {Math.round((item.totalDurationSeconds || 0) / 60)} د • إتمام {item.completionRate}%
                        </p>
                      </div>
                    </div>
                    <div className="text-left">
                      <span className="font-black text-amber-400 text-sm flex items-center gap-1">
                        <Clock size={12} /> {item.avgProgress}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
