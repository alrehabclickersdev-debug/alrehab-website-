-- ============================================================
-- DAR AL-REHAB — SINGLE-DOCUMENT EBOOK ARCHITECTURE MIGRATION
-- Safely transitions from chapter-based storage to one continuous
-- protected document per ebook, preserving any existing chapter data.
-- Run in Supabase SQL Editor (Dashboard -> SQL Editor)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. CREATE PROTECTED EBOOK_DOCUMENTS TABLE (1-to-1 per book/edition)
-- Strictly locked behind admin-only RLS; customer reading goes exclusively
-- through authenticated, purchase-authorized backend API endpoints.
CREATE TABLE IF NOT EXISTS public.ebook_documents (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  book_id uuid NOT NULL UNIQUE REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid UNIQUE REFERENCES public.ebook_editions(id) ON DELETE CASCADE,
  content_html text NOT NULL DEFAULT '',
  content_text text NOT NULL DEFAULT '',
  content_format text NOT NULL DEFAULT 'html',
  content_version integer NOT NULL DEFAULT 1,
  direction text NOT NULL DEFAULT 'auto' CHECK (direction IN ('rtl', 'ltr', 'auto')),
  word_count integer NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished')),
  cover_url text,
  embedded_images text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ebook_documents_book_id ON public.ebook_documents(book_id);
CREATE INDEX IF NOT EXISTS idx_ebook_documents_status ON public.ebook_documents(book_id, status);

DROP TRIGGER IF EXISTS trg_ebook_documents_updated ON public.ebook_documents;
CREATE TRIGGER trg_ebook_documents_updated BEFORE UPDATE ON public.ebook_documents
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Enable strict Admin-only RLS on ebook_documents (zero public or direct customer SELECT)
ALTER TABLE public.ebook_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins only access ebook documents" ON public.ebook_documents;
CREATE POLICY "Admins only access ebook documents" ON public.ebook_documents
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 2. SAFE DATA MIGRATION: Merge any existing ebook_chapters (+ ebook_sections)
-- into one continuous document inside public.ebook_documents without deleting legacy rows.
DO $$
DECLARE
  rec record;
  merged_html text;
  merged_text text;
  total_w integer;
  ed_row public.ebook_editions%ROWTYPE;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'ebook_chapters'
  ) THEN
    FOR rec IN
      SELECT DISTINCT book_id FROM public.ebook_chapters
    LOOP
      -- Skip if document already has non-empty content
      IF EXISTS (
        SELECT 1 FROM public.ebook_documents d
        WHERE d.book_id = rec.book_id AND length(trim(d.content_html)) > 0
      ) THEN
        CONTINUE;
      END IF;

      SELECT * INTO ed_row FROM public.ebook_editions WHERE book_id = rec.book_id LIMIT 1;

      SELECT
        string_agg(
          concat_ws(
            E'\n',
            CASE
              WHEN coalesce(nullif(trim(c.title_ar), ''), nullif(trim(c.title_en), '')) IS NOT NULL
                THEN '<h2>' || coalesce(nullif(trim(c.title_ar), ''), nullif(trim(c.title_en), '')) || '</h2>'
              ELSE NULL
            END,
            c.content_html,
            (
              SELECT string_agg(
                concat_ws(
                  E'\n',
                  CASE
                    WHEN coalesce(nullif(trim(s.title_ar), ''), nullif(trim(s.title_en), '')) IS NOT NULL
                      THEN '<h3>' || coalesce(nullif(trim(s.title_ar), ''), nullif(trim(s.title_en), '')) || '</h3>'
                    ELSE NULL
                  END,
                  s.content_html
                ),
                E'\n'
              )
              FROM public.ebook_sections s
              WHERE s.chapter_id = c.id
            )
          ),
          E'\n<hr />\n'
          ORDER BY c.sort_order ASC, c.chapter_number ASC
        ),
        coalesce(sum(c.word_count), 0)
      INTO merged_html, total_w
      FROM public.ebook_chapters c
      WHERE c.book_id = rec.book_id;

      merged_text := regexp_replace(coalesce(merged_html, ''), '<[^>]+>', ' ', 'g');

      INSERT INTO public.ebook_documents (
        book_id,
        edition_id,
        content_html,
        content_text,
        direction,
        word_count,
        status
      )
      VALUES (
        rec.book_id,
        ed_row.id,
        coalesce(merged_html, ''),
        trim(regexp_replace(merged_text, '\s+', ' ', 'g')),
        coalesce(ed_row.default_direction, 'auto'),
        coalesce(total_w, 0),
        coalesce(ed_row.status, 'draft')
      )
      ON CONFLICT (book_id) DO UPDATE SET
        content_html = CASE
          WHEN length(trim(public.ebook_documents.content_html)) = 0 THEN EXCLUDED.content_html
          ELSE public.ebook_documents.content_html
        END,
        content_text = CASE
          WHEN length(trim(public.ebook_documents.content_text)) = 0 THEN EXCLUDED.content_text
          ELSE public.ebook_documents.content_text
        END,
        word_count = GREATEST(public.ebook_documents.word_count, EXCLUDED.word_count);
    END LOOP;
  END IF;
END $$;

-- 3. EXTEND READING_PROGRESS FOR STABLE CONTENT-BASED POSITION RESTORATION
-- Replaces chapter-dependent tracking with character offset & block index
-- so position survives font size, width, margin, and viewport changes.
ALTER TABLE public.reading_progress
  ADD COLUMN IF NOT EXISTS block_index integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS char_offset integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_blocks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1;

-- Clear chapter foreign key constraint reliance (leave legacy nullable columns untouched for safety)
CREATE INDEX IF NOT EXISTS idx_reading_progress_char_offset ON public.reading_progress(user_id, book_id, char_offset);
