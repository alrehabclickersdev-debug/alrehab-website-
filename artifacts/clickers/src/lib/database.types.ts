// ============================================================
// Supabase Database Type Definitions
// ============================================================

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      authors: {
        Row: {
          bio_ar: string | null;
          bio_en: string | null;
          created_at: string;
          id: string;
          instagram: string | null;
          name_ar: string;
          name_en: string;
          nationality: string | null;
          photo_url: string | null;
          twitter: string | null;
          website: string | null;
        };
        Insert: {
          bio_ar?: string | null;
          bio_en?: string | null;
          created_at?: string;
          id?: string;
          instagram?: string | null;
          name_ar: string;
          name_en: string;
          nationality?: string | null;
          photo_url?: string | null;
          twitter?: string | null;
          website?: string | null;
        };
        Update: {
          bio_ar?: string | null;
          bio_en?: string | null;
          created_at?: string;
          id?: string;
          instagram?: string | null;
          name_ar?: string;
          name_en?: string;
          nationality?: string | null;
          photo_url?: string | null;
          twitter?: string | null;
          website?: string | null;
        };
      };
      blog_posts: {
        Row: {
          author_id: string | null;
          category: string;
          content_ar: string | null;
          content_en: string | null;
          created_at: string;
          excerpt_ar: string | null;
          excerpt_en: string | null;
          id: string;
          image_url: string | null;
          published_at: string | null;
          read_time: string;
          status: string;
          title_ar: string;
          title_en: string;
        };
        Insert: {
          author_id?: string | null;
          category: string;
          content_ar?: string | null;
          content_en?: string | null;
          created_at?: string;
          excerpt_ar?: string | null;
          excerpt_en?: string | null;
          id?: string;
          image_url?: string | null;
          published_at?: string | null;
          read_time: string;
          status?: string;
          title_ar: string;
          title_en: string;
        };
        Update: {
          author_id?: string | null;
          category?: string;
          content_ar?: string | null;
          content_en?: string | null;
          created_at?: string;
          excerpt_ar?: string | null;
          excerpt_en?: string | null;
          id?: string;
          image_url?: string | null;
          published_at?: string | null;
          read_time?: string;
          status?: string;
          title_ar?: string;
          title_en?: string;
        };
      };
      books: {
        Row: {
          author_id: string;
          bundle_price: number | null;
          cover_url: string | null;
          created_at: string;
          description_ar: string | null;
          description_en: string | null;
          ebook_available: boolean;
          ebook_price: number | null;
          ebook_status: 'draft' | 'published' | 'unpublished';
          format: string;
          genre: string;
          genre_ar: string;
          id: string;
          is_featured: boolean;
          is_new: boolean;
          language: string;
          original_price: number | null;
          pages: number;
          physical_available: boolean;
          price: number;
          published_date: string;
          rating: number;
          reading_order_in_world: number | null;
          review_count: number;
          status: string;
          tags: string[] | null;
          title_ar: string;
          title_en: string;
          trailer_url: string | null;
          world_id: string | null;
        };
        Insert: {
          author_id: string;
          bundle_price?: number | null;
          cover_url?: string | null;
          created_at?: string;
          description_ar?: string | null;
          description_en?: string | null;
          ebook_available?: boolean;
          ebook_price?: number | null;
          ebook_status?: 'draft' | 'published' | 'unpublished';
          format?: string;
          genre: string;
          genre_ar: string;
          id?: string;
          is_featured?: boolean;
          is_new?: boolean;
          language?: string;
          original_price?: number | null;
          pages?: number;
          physical_available?: boolean;
          price: number;
          published_date?: string;
          rating?: number;
          reading_order_in_world?: number | null;
          review_count?: number;
          status?: string;
          tags?: string[] | null;
          title_ar: string;
          title_en: string;
          trailer_url?: string | null;
          world_id?: string | null;
        };
        Update: {
          author_id?: string;
          bundle_price?: number | null;
          cover_url?: string | null;
          created_at?: string;
          description_ar?: string | null;
          description_en?: string | null;
          ebook_available?: boolean;
          ebook_price?: number | null;
          ebook_status?: 'draft' | 'published' | 'unpublished';
          format?: string;
          genre?: string;
          genre_ar?: string;
          id?: string;
          is_featured?: boolean;
          is_new?: boolean;
          language?: string;
          original_price?: number | null;
          pages?: number;
          physical_available?: boolean;
          price?: number;
          published_date?: string;
          rating?: number;
          reading_order_in_world?: number | null;
          review_count?: number;
          status?: string;
          tags?: string[] | null;
          title_ar?: string;
          title_en?: string;
          trailer_url?: string | null;
          world_id?: string | null;
        };
      };
      ebook_editions: {
        Row: {
          id: string;
          book_id: string;
          is_enabled: boolean;
          price: number;
          bundle_price: number | null;
          status: 'draft' | 'published' | 'unpublished';
          language: 'ar' | 'en' | 'both';
          default_direction: 'rtl' | 'ltr' | 'auto';
          sample_chapter_limit: number;
          total_words: number;
          estimated_read_minutes: number;
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ebook_editions']['Row']> & { book_id: string };
        Update: Partial<Database['public']['Tables']['ebook_editions']['Row']>;
      };
      ebook_chapters: {
        Row: {
          id: string;
          book_id: string;
          edition_id: string | null;
          chapter_number: number;
          sort_order: number;
          title_ar: string;
          title_en: string;
          description_ar: string | null;
          description_en: string | null;
          cover_url: string | null;
          content_html: string;
          content_text: string;
          direction: 'rtl' | 'ltr' | 'auto';
          word_count: number;
          status: 'draft' | 'published' | 'unpublished';
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ebook_chapters']['Row']> & { book_id: string };
        Update: Partial<Database['public']['Tables']['ebook_chapters']['Row']>;
      };
      ebook_sections: {
        Row: {
          id: string;
          chapter_id: string;
          book_id: string;
          section_number: number;
          sort_order: number;
          title_ar: string;
          title_en: string;
          content_html: string;
          direction: 'rtl' | 'ltr' | 'auto';
          status: 'draft' | 'published' | 'unpublished';
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['ebook_sections']['Row']> & { chapter_id: string; book_id: string };
        Update: Partial<Database['public']['Tables']['ebook_sections']['Row']>;
      };
      ebook_ownership: {
        Row: {
          id: string;
          user_id: string;
          book_id: string;
          order_id: string | null;
          grant_type: 'purchase' | 'admin_grant' | 'bundle';
          status: 'active' | 'revoked';
          granted_by: string | null;
          granted_at: string;
          revoked_at: string | null;
          revoke_reason: string | null;
        };
        Insert: Partial<Database['public']['Tables']['ebook_ownership']['Row']> & { user_id: string; book_id: string };
        Update: Partial<Database['public']['Tables']['ebook_ownership']['Row']>;
      };
      reading_progress: {
        Row: {
          id: string;
          user_id: string;
          book_id: string;
          chapter_id: string | null;
          chapter_number: number;
          page_index: number;
          total_pages_in_chapter: number;
          scroll_ratio: number;
          progress_percent: number;
          bookmarked_chapters: string[] | null;
          total_sessions: number;
          total_duration_seconds: number;
          last_read_at: string;
          completed_at: string | null;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['reading_progress']['Row']> & { user_id: string; book_id: string };
        Update: Partial<Database['public']['Tables']['reading_progress']['Row']>;
      };
      reading_sessions: {
        Row: {
          id: string;
          user_id: string;
          book_id: string;
          chapter_id: string | null;
          started_at: string;
          last_heartbeat_at: string;
          ended_at: string | null;
          duration_seconds: number;
          pages_viewed: number;
        };
        Insert: Partial<Database['public']['Tables']['reading_sessions']['Row']> & { user_id: string; book_id: string };
        Update: Partial<Database['public']['Tables']['reading_sessions']['Row']>;
      };
      reader_preferences: {
        Row: {
          user_id: string;
          theme: 'light' | 'dark' | 'sepia';
          font_family: string;
          font_size: number;
          line_height: number;
          reading_width: 'narrow' | 'medium' | 'wide';
          margin_size: 'compact' | 'comfortable' | 'generous';
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['reader_preferences']['Row']> & { user_id: string };
        Update: Partial<Database['public']['Tables']['reader_preferences']['Row']>;
      };
      order_items: {
        Row: {
          book_id: string;
          format: 'physical' | 'ebook' | 'both';
          id: string;
          order_id: string;
          quantity: number;
          unit_price: number;
        };
        Insert: {
          book_id: string;
          format?: 'physical' | 'ebook' | 'both';
          id?: string;
          order_id: string;
          quantity: number;
          unit_price: number;
        };
        Update: {
          book_id?: string;
          format?: 'physical' | 'ebook' | 'both';
          id?: string;
          order_id?: string;
          quantity?: number;
          unit_price?: number;
        };
      };
      orders: {
        Row: {
          created_at: string;
          id: string;
          notes: string | null;
          payment_confirmed_at: string | null;
          payment_method: string | null;
          payment_provider_ref: string | null;
          payment_status: string;
          shipping_address: string | null;
          status: string;
          total_amount: number;
          transaction_id: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          payment_confirmed_at?: string | null;
          payment_method?: string | null;
          payment_provider_ref?: string | null;
          payment_status?: string;
          shipping_address?: string | null;
          status?: string;
          total_amount: number;
          transaction_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          payment_confirmed_at?: string | null;
          payment_method?: string | null;
          payment_provider_ref?: string | null;
          payment_status?: string;
          shipping_address?: string | null;
          status?: string;
          total_amount?: number;
          transaction_id?: string | null;
          user_id?: string;
        };
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          email: string;
          full_name: string | null;
          id: string;
          phone: string | null;
          role: string;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          email: string;
          full_name?: string | null;
          id: string;
          phone?: string | null;
          role?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string;
          full_name?: string | null;
          id?: string;
          phone?: string | null;
          role?: string;
        };
      };
      reviews: {
        Row: {
          book_id: string;
          comment: string | null;
          created_at: string;
          id: string;
          rating: number;
          user_id: string;
        };
        Insert: {
          book_id: string;
          comment?: string | null;
          created_at?: string;
          id?: string;
          rating: number;
          user_id: string;
        };
        Update: {
          book_id?: string;
          comment?: string | null;
          created_at?: string;
          id?: string;
          rating?: number;
          user_id?: string;
        };
      };
      user_library: {
        Row: {
          acquired_at: string;
          book_id: string;
          id: string;
          user_id: string;
        };
        Insert: {
          acquired_at?: string;
          book_id: string;
          id?: string;
          user_id: string;
        };
        Update: {
          acquired_at?: string;
          book_id?: string;
          id?: string;
          user_id?: string;
        };
      };
      worlds: {
        Row: {
          banner_url: string | null;
          color_primary: string | null;
          created_at: string;
          description_ar: string | null;
          description_en: string | null;
          id: string;
          is_featured: boolean;
          name_ar: string;
          name_en: string;
        };
        Insert: {
          banner_url?: string | null;
          color_primary?: string | null;
          created_at?: string;
          description_ar?: string | null;
          description_en?: string | null;
          id?: string;
          is_featured?: boolean;
          name_ar: string;
          name_en: string;
        };
        Update: {
          banner_url?: string | null;
          color_primary?: string | null;
          created_at?: string;
          description_ar?: string | null;
          description_en?: string | null;
          id?: string;
          is_featured?: boolean;
          name_ar?: string;
          name_en?: string;
        };
      };
      media: {
        Row: {
          created_at: string;
          description_ar: string | null;
          description_en: string | null;
          duration: string | null;
          id: string;
          title_ar: string;
          title_en: string;
          type: 'video' | 'music' | 'trailer';
          url: string;
        };
        Insert: {
          created_at?: string;
          description_ar?: string | null;
          description_en?: string | null;
          duration?: string | null;
          id?: string;
          title_ar: string;
          title_en: string;
          type?: 'video' | 'music' | 'trailer';
          url: string;
        };
        Update: {
          created_at?: string | null;
          description_ar?: string | null;
          description_en?: string | null;
          duration?: string | null;
          id?: string;
          title_ar?: string;
          title_en?: string;
          type?: 'video' | 'music' | 'trailer';
          url?: string;
        };
      };
    };
    Views: {
      sales_analytics: {
        Row: {
          order_count: number | null;
          revenue: number | null;
          sale_date: string | null;
          unique_customers: number | null;
        };
      };
      top_selling_books: {
        Row: {
          cover_url: string | null;
          id: string | null;
          price: number | null;
          title_ar: string | null;
          title_en: string | null;
          total_revenue: number | null;
          total_sold: number | null;
        };
      };
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      media_type: 'video' | 'music' | 'trailer';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
