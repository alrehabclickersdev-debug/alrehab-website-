import { supabase } from '@/lib/supabase';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      ...authHeaders,
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const err: any = new Error(json?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = json?.details;
    throw err;
  }

  return json as T;
}

export type PurchaseFormat = 'physical' | 'ebook' | 'both';
export type ReaderTheme = 'light' | 'dark' | 'sepia';
export type ReaderFontFamily = 'alexandria' | 'amiri' | 'cairo' | 'ibm-arabic' | 'serif' | 'inter';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';
export type ReaderMargin = 'compact' | 'comfortable' | 'generous';

export interface ReaderPreferencesData {
  theme: ReaderTheme;
  font_family: ReaderFontFamily;
  font_size: number;
  line_height: number;
  reading_width: ReaderWidth;
  margin_size: ReaderMargin;
}

export interface EbookSectionItem {
  id?: string;
  section_number: number;
  sort_order: number;
  title_ar: string;
  title_en: string;
  content_html: string;
  direction: 'rtl' | 'ltr' | 'auto';
  status: 'draft' | 'published' | 'unpublished';
}

export interface EbookChapterMeta {
  id: string;
  chapter_number: number;
  sort_order: number;
  title_ar: string;
  title_en: string;
  description_ar: string | null;
  description_en: string | null;
  cover_url: string | null;
  direction: 'rtl' | 'ltr' | 'auto';
  word_count: number;
  status: 'draft' | 'published' | 'unpublished';
  sections?: Omit<EbookSectionItem, 'content_html'>[];
}

export interface EbookChapterContent extends EbookChapterMeta {
  book_id: string;
  content_html: string;
  sections: EbookSectionItem[];
}

export interface WatermarkData {
  customerRef: string;
  emailMasked: string;
  displayName: string;
  bookTitleAr: string;
  bookTitleEn: string;
  issuedAt: string;
}

export interface LibraryBookItem {
  ownershipId: string;
  bookId: string;
  orderId: string | null;
  grantType: 'purchase' | 'admin_grant' | 'bundle';
  purchasedAt: string;
  book: {
    id: string;
    title_ar: string;
    title_en: string;
    cover_url: string | null;
    language: string;
    genre: string;
    genre_ar: string;
    ebook_available: boolean;
    ebook_status: string;
    authors?: { id: string; name_ar: string; name_en: string } | null;
  };
  edition: {
    book_id: string;
    total_words: number;
    estimated_read_minutes: number;
    status: string;
    is_enabled: boolean;
  } | null;
  progress: {
    chapter_id: string | null;
    chapter_number: number;
    page_index: number;
    total_pages_in_chapter: number;
    progress_percent: number;
    bookmarked_chapters: string[] | null;
    total_sessions: number;
    total_duration_seconds: number;
    last_read_at: string;
    completed_at: string | null;
  } | null;
}

export const ebookApi = {
  // Customer library & reader
  getMyLibrary: () => apiRequest<{ items: LibraryBookItem[] }>('/ebooks/library'),

  getManifest: (bookId: string, preview = false) =>
    apiRequest<{
      book: any;
      edition: any;
      isPreview: boolean;
      chapters: EbookChapterMeta[];
      progress: any;
      preferences: ReaderPreferencesData | null;
      watermark: WatermarkData;
    }>(`/ebooks/${bookId}/manifest${preview ? '?preview=1' : ''}`),

  getChapter: (bookId: string, chapterId: string, preview = false) =>
    apiRequest<{
      chapter: EbookChapterContent;
      watermark: WatermarkData;
    }>(`/ebooks/${bookId}/chapters/${chapterId}${preview ? '?preview=1' : ''}`),

  saveProgress: (
    bookId: string,
    payload: {
      chapterId?: string | null;
      chapterNumber: number;
      pageIndex: number;
      totalPagesInChapter: number;
      scrollRatio?: number;
      progressPercent: number;
      bookmarkedChapters?: string[];
      sessionId?: string | null;
      durationDeltaSeconds?: number;
      startNewSession?: boolean;
    }
  ) =>
    apiRequest<{ saved: boolean; progress: any; sessionId: string | null }>(
      `/ebooks/${bookId}/progress`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getPreferences: () => apiRequest<{ preferences: ReaderPreferencesData }>('/ebooks/preferences'),

  savePreferences: (prefs: ReaderPreferencesData) =>
    apiRequest<{ preferences: ReaderPreferencesData }>('/ebooks/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    }),

  // Orders & payment confirmation
  createOrder: (payload: {
    items: { bookId: string; format: PurchaseFormat; quantity: number }[];
    paymentMethod: 'instapay' | 'vodafone_cash' | 'paymob' | 'bank_transfer';
    shippingAddress?: string;
    transactionId?: string;
    phone?: string;
    notes?: string;
  }) =>
    apiRequest<{ order: any; items: any[] }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrderStatus: (orderId: string, status: string, providerRef?: string) =>
    apiRequest<{ ok: boolean; status: string; paymentStatus: string; digitalItemsCount: number }>(
      `/orders/${orderId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, providerRef }),
      }
    ),

  // Admin ebook management
  getAdminEbook: (bookId: string) =>
    apiRequest<{ book: any; edition: any; chapters: any[] }>(`/admin/ebooks/${bookId}`),

  updateAdminEbookSettings: (
    bookId: string,
    payload: {
      physical_available?: boolean;
      price?: number;
      ebook_available: boolean;
      ebook_price: number;
      bundle_price?: number | null;
      ebook_status: 'draft' | 'published' | 'unpublished';
      language?: 'ar' | 'en' | 'both';
      default_direction?: 'rtl' | 'ltr' | 'auto';
    }
  ) =>
    apiRequest<{ book: any; edition: any }>(`/admin/ebooks/${bookId}/settings`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createChapter: (bookId: string, payload: any) =>
    apiRequest<{ chapter: any }>(`/admin/ebooks/${bookId}/chapters`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChapter: (bookId: string, chapterId: string, payload: any) =>
    apiRequest<{ chapter: any }>(`/admin/ebooks/${bookId}/chapters/${chapterId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  duplicateChapter: (bookId: string, chapterId: string) =>
    apiRequest<{ chapter: any }>(`/admin/ebooks/${bookId}/chapters/${chapterId}/duplicate`, {
      method: 'POST',
    }),

  deleteChapter: (bookId: string, chapterId: string) =>
    apiRequest<{ ok: boolean }>(`/admin/ebooks/${bookId}/chapters/${chapterId}`, {
      method: 'DELETE',
    }),

  reorderChapters: (bookId: string, chapterIds: string[]) =>
    apiRequest<{ ok: boolean }>(`/admin/ebooks/${bookId}/chapters/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ chapterIds }),
    }),

  bulkImportChapters: (
    bookId: string,
    payload: {
      replaceExisting: boolean;
      status: 'draft' | 'published' | 'unpublished';
      chapters: { title_ar: string; title_en: string; content_html: string; direction: 'rtl' | 'ltr' | 'auto' }[];
    }
  ) =>
    apiRequest<{ chapters: any[]; count: number }>(`/admin/ebooks/${bookId}/chapters/bulk-import`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBookAccessList: (bookId: string) =>
    apiRequest<{ records: any[] }>(`/admin/ebooks/${bookId}/access`),

  grantBookAccess: (bookId: string, payload: { email?: string; userId?: string }) =>
    apiRequest<{ ownership: any }>(`/admin/ebooks/${bookId}/access`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeBookAccess: (bookId: string, payload: { userId: string; reason?: string }) =>
    apiRequest<{ ok: boolean }>(`/admin/ebooks/${bookId}/access/revoke`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAdminEbookAnalytics: () =>
    apiRequest<{
      summary: {
        totalEbookPurchases: number;
        totalEbookRevenue: number;
        totalActiveOwners: number;
        totalReadingSessions: number;
        totalReadingMinutes: number;
        averageProgress: number;
        completionRate: number;
        publishedEbooksCount: number;
      };
      mostPurchased: any[];
      mostActivelyRead: any[];
    }>('/admin/ebooks/analytics'),
};
