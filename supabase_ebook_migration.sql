-- ============================================================
-- DAR AL-REHAB — COMPLETE EBOOK MARKETPLACE & PROTECTED READER
-- Migration: Schema, Indexes, Constraints, Triggers & Hardened RLS
-- Run in Supabase SQL Editor (Dashboard -> SQL Editor)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ================================================================
-- 0. ADMIN HELPER FUNCTION (SECURITY DEFINER avoids RLS recursion)
-- ================================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
BEGIN
  RETURN COALESCE((
    SELECT (role = 'admin')
    FROM public.profiles
    WHERE id = auth.uid()
  ), false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ================================================================
-- 1. EXTEND BOOKS TABLE (Physical + Ebook Format Controls)
-- ================================================================
ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS physical_available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ebook_available boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ebook_price numeric(10, 2),
  ADD COLUMN IF NOT EXISTS bundle_price numeric(10, 2),
  ADD COLUMN IF NOT EXISTS ebook_status text NOT NULL DEFAULT 'draft';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'books_ebook_status_check'
  ) THEN
    ALTER TABLE public.books
      ADD CONSTRAINT books_ebook_status_check
      CHECK (ebook_status IN ('draft', 'published', 'unpublished'));
  END IF;
END $$;

-- Backfill physical/ebook availability flags from existing format column
UPDATE public.books
SET
  physical_available = CASE WHEN format IN ('physical', 'both') THEN true ELSE false END,
  ebook_available = CASE WHEN format IN ('digital', 'both') THEN true ELSE false END
WHERE physical_available IS NULL OR ebook_available IS NULL;

-- ================================================================
-- 2. EXTEND ORDERS & ORDER_ITEMS TABLES
-- ================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS transaction_id text,
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_provider_ref text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_status_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_payment_status_check
      CHECK (payment_status IN ('pending', 'verified', 'failed', 'refunded'));
  END IF;
END $$;

-- Prevent duplicate transaction_id replay across non-empty transfers
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_unique_transaction_id
  ON public.orders (lower(trim(transaction_id)))
  WHERE transaction_id IS NOT NULL AND trim(transaction_id) <> '';

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'physical';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_format_check'
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_format_check
      CHECK (format IN ('physical', 'ebook', 'both'));
  END IF;
END $$;

-- ================================================================
-- 3. EBOOK EDITIONS TABLE (Metadata & Pricing, NO protected text)
-- ================================================================
CREATE TABLE IF NOT EXISTS public.ebook_editions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  book_id uuid NOT NULL UNIQUE REFERENCES public.books(id) ON DELETE CASCADE,
  is_enabled boolean NOT NULL DEFAULT false,
  price numeric(10, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  bundle_price numeric(10, 2) CHECK (bundle_price IS NULL OR bundle_price >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished')),
  language text NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en', 'both')),
  default_direction text NOT NULL DEFAULT 'rtl' CHECK (default_direction IN ('rtl', 'ltr', 'auto')),
  sample_chapter_limit integer NOT NULL DEFAULT 0 CHECK (sample_chapter_limit >= 0),
  total_words integer NOT NULL DEFAULT 0 CHECK (total_words >= 0),
  estimated_read_minutes integer NOT NULL DEFAULT 0 CHECK (estimated_read_minutes >= 0),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ebook_editions_book_id ON public.ebook_editions(book_id);
CREATE INDEX IF NOT EXISTS idx_ebook_editions_status ON public.ebook_editions(status) WHERE is_enabled = true;

-- ================================================================
-- 4. EBOOK CHAPTERS TABLE (Strictly Protected — Backend/Admin Only)
-- ================================================================
CREATE TABLE IF NOT EXISTS public.ebook_chapters (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid REFERENCES public.ebook_editions(id) ON DELETE CASCADE,
  chapter_number integer NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  title_ar text NOT NULL DEFAULT '',
  title_en text NOT NULL DEFAULT '',
  description_ar text,
  description_en text,
  cover_url text,
  content_html text NOT NULL DEFAULT '',
  content_text text NOT NULL DEFAULT '',
  direction text NOT NULL DEFAULT 'auto' CHECK (direction IN ('rtl', 'ltr', 'auto')),
  word_count integer NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ebook_chapters_book_sort ON public.ebook_chapters(book_id, sort_order, chapter_number);
CREATE INDEX IF NOT EXISTS idx_ebook_chapters_status ON public.ebook_chapters(book_id, status);

-- ================================================================
-- 5. EBOOK SECTIONS TABLE (Book -> Chapters -> Sections -> Content)
-- ================================================================
CREATE TABLE IF NOT EXISTS public.ebook_sections (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  chapter_id uuid NOT NULL REFERENCES public.ebook_chapters(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  section_number integer NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  title_ar text NOT NULL DEFAULT '',
  title_en text NOT NULL DEFAULT '',
  content_html text NOT NULL DEFAULT '',
  direction text NOT NULL DEFAULT 'auto' CHECK (direction IN ('rtl', 'ltr', 'auto')),
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'unpublished')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ebook_sections_chapter_sort ON public.ebook_sections(chapter_id, sort_order, section_number);
CREATE INDEX IF NOT EXISTS idx_ebook_sections_book ON public.ebook_sections(book_id);

-- ================================================================
-- 6. EBOOK OWNERSHIP & ACCESS PERMISSIONS
-- ================================================================
CREATE TABLE IF NOT EXISTS public.ebook_ownership (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  grant_type text NOT NULL DEFAULT 'purchase' CHECK (grant_type IN ('purchase', 'admin_grant', 'bundle')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoke_reason text,
  UNIQUE(user_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_ebook_ownership_user_active ON public.ebook_ownership(user_id, status);
CREATE INDEX IF NOT EXISTS idx_ebook_ownership_book ON public.ebook_ownership(book_id, status);
CREATE INDEX IF NOT EXISTS idx_ebook_ownership_order ON public.ebook_ownership(order_id);

-- ================================================================
-- 7. PAYMENT IDEMPOTENCY LOG (Prevents Webhook/Payment Replays)
-- ================================================================
CREATE TABLE IF NOT EXISTS public.ebook_payment_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider text NOT NULL,
  external_tx_id text NOT NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  event_status text NOT NULL,
  payload jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, external_tx_id)
);

CREATE INDEX IF NOT EXISTS idx_ebook_payment_events_order ON public.ebook_payment_events(order_id);

-- ================================================================
-- 8. READING PROGRESS, READING SESSIONS & READER PREFERENCES
-- ================================================================
CREATE TABLE IF NOT EXISTS public.reading_progress (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  chapter_id uuid REFERENCES public.ebook_chapters(id) ON DELETE SET NULL,
  chapter_number integer NOT NULL DEFAULT 1,
  page_index integer NOT NULL DEFAULT 0,
  total_pages_in_chapter integer NOT NULL DEFAULT 1,
  scroll_ratio numeric(5, 4) NOT NULL DEFAULT 0,
  progress_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  bookmarked_chapters uuid[] DEFAULT '{}',
  total_sessions integer NOT NULL DEFAULT 0,
  total_duration_seconds integer NOT NULL DEFAULT 0,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_reading_progress_user_last ON public.reading_progress(user_id, last_read_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_progress_book ON public.reading_progress(book_id, progress_percent);

CREATE TABLE IF NOT EXISTS public.reading_sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  chapter_id uuid REFERENCES public.ebook_chapters(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  pages_viewed integer NOT NULL DEFAULT 1 CHECK (pages_viewed >= 0)
);

CREATE INDEX IF NOT EXISTS idx_reading_sessions_book ON public.reading_sessions(book_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_sessions_user ON public.reading_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.reader_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'sepia')),
  font_family text NOT NULL DEFAULT 'alexandria',
  font_size integer NOT NULL DEFAULT 19 CHECK (font_size >= 12 AND font_size <= 36),
  line_height numeric(3, 2) NOT NULL DEFAULT 1.90 CHECK (line_height >= 1.2 AND line_height <= 3.0),
  reading_width text NOT NULL DEFAULT 'medium' CHECK (reading_width IN ('narrow', 'medium', 'wide')),
  margin_size text NOT NULL DEFAULT 'comfortable' CHECK (margin_size IN ('compact', 'comfortable', 'generous')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ================================================================
-- 9. UPDATED_AT TRIGGERS
-- ================================================================
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ebook_editions_updated ON public.ebook_editions;
CREATE TRIGGER trg_ebook_editions_updated BEFORE UPDATE ON public.ebook_editions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_ebook_chapters_updated ON public.ebook_chapters;
CREATE TRIGGER trg_ebook_chapters_updated BEFORE UPDATE ON public.ebook_chapters
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_ebook_sections_updated ON public.ebook_sections;
CREATE TRIGGER trg_ebook_sections_updated BEFORE UPDATE ON public.ebook_sections
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_reading_progress_updated ON public.reading_progress;
CREATE TRIGGER trg_reading_progress_updated BEFORE UPDATE ON public.reading_progress
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ================================================================
-- 10. HARDENED ROW LEVEL SECURITY (RLS)
-- ================================================================

-- Lock down legacy user_library so users CANNOT self-insert ownership!
ALTER TABLE public.user_library ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "System inserts library" ON public.user_library;
DROP POLICY IF EXISTS "Users see own library" ON public.user_library;
CREATE POLICY "Users see own library" ON public.user_library
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "Only admins manage user_library" ON public.user_library
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Lock down orders so regular users CANNOT update order status to 'paid'
DROP POLICY IF EXISTS "Admins manage orders" ON public.orders;
CREATE POLICY "Admins update orders" ON public.orders
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- EBOOK EDITIONS: public read only metadata (no text content exists in this table) when published & enabled
ALTER TABLE public.ebook_editions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Published ebook metadata readable" ON public.ebook_editions;
DROP POLICY IF EXISTS "Admins manage ebook editions" ON public.ebook_editions;
CREATE POLICY "Published ebook metadata readable" ON public.ebook_editions
  FOR SELECT USING ((is_enabled = true AND status = 'published') OR public.is_admin());
CREATE POLICY "Admins manage ebook editions" ON public.ebook_editions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- EBOOK CHAPTERS: NEVER publicly readable, even by owners directly via PostgREST!
-- Protected content MUST be served strictly via authenticated backend API (/api/ebooks/:bookId/chapters/:chapterId)
-- so ownership, publication status, revocation, rate limits, and cache headers are enforced server-side.
ALTER TABLE public.ebook_chapters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins only access ebook chapters" ON public.ebook_chapters;
CREATE POLICY "Admins only access ebook chapters" ON public.ebook_chapters
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- EBOOK SECTIONS: Admin-only via direct PostgREST; served via backend API
ALTER TABLE public.ebook_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins only access ebook sections" ON public.ebook_sections;
CREATE POLICY "Admins only access ebook sections" ON public.ebook_sections
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- EBOOK OWNERSHIP: Users can only read their own rows; only admins/service-role write
ALTER TABLE public.ebook_ownership ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own ebook ownership" ON public.ebook_ownership;
DROP POLICY IF EXISTS "Admins manage ebook ownership" ON public.ebook_ownership;
CREATE POLICY "Users read own ebook ownership" ON public.ebook_ownership
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "Admins manage ebook ownership" ON public.ebook_ownership
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- PAYMENT EVENTS: Admin / service role only
ALTER TABLE public.ebook_payment_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read payment events" ON public.ebook_payment_events;
CREATE POLICY "Admins read payment events" ON public.ebook_payment_events
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- READING PROGRESS: Users can read/write ONLY their own rows for books they actively own
ALTER TABLE public.reading_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own reading progress" ON public.reading_progress;
CREATE POLICY "Users manage own reading progress" ON public.reading_progress
  FOR ALL
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (
    public.is_admin() OR (
      auth.uid() = user_id AND EXISTS (
        SELECT 1 FROM public.ebook_ownership eo
        WHERE eo.user_id = auth.uid()
          AND eo.book_id = reading_progress.book_id
          AND eo.status = 'active'
          AND eo.revoked_at IS NULL
      )
    )
  );

-- READING SESSIONS: Users can read/write ONLY their own rows for owned ebooks
ALTER TABLE public.reading_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own reading sessions" ON public.reading_sessions;
CREATE POLICY "Users manage own reading sessions" ON public.reading_sessions
  FOR ALL
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (
    public.is_admin() OR (
      auth.uid() = user_id AND EXISTS (
        SELECT 1 FROM public.ebook_ownership eo
        WHERE eo.user_id = auth.uid()
          AND eo.book_id = reading_sessions.book_id
          AND eo.status = 'active'
          AND eo.revoked_at IS NULL
      )
    )
  );

-- READER PREFERENCES: Users can read/write ONLY their own preferences
ALTER TABLE public.reader_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own reader preferences" ON public.reader_preferences;
CREATE POLICY "Users manage own reader preferences" ON public.reader_preferences
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());
