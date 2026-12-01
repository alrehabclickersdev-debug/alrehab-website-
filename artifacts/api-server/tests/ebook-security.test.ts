import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import app from "../src/app";
import { setSupabaseAdminForTests } from "../src/lib/supabaseAdmin";
import { sanitizeEbookHTML, extractEmbeddedImageUrls, countWords } from "../src/lib/htmlSanitizer";
import { verifyPaymobHmac } from "../src/routes/paymob";
import {
  extractDocumentBlocks,
  splitBlockByWords,
  findPageForPosition,
  type PaginatedPage,
} from "../../clickers/src/lib/ebookUtils";

const BOOK_1 = "11111111-1111-4111-8111-111111111111";
const BOOK_2 = "22222222-2222-4222-8222-222222222222";
const BOOK_UNPUB = "33333333-3333-4333-8333-333333333333";
const BOOK_LEGACY = "44444444-4444-4444-8444-444444444444";

const DOC_1_ID = "dddd1111-1111-4111-8111-111111111111";
const DOC_2_ID = "dddd2222-2222-4222-8222-222222222222";
const DOC_UNPUB_ID = "dddd3333-3333-4333-8333-333333333333";

const USER_A = { id: "aaaa0000-0000-4000-8000-000000000001", email: "alice@example.com", role: "user", full_name: "Alice Reader" };
const USER_B = { id: "bbbb0000-0000-4000-8000-000000000002", email: "bob@example.com", role: "user", full_name: "Bob Reader" };
const ADMIN_U = { id: "cccc0000-0000-4000-8000-000000000003", email: "darel.rehab3@gmail.com", role: "admin", full_name: "Admin User" };

interface InMemoryDB {
  profiles: any[];
  books: any[];
  ebook_editions: any[];
  ebook_documents: any[];
  ebook_chapters: any[];
  ebook_ownership: any[];
  orders: any[];
  order_items: any[];
  ebook_payment_events: any[];
  user_library: any[];
  reading_progress: any[];
  reading_sessions: any[];
  reader_preferences: any[];
}

function createInitialDB(): InMemoryDB {
  return {
    profiles: [USER_A, USER_B, ADMIN_U],
    books: [
      {
        id: BOOK_1,
        title_ar: "رواية الأفق",
        title_en: "Horizon Novel",
        price: 250,
        physical_available: true,
        ebook_available: true,
        ebook_price: 120,
        bundle_price: 320,
        ebook_status: "published",
        format: "both",
        language: "ar",
        status: "published",
        cover_url: "https://cdn.example.com/cover1.jpg",
        authors: { id: "auth1", name_ar: "أحمد الكاتب", name_en: "Ahmed Author" },
      },
      {
        id: BOOK_2,
        title_ar: "الكتاب الثاني",
        title_en: "Second Book",
        price: 200,
        physical_available: false,
        ebook_available: true,
        ebook_price: 90,
        bundle_price: null,
        ebook_status: "published",
        format: "digital",
        language: "en",
        status: "published",
        cover_url: null,
        authors: { id: "auth1", name_ar: "أحمد الكاتب", name_en: "Ahmed Author" },
      },
      {
        id: BOOK_UNPUB,
        title_ar: "مسودة غير منشورة",
        title_en: "Unpublished Draft",
        price: 180,
        physical_available: true,
        ebook_available: true,
        ebook_price: 100,
        bundle_price: null,
        ebook_status: "draft",
        format: "both",
        language: "ar",
        status: "published",
        cover_url: null,
        authors: null,
      },
      {
        id: BOOK_LEGACY,
        title_ar: "كتاب قديم بفصول",
        title_en: "Legacy Chaptered Book",
        price: 210,
        physical_available: true,
        ebook_available: true,
        ebook_price: 110,
        bundle_price: null,
        ebook_status: "published",
        format: "both",
        language: "ar",
        status: "published",
        cover_url: null,
        authors: null,
      },
    ],
    ebook_editions: [
      { id: "ed1", book_id: BOOK_1, is_enabled: true, price: 120, bundle_price: 320, status: "published", language: "ar", default_direction: "rtl", total_words: 120, estimated_read_minutes: 1 },
      { id: "ed2", book_id: BOOK_2, is_enabled: true, price: 90, bundle_price: null, status: "published", language: "en", default_direction: "ltr", total_words: 80, estimated_read_minutes: 1 },
      { id: "ed3", book_id: BOOK_UNPUB, is_enabled: true, price: 100, bundle_price: null, status: "draft", language: "ar", default_direction: "rtl", total_words: 50, estimated_read_minutes: 1 },
      { id: "ed4", book_id: BOOK_LEGACY, is_enabled: true, price: 110, bundle_price: null, status: "published", language: "ar", default_direction: "rtl", total_words: 40, estimated_read_minutes: 1 },
    ],
    ebook_documents: [
      {
        id: DOC_1_ID,
        book_id: BOOK_1,
        edition_id: "ed1",
        content_html: "<h1>مقدمة الرواية</h1><p>نص المخطوطة السري المحمي للمشترين فقط.</p><script>alert(1)</script><p>الفقرة الثانية من الكتاب المتصل.</p>",
        content_text: "مقدمة الرواية نص المخطوطة السري المحمي للمشترين فقط. الفقرة الثانية من الكتاب المتصل.",
        content_format: "html",
        content_version: 2,
        direction: "rtl",
        word_count: 14,
        status: "published",
        cover_url: "https://cdn.example.com/cover1.jpg",
        embedded_images: [],
        updated_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: DOC_2_ID,
        book_id: BOOK_2,
        edition_id: "ed2",
        content_html: "<p>Secret text belonging exclusively to Book 2.</p>",
        content_text: "Secret text belonging exclusively to Book 2.",
        content_format: "html",
        content_version: 1,
        direction: "ltr",
        word_count: 7,
        status: "published",
        cover_url: null,
        embedded_images: [],
        updated_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: DOC_UNPUB_ID,
        book_id: BOOK_UNPUB,
        edition_id: "ed3",
        content_html: "<p>محتوى مسودة سرية لا يجب أن يظهر للعملاء.</p>",
        content_text: "محتوى مسودة سرية لا يجب أن يظهر للعملاء.",
        content_format: "html",
        content_version: 1,
        direction: "rtl",
        word_count: 8,
        status: "draft",
        cover_url: null,
        embedded_images: [],
        updated_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    ebook_chapters: [
      {
        id: "leg-chap-1",
        book_id: BOOK_LEGACY,
        chapter_number: 1,
        sort_order: 0,
        title_ar: "القسم الأول المدمج",
        title_en: "Merged Part 1",
        content_html: "<p>فقرة من المحتوى السابق قبل الترحيل.</p>",
        status: "published",
      },
      {
        id: "leg-chap-2",
        book_id: BOOK_LEGACY,
        chapter_number: 2,
        sort_order: 1,
        title_ar: "القسم الثاني مسودة",
        title_en: "Hidden Draft Part",
        content_html: "<p>مسودة خاصة غير منشورة يجب ألا تدمج للعامة.</p>",
        status: "draft",
      },
    ],
    ebook_ownership: [
      {
        id: "own-alice-b1",
        user_id: USER_A.id,
        book_id: BOOK_1,
        order_id: null,
        grant_type: "purchase",
        status: "active",
        granted_at: "2026-12-01T00:00:00.000Z",
        revoked_at: null,
        revoke_reason: null,
      },
      {
        id: "own-alice-legacy",
        user_id: USER_A.id,
        book_id: BOOK_LEGACY,
        order_id: null,
        grant_type: "purchase",
        status: "active",
        granted_at: "2026-12-01T00:00:00.000Z",
        revoked_at: null,
        revoke_reason: null,
      },
    ],
    orders: [],
    order_items: [],
    ebook_payment_events: [],
    user_library: [],
    reading_progress: [],
    reading_sessions: [],
    reader_preferences: [],
  };
}

function createMockSupabase(db: InMemoryDB) {
  const tokenMap: Record<string, any> = {
    "token-alice": { id: USER_A.id, email: USER_A.email, user_metadata: { full_name: USER_A.full_name } },
    "token-bob": { id: USER_B.id, email: USER_B.email, user_metadata: { full_name: USER_B.full_name } },
    "token-admin": { id: ADMIN_U.id, email: ADMIN_U.email, user_metadata: { full_name: ADMIN_U.full_name } },
  };

  class QueryBuilder {
    private table: keyof InMemoryDB;
    private filters: ((row: any) => boolean)[] = [];
    private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    private payload: any = null;
    private onConflict: string | null = null;
    private orderList: { col: string; asc: boolean }[] = [];

    constructor(table: keyof InMemoryDB) {
      this.table = table;
    }

    select(_cols?: string) {
      return this;
    }
    insert(data: any) {
      this.mode = "insert";
      this.payload = data;
      return this;
    }
    update(data: any) {
      this.mode = "update";
      this.payload = data;
      return this;
    }
    upsert(data: any, opts?: { onConflict?: string }) {
      this.mode = "upsert";
      this.payload = data;
      this.onConflict = opts?.onConflict || null;
      return this;
    }
    delete() {
      this.mode = "delete";
      return this;
    }
    eq(col: string, val: any) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    ilike(col: string, val: string) {
      this.filters.push((r) => String(r[col] || "").toLowerCase() === String(val || "").toLowerCase());
      return this;
    }
    in(col: string, vals: any[]) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }
    is(col: string, val: any) {
      this.filters.push((r) => (r[col] ?? null) === val);
      return this;
    }
    order(col: string, opts?: { ascending?: boolean }) {
      this.orderList.push({ col, asc: opts?.ascending !== false });
      return this;
    }
    private execute(singleMode: "many" | "maybeSingle" | "single") {
      const rows = db[this.table] as any[];

      if (this.mode === "select") {
        let out = rows.filter((r) => this.filters.every((fn) => fn(r))).map((r) => ({ ...r }));
        if (this.table === "orders") {
          out = out.map((o) => ({ ...o, order_items: db.order_items.filter((oi) => oi.order_id === o.id) }));
        }
        if (this.table === "ebook_ownership") {
          out = out.map((ow) => ({
            ...ow,
            books: db.books.find((b) => b.id === ow.book_id) || null,
            profiles: db.profiles.find((p) => p.id === ow.user_id) || null,
          }));
        }
        for (const o of [...this.orderList].reverse()) {
          out.sort((a, b) => {
            if (a[o.col] === b[o.col]) return 0;
            return (a[o.col] > b[o.col] ? 1 : -1) * (o.asc ? 1 : -1);
          });
        }
        if (singleMode === "many") return { data: out, error: null };
        if (singleMode === "maybeSingle") return { data: out[0] || null, error: null };
        return out[0] ? { data: out[0], error: null } : { data: null, error: { message: "Not found" } };
      }

      if (this.mode === "insert") {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload];
        const inserted = list.map((item) => {
          const rec = { id: item.id || crypto.randomUUID(), created_at: new Date().toISOString(), ...item };
          rows.push(rec);
          return { ...rec };
        });
        return singleMode === "many"
          ? { data: inserted, error: null }
          : { data: inserted[0], error: null };
      }

      if (this.mode === "upsert") {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload];
        const conflictCols = (this.onConflict || "id").split(",").map((s) => s.trim());
        const out: any[] = [];
        for (const item of list) {
          const idx = rows.findIndex((r) => conflictCols.every((c) => r[c] === item[c]));
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
            out.push({ ...rows[idx] });
          } else {
            const rec = { id: item.id || crypto.randomUUID(), created_at: new Date().toISOString(), ...item };
            rows.push(rec);
            out.push({ ...rec });
          }
        }
        return singleMode === "many" ? { data: out, error: null } : { data: out[0], error: null };
      }

      if (this.mode === "update") {
        const updated: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (this.filters.every((fn) => fn(rows[i]))) {
            rows[i] = { ...rows[i], ...this.payload };
            updated.push({ ...rows[i] });
          }
        }
        return singleMode === "many"
          ? { data: updated, error: null }
          : { data: updated[0] || null, error: null };
      }

      if (this.mode === "delete") {
        for (let i = rows.length - 1; i >= 0; i--) {
          if (this.filters.every((fn) => fn(rows[i]))) {
            rows.splice(i, 1);
          }
        }
        return { data: [], error: null };
      }

      return { data: [], error: null };
    }

    maybeSingle() {
      return Promise.resolve(this.execute("maybeSingle"));
    }
    single() {
      return Promise.resolve(this.execute("single"));
    }
    then(resolve: any, reject: any) {
      return Promise.resolve(this.execute("many")).then(resolve, reject);
    }
  }

  return {
    auth: {
      getUser: async (token: string) => {
        const u = tokenMap[token];
        if (!u) return { data: { user: null }, error: { message: "Invalid JWT" } };
        return { data: { user: u }, error: null };
      },
    },
    from: (table: keyof InMemoryDB) => new QueryBuilder(table),
  } as any;
}

describe("Dar Al-Rehab Single-Document Ebook Security, Access Control & Reader Suite", () => {
  let db: InMemoryDB;
  let server: ReturnType<typeof app.listen>;
  let baseUrl = "";

  before(async () => {
    process.env.PAYMOB_HMAC_SECRET = "test_paymob_hmac_secret";
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    setSupabaseAdminForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    db = createInitialDB();
    setSupabaseAdminForTests(createMockSupabase(db));
  });

  it("rejects unauthenticated requests to customer library and protected document endpoints", async () => {
    const r1 = await fetch(`${baseUrl}/api/ebooks/library`);
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`);
    assert.equal(r2.status, 401);
  });

  it("blocks a logged-in customer who has NOT purchased the ebook (403)", async () => {
    const r1 = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(r1.status, 403);

    const r2 = await fetch(`${baseUrl}/api/ebooks/${BOOK_2}/document`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(r2.status, 403);
  });

  it("delivers sanitized single document with watermark and strict no-store headers to verified owner", async () => {
    const res = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    assert.equal(res.headers.get("pragma"), "no-cache");

    const data: any = await res.json();
    assert.equal(data.book.id, BOOK_1);
    assert.equal(data.watermark.customerRef, "DR-AAAA0000");
    assert.match(data.watermark.emailMasked, /^ali\*\*\*@example\.com$/);
    assert.equal(data.document.content_version, 2);
    assert.equal(data.document.direction, "rtl");
    assert.match(data.document.content_html, /نص المخطوطة السري/);
    assert.doesNotMatch(data.document.content_html, /<script>/);
  });

  it("blocks draft/unpublished single documents for customers even if ownership exists, allowing only admin preview", async () => {
    db.ebook_ownership.push({
      id: "own-alice-unpub",
      user_id: USER_A.id,
      book_id: BOOK_UNPUB,
      status: "active",
      revoked_at: null,
    });

    const userAttempt = await fetch(`${baseUrl}/api/ebooks/${BOOK_UNPUB}/document`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(userAttempt.status, 403);

    const userPreviewAttempt = await fetch(`${baseUrl}/api/ebooks/${BOOK_UNPUB}/document?preview=1`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(userPreviewAttempt.status, 403);

    const adminPreview = await fetch(`${baseUrl}/api/ebooks/${BOOK_UNPUB}/document?preview=1`, {
      headers: { Authorization: "Bearer token-admin" },
    });
    assert.equal(adminPreview.status, 200);
    const body: any = await adminPreview.json();
    assert.equal(body.isPreview, true);
    assert.match(body.document.content_html, /محتوى مسودة سرية/);
  });

  it("safely merges legacy published chapters into a single document on demand without losing data", async () => {
    const res = await fetch(`${baseUrl}/api/ebooks/${BOOK_LEGACY}/document`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(res.status, 200);
    const body: any = await res.json();
    assert.match(body.document.content_html, /القسم الأول المدمج/);
    assert.match(body.document.content_html, /فقرة من المحتوى السابق قبل الترحيل/);
    // Draft legacy chapters must NOT leak into customer document
    assert.doesNotMatch(body.document.content_html, /مسودة خاصة غير منشورة/);
    // Legacy chapters remain preserved without leaking draft content to customers
    assert.equal(db.ebook_chapters.length, 2);
  });

  it("restricts admin single-document endpoints strictly to admins", async () => {
    const userRes = await fetch(`${baseUrl}/api/admin/ebooks/${BOOK_1}`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(userRes.status, 403);

    const adminSave = await fetch(`${baseUrl}/api/admin/ebooks/${BOOK_1}/document`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-admin",
      },
      body: JSON.stringify({
        content_html:
          '<h1>الكتاب الكامل</h1><p>نص منقح مع صورة</p><img src="https://cdn.example.com/scene.png" alt="Scene" /><script>bad()</script>',
        direction: "rtl",
        status: "published",
      }),
    });
    assert.equal(adminSave.status, 200);
    const savedBody: any = await adminSave.json();
    assert.equal(savedBody.document.content_version, 3);
    assert.deepEqual(savedBody.document.embedded_images, ["https://cdn.example.com/scene.png"]);
    assert.doesNotMatch(savedBody.document.content_html, /<script>/);
  });

  it("prevents client price tampering on order creation and grants ownership idempotently on valid Paymob webhook", async () => {
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-bob",
      },
      body: JSON.stringify({
        userId: USER_A.id, // ignored: server uses verified token BOB
        paymentMethod: "paymob",
        shippingAddress: "123 Nile St, Cairo",
        phone: "01000000000",
        items: [{ bookId: BOOK_1, format: "both", quantity: 1, price: 1 }],
      }),
    });
    assert.equal(createRes.status, 201);
    const orderData: any = await createRes.json();
    assert.equal(orderData.order.total_amount, 320); // 320 bundle_price overrides client's 1
    assert.equal(orderData.order.user_id, USER_B.id);

    const beforePurchase = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(beforePurchase.status, 403);

    const obj: any = {
      id: 998877,
      pending: false,
      amount_cents: 32000,
      success: true,
      is_auth: false,
      is_capture: false,
      is_standalone_payment: true,
      is_voided: false,
      is_refunded: false,
      is_3d_secure: true,
      integration_id: 12345,
      profile_id: 67890,
      has_parent_transaction: false,
      order: { id: 555666, merchant_order_id: orderData.order.id },
      created_at: "2026-12-01T10:00:00Z",
      transaction_processed_callback_responses: [],
      currency: "EGP",
      source_data: { pan: "2346", sub_type: "MasterCard", type: "card" },
      error_occured: false,
      owner: 111,
    };

    const hmacKeys = [
      "amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction",
      "id", "integration_id", "is_3d_secure", "is_auth", "is_capture", "is_refunded",
      "is_standalone_payment", "is_voided", "order.id", "owner", "pending",
      "source_data.pan", "source_data.sub_type", "source_data.type", "success",
    ];
    const concat = hmacKeys
      .map((k) => {
        const parts = k.split(".");
        let v: any = obj;
        for (const p of parts) v = v?.[p];
        return v === undefined || v === null ? "" : String(v);
      })
      .join("");
    const hmac = crypto.createHmac("sha512", "test_paymob_hmac_secret").update(concat).digest("hex");

    const forgedHook = await fetch(`${baseUrl}/api/paymob/webhook?hmac=deadbeef`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj }),
    });
    assert.equal(forgedHook.status, 401);
    assert.equal(verifyPaymobHmac({ obj }, hmac), true);

    const validHook = await fetch(`${baseUrl}/api/paymob/webhook?hmac=${hmac}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj }),
    });
    assert.equal(validHook.status, 200);

    // Repeat webhook is idempotent (only 1 ownership row)
    await fetch(`${baseUrl}/api/paymob/webhook?hmac=${hmac}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj }),
    });
    const bobOwnerships = db.ebook_ownership.filter((o) => o.user_id === USER_B.id && o.book_id === BOOK_1);
    assert.equal(bobOwnerships.length, 1);

    const afterPurchase = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(afterPurchase.status, 200);

    // Admin revokes Bob's access -> immediate 403
    const revokeRes = await fetch(`${baseUrl}/api/admin/ebooks/${BOOK_1}/access/revoke`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-admin",
      },
      body: JSON.stringify({ userId: USER_B.id, reason: "Refunded" }),
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(afterRevoke.status, 403);
  });

  it("persists content-based reading position (charOffset & blockIndex) across progress updates", async () => {
    const save1 = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/progress`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token-alice",
      },
      body: JSON.stringify({
        blockIndex: 4,
        charOffset: 540,
        totalBlocks: 20,
        contentVersion: 2,
        pageIndex: 3,
        totalPages: 12,
        scrollRatio: 0.28,
        progressPercent: 25,
        startNewSession: true,
        durationDeltaSeconds: 45,
      }),
    });
    assert.equal(save1.status, 200);
    const body1: any = await save1.json();
    assert.equal(body1.progress.char_offset, 540);
    assert.equal(body1.progress.block_index, 4);
    assert.equal(body1.progress.content_version, 2);
    assert.equal(body1.progress.total_sessions, 1);
    assert.ok(body1.sessionId);

    // Subsequent read returns saved position
    const docRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/document`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    const docBody: any = await docRes.json();
    assert.equal(docBody.progress.char_offset, 540);
    assert.equal(docBody.progress.block_index, 4);
  });

  it("sanitizes XSS vectors, extracts embedded images safely, splits oversized blocks at word boundaries, and restores page positions across repagination", () => {
    const dirty =
      '<h1 onclick="steal()">عنوان</h1><p>نص عربي <a href="javascript:alert(1)">رابط</a></p><img src="https://cdn.example.com/a.jpg" onerror="evil()" /><img src="javascript:alert(2)" />';
    const clean = sanitizeEbookHTML(dirty);
    assert.doesNotMatch(clean, /onclick/i);
    assert.doesNotMatch(clean, /onerror/i);
    assert.doesNotMatch(clean, /javascript:/i);
    assert.match(clean, /<h1>عنوان<\/h1>/);
    assert.deepEqual(extractEmbeddedImageUrls(clean), ["https://cdn.example.com/a.jpg"]);
    assert.equal(countWords("<p>Hello world دار الرحاب</p>"), 4);

    // Oversized block splits cleanly without cutting words
    const longWords = Array.from({ length: 300 }, (_, i) => `كلمة${i}`).join(" ");
    const blocks = extractDocumentBlocks(`<p>${longWords}</p>`);
    assert.equal(blocks.length, 1);
    const splitParts = splitBlockByWords({ ...blocks[0], isSplittableText: true }, 120);
    assert.equal(splitParts.length, 3);
    assert.match(splitParts[0].plainText, /^كلمة0 /);
    assert.match(splitParts[2].plainText, /كلمة299$/);

    // Position restoration across repaginated layouts (charOffset = 450 jumps to matching page)
    const pages: PaginatedPage[] = [
      { pageIndex: 0, blocks: [], startBlockIndex: 0, endBlockIndex: 2, startCharOffset: 0, endCharOffset: 250 },
      { pageIndex: 1, blocks: [], startBlockIndex: 3, endBlockIndex: 5, startCharOffset: 250, endCharOffset: 600 },
      { pageIndex: 2, blocks: [], startBlockIndex: 6, endBlockIndex: 8, startCharOffset: 600, endCharOffset: 950 },
    ];
    assert.equal(findPageForPosition(pages, 450, 0), 1);
    assert.equal(findPageForPosition(pages, 750, 0), 2);
    assert.equal(findPageForPosition(pages, 0, 4), 1);
  });
});
