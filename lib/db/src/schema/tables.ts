import { pgTable, text, uuid, timestamp, numeric, boolean, integer, pgEnum, date, jsonb } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Enums
export const roleEnum = pgEnum("role", ["user", "admin"]);
export const bookFormatEnum = pgEnum("book_format", ["digital", "physical", "both"]);
export const languageEnum = pgEnum("language", ["ar", "en", "both"]);
export const orderStatusEnum = pgEnum("order_status", ["pending", "paid", "cancelled", "delivered"]);

// Profiles
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().notNull(), // References auth.users
  email: text("email").notNull(),
  fullName: text("full_name"),
  phone: text("phone"),
  avatarUrl: text("avatar_url"),
  role: text("role").notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  imagePublicId: text("image_public_id"),
  imageStorageType: text("image_storage_type").default("local"),
});

// Authors
export const authors = pgTable("authors", {
  id: uuid("id").primaryKey().defaultRandom(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  bioAr: text("bio_ar"),
  bioEn: text("bio_en"),
  photoUrl: text("photo_url"),
  nationality: text("nationality"),
  instagram: text("instagram"),
  twitter: text("twitter"),
  website: text("website"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  imagePublicId: text("image_public_id"),
  imageStorageType: text("image_storage_type").default("local"),
});

// Worlds
export const worlds = pgTable("worlds", {
  id: uuid("id").primaryKey().defaultRandom(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  bannerUrl: text("banner_url"),
  colorPrimary: text("color_primary").default("#8B1D3D"),
  isFeatured: boolean("is_featured").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  imagePublicId: text("image_public_id"),
  imageStorageType: text("image_storage_type").default("local"),
});

// Books
export const books = pgTable("books", {
  id: uuid("id").primaryKey().defaultRandom(),
  titleAr: text("title_ar").notNull(),
  titleEn: text("title_en").notNull(),
  authorId: uuid("author_id").references(() => authors.id, { onDelete: "set null" }),
  worldId: uuid("world_id").references(() => worlds.id, { onDelete: "set null" }),
  coverUrl: text("cover_url"),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull().default("0"),
  originalPrice: numeric("original_price", { precision: 10, scale: 2 }),
  physicalAvailable: boolean("physical_available").default(true).notNull(),
  ebookAvailable: boolean("ebook_available").default(false).notNull(),
  ebookPrice: numeric("ebook_price", { precision: 10, scale: 2 }),
  bundlePrice: numeric("bundle_price", { precision: 10, scale: 2 }),
  ebookStatus: text("ebook_status").notNull().default("draft"),
  rating: numeric("rating", { precision: 3, scale: 2 }).notNull().default("0"),
  reviewCount: integer("review_count").notNull().default(0),
  genre: text("genre").notNull().default("General"),
  genreAr: text("genre_ar").notNull().default("عام"),
  format: text("format").notNull().default("both"),
  language: text("language").notNull().default("ar"),
  pages: integer("pages").notNull().default(0),
  publishedDate: date("published_date"),
  isFeatured: boolean("is_featured").default(false).notNull(),
  isNew: boolean("is_new").default(false).notNull(),
  readingOrderInWorld: integer("reading_order_in_world"),
  tags: text("tags").array().default([]),
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  imagePublicId: text("image_public_id"),
  imageStorageType: text("image_storage_type").default("local"),
});

// Ebook Editions
export const ebookEditions = pgTable("ebook_editions", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookId: uuid("book_id").notNull().unique().references(() => books.id, { onDelete: "cascade" }),
  isEnabled: boolean("is_enabled").default(false).notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull().default("0"),
  bundlePrice: numeric("bundle_price", { precision: 10, scale: 2 }),
  status: text("status").notNull().default("draft"),
  language: text("language").notNull().default("ar"),
  defaultDirection: text("default_direction").notNull().default("rtl"),
  sampleChapterLimit: integer("sample_chapter_limit").notNull().default(0),
  totalWords: integer("total_words").notNull().default(0),
  estimatedReadMinutes: integer("estimated_read_minutes").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true, mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Ebook Chapters
export const ebookChapters = pgTable("ebook_chapters", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  editionId: uuid("edition_id").references(() => ebookEditions.id, { onDelete: "cascade" }),
  chapterNumber: integer("chapter_number").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  titleAr: text("title_ar").notNull().default(""),
  titleEn: text("title_en").notNull().default(""),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  coverUrl: text("cover_url"),
  contentHtml: text("content_html").notNull().default(""),
  contentText: text("content_text").notNull().default(""),
  direction: text("direction").notNull().default("auto"),
  wordCount: integer("word_count").notNull().default(0),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Ebook Sections
export const ebookSections = pgTable("ebook_sections", {
  id: uuid("id").primaryKey().defaultRandom(),
  chapterId: uuid("chapter_id").notNull().references(() => ebookChapters.id, { onDelete: "cascade" }),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  sectionNumber: integer("section_number").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  titleAr: text("title_ar").notNull().default(""),
  titleEn: text("title_en").notNull().default(""),
  contentHtml: text("content_html").notNull().default(""),
  direction: text("direction").notNull().default("auto"),
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Orders
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  totalAmount: numeric("total_amount", { precision: 10, scale: 2 }).notNull().default("0"),
  paymentMethod: text("payment_method"),
  shippingAddress: text("shipping_address"),
  notes: text("notes"),
  transactionId: text("transaction_id"),
  paymentStatus: text("payment_status").notNull().default("pending"),
  paymentConfirmedAt: timestamp("payment_confirmed_at", { withTimezone: true, mode: "string" }),
  paymentProviderRef: text("payment_provider_ref"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Order Items
export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "restrict" }),
  format: text("format").notNull().default("physical"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
});

// Ebook Ownership
export const ebookOwnership = pgTable("ebook_ownership", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  grantType: text("grant_type").notNull().default("purchase"),
  status: text("status").notNull().default("active"),
  grantedBy: uuid("granted_by").references(() => profiles.id, { onDelete: "set null" }),
  grantedAt: timestamp("granted_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "string" }),
  revokeReason: text("revoke_reason"),
});

// Ebook Payment Events (Idempotency)
export const ebookPaymentEvents = pgTable("ebook_payment_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull(),
  externalTxId: text("external_tx_id").notNull(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  eventStatus: text("event_status").notNull(),
  payload: jsonb("payload"),
  processedAt: timestamp("processed_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Reading Progress
export const readingProgress = pgTable("reading_progress", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  chapterId: uuid("chapter_id").references(() => ebookChapters.id, { onDelete: "set null" }),
  chapterNumber: integer("chapter_number").notNull().default(1),
  pageIndex: integer("page_index").notNull().default(0),
  totalPagesInChapter: integer("total_pages_in_chapter").notNull().default(1),
  scrollRatio: numeric("scroll_ratio", { precision: 5, scale: 4 }).notNull().default("0"),
  progressPercent: numeric("progress_percent", { precision: 5, scale: 2 }).notNull().default("0"),
  bookmarkedChapters: uuid("bookmarked_chapters").array().default([]),
  totalSessions: integer("total_sessions").notNull().default(0),
  totalDurationSeconds: integer("total_duration_seconds").notNull().default(0),
  lastReadAt: timestamp("last_read_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "string" }),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Reading Sessions
export const readingSessions = pgTable("reading_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  bookId: uuid("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  chapterId: uuid("chapter_id").references(() => ebookChapters.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true, mode: "string" }),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  pagesViewed: integer("pages_viewed").notNull().default(1),
});

// Reader Preferences
export const readerPreferences = pgTable("reader_preferences", {
  userId: uuid("user_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("light"),
  fontFamily: text("font_family").notNull().default("alexandria"),
  fontSize: integer("font_size").notNull().default(19),
  lineHeight: numeric("line_height", { precision: 3, scale: 2 }).notNull().default("1.90"),
  readingWidth: text("reading_width").notNull().default("medium"),
  marginSize: text("margin_size").notNull().default("comfortable"),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
});

// Relations
export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(profiles, { fields: [orders.userId], references: [profiles.id] }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  book: one(books, { fields: [orderItems.bookId], references: [books.id] }),
}));

export const booksRelations = relations(books, ({ one, many }) => ({
  author: one(authors, { fields: [books.authorId], references: [authors.id] }),
  world: one(worlds, { fields: [books.worldId], references: [worlds.id] }),
  ebookEdition: one(ebookEditions, { fields: [books.id], references: [ebookEditions.bookId] }),
  chapters: many(ebookChapters),
}));

export const ebookChaptersRelations = relations(ebookChapters, ({ one, many }) => ({
  book: one(books, { fields: [ebookChapters.bookId], references: [books.id] }),
  sections: many(ebookSections),
}));

export const ebookSectionsRelations = relations(ebookSections, ({ one }) => ({
  chapter: one(ebookChapters, { fields: [ebookSections.chapterId], references: [ebookChapters.id] }),
  book: one(books, { fields: [ebookSections.bookId], references: [books.id] }),
}));
