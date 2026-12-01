import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import app from "../src/app";
import { setSupabaseAdminForTests } from "../src/lib/supabaseAdmin";
import { sanitizeChapterHTML, countWords } from "../src/lib/htmlSanitizer";
import { verifyPaymobHmac } from "../src/routes/paymob";
import { parseBulkManuscript } from "../../clickers/src/lib/ebookUtils";

const BOOK_1 = "11111111-1111-4111-8111-111111111111";
const BOOK_2 = "22222222-2222-4222-8222-222222222222";
const BOOK_UNPUB = "33333333-3333-4333-8333-333333333333";

const CHAP_1_PUB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const CHAP_1_DRAFT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const CHAP_2_PUB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

const USER_A = { id: "aaaa0000-0000-4000-8000-000000000001", email: "alice@example.com", role: "user", full_name: "Alice Reader" };
const USER_B = { id: "bbbb0000-0000-4000-8000-000000000002", email: "bob@example.com", role: "user", full_name: "Bob Reader" };
const ADMIN_U = { id: "cccc0000-0000-4000-8000-000000000003", email: "darel.rehab3@gmail.com", role: "admin", full_name: "Admin User" };

interface InMemoryDB {
  profiles: any[];
  books: any[];
  ebook_editions: any[];
  ebook_chapters: any[];
  ebook_sections: any[];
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
        authors: { id: "auth1", name_ar: "أحمد الكاتب", name_en: "Ahmed Author" },
      },
      {
        id: BOOK_2,
        title_ar: "كتاب الثاني",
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
        authors: null,
      },
    ],
    ebook_editions: [
      { id: "ed1", book_id: BOOK_1, is_enabled: true, price: 120, bundle_price: 320, status: "published", language: "ar", default_direction: "rtl", total_words: 120, estimated_read_minutes: 1 },
      { id: "ed2", book_id: BOOK_2, is_enabled: true, price: 90, bundle_price: null, status: "published", language: "en", default_direction: "ltr", total_words: 80, estimated_read_minutes: 1 },
      { id: "ed3", book_id: BOOK_UNPUB, is_enabled: true, price: 100, bundle_price: null, status: "draft", language: "ar", default_direction: "rtl", total_words: 50, estimated_read_minutes: 1 },
    ],
    ebook_chapters: [
      {
        id: CHAP_1_PUB,
        book_id: BOOK_1,
        chapter_number: 1,
        sort_order: 0,
        title_ar: "الفصل الأول",
        title_en: "Chapter 1",
        content_html: "<p>نص الفصل الأول السري المحمي للمشترين فقط.</p><script>alert(1)</script>",
        content_text: "نص الفصل الأول السري المحمي للمشترين فقط.",
        direction: "rtl",
        word_count: 8,
        status: "published",
      },
      {
        id: CHAP_1_DRAFT,
        book_id: BOOK_1,
        chapter_number: 2,
        sort_order: 1,
        title_ar: "الفصل الثاني مسودة",
        title_en: "Draft Chapter 2",
        content_html: "<p>محتوى مسودة سرية لا يجب أن يظهر للعملاء.</p>",
        content_text: "محتوى مسودة سرية",
        direction: "rtl",
        word_count: 6,
        status: "draft",
      },
      {
        id: CHAP_2_PUB,
        book_id: BOOK_2,
        chapter_number: 1,
        sort_order: 0,
        title_ar: "فصل الكتاب الثاني",
        title_en: "Book 2 Chapter 1",
        content_html: "<p>Secret text belonging exclusively to Book 2.</p>",
        content_text: "Secret text belonging exclusively to Book 2.",
        direction: "ltr",
        word_count: 7,
        status: "published",
      },
    ],
    ebook_sections: [],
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

    private selectedCols: string[] | null = null;

    constructor(table: keyof InMemoryDB) {
      this.table = table;
    }

    select(cols?: string) {
      if (cols && cols.trim() !== "*" && !cols.includes("(")) {
        this.selectedCols = cols.split(",").map((c) => c.trim()).filter(Boolean);
      }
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

describe("Dar Al-Rehab Ebook Security, Access Control & Marketplace Suite", () => {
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

  it("rejects unauthenticated access to protected ebook routes with 401", async () => {
    const r1 = await fetch(`${baseUrl}/api/ebooks/library`);
    const r2 = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/manifest`);
    const r3 = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_1_PUB}`);
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 401);
  });

  it("blocks accessing an unpurchased ebook or another user's ebook (403)", async () => {
    // Bob does NOT own Book 1 (Alice owns it)
    const manifestRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/manifest`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(manifestRes.status, 403);

    const chapRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_1_PUB}`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(chapRes.status, 403);
    const bodyText = await chapRes.text();
    assert.ok(!bodyText.includes("نص الفصل الأول السري"));
  });

  it("serves purchased chapter content cleanly to owner with sanitized HTML & no-store headers", async () => {
    // Manifest must NOT contain chapter content_html
    const manifestRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/manifest`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(manifestRes.status, 200);
    const manifest = await manifestRes.json();
    assert.equal(manifest.chapters.length, 1); // Only published chapter listed; draft hidden!
    assert.equal(manifest.chapters[0].id, CHAP_1_PUB);
    assert.equal((manifest.chapters[0] as any).content_html, undefined);
    assert.ok(manifest.watermark.customerRef.startsWith("DR-"));

    // Chapter endpoint serves sanitized HTML and sets private no-store cache headers
    const chapRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_1_PUB}`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(chapRes.status, 200);
    assert.match(chapRes.headers.get("cache-control") || "", /no-store/);
    assert.match(chapRes.headers.get("cache-control") || "", /private/);
    const chapJson = await chapRes.json();
    assert.ok(chapJson.chapter.content_html.includes("نص الفصل الأول"));
    assert.ok(!chapJson.chapter.content_html.includes("<script>"));
  });

  it("prevents access to unpublished chapters & unpublished editions even for buyers", async () => {
    const draftRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_1_DRAFT}`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(draftRes.status, 404);

    // Even if Alice grants/buys an unpublished edition, regular customer cannot access it
    db.ebook_ownership.push({
      id: "own-alice-unpub",
      user_id: USER_A.id,
      book_id: BOOK_UNPUB,
      status: "active",
      revoked_at: null,
    });
    const unpubRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_UNPUB}/manifest`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(unpubRes.status, 403);
  });

  it("prevents cross-book chapter ID and book ID enumeration/tampering", async () => {
    // Alice owns BOOK_1, tries fetching CHAP_2_PUB (from BOOK_2) under BOOK_1 URL
    const mismatchRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_2_PUB}`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(mismatchRes.status, 404);

    // Invalid UUIDs return 404 cleanly
    const badUuidRes = await fetch(`${baseUrl}/api/ebooks/not-a-uuid/manifest`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(badUuidRes.status, 404);
  });

  it("immediately blocks reader access when admin revokes ownership", async () => {
    const revokeRes = await fetch(`${baseUrl}/api/admin/ebooks/${BOOK_1}/access/revoke`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-admin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: USER_A.id, reason: "Chargeback" }),
    });
    assert.equal(revokeRes.status, 200);

    const chapRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/chapters/${CHAP_1_PUB}`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    assert.equal(chapRes.status, 403);
  });

  it("forbids non-admin users from accessing admin ebook routes or preview mode", async () => {
    const adminRes = await fetch(`${baseUrl}/api/admin/ebooks/${BOOK_1}`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(adminRes.status, 403);

    // Non-admin passing ?preview=1 cannot bypass publication/ownership checks
    const previewRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_UNPUB}/manifest?preview=1`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(previewRes.status, 403);
  });

  it("ignores client pricing tampering, prevents duplicate tx replay, and grants ownership ONLY after verified payment", async () => {
    // 1. Bob places an ebook order for BOOK_2 (official ebook_price = 90)
    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { Authorization: "Bearer token-bob", "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ bookId: BOOK_2, format: "ebook", quantity: 5 }],
        paymentMethod: "instapay",
        transactionId: "INSTA-999888",
        phone: "01000000000",
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(Number(created.order.total_amount), 90); // Quantity locked to 1, price authoritative 90!
    assert.equal(created.order.status, "pending");

    // Bob MUST NOT have access while payment is pending
    const beforePay = await fetch(`${baseUrl}/api/ebooks/${BOOK_2}/manifest`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(beforePay.status, 403);

    // Duplicate transactionId replay must be rejected with 409
    const replayTxRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { Authorization: "Bearer token-bob", "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ bookId: BOOK_1, format: "ebook", quantity: 1 }],
        paymentMethod: "instapay",
        transactionId: "INSTA-999888",
      }),
    });
    assert.equal(replayTxRes.status, 409);

    // 2. Failed Paymob webhook must NOT grant ownership
    const failObj = {
      id: 777001,
      success: false,
      amount_cents: 9000,
      created_at: "2026-12-01T12:00:00Z",
      currency: "EGP",
      error_occured: true,
      has_parent_transaction: false,
      integration_id: 1,
      is_3d_secure: true,
      is_auth: false,
      is_capture: false,
      is_refunded: false,
      is_standalone_payment: true,
      is_voided: false,
      owner: 1,
      pending: false,
      order: { id: 1001, merchant_order_id: created.order.id },
      source_data: { pan: "1234", sub_type: "MasterCard", type: "card" },
    };
    const makeSig = (obj: any) => {
      const s = [
        obj.amount_cents, obj.created_at, obj.currency, obj.error_occured, obj.has_parent_transaction,
        obj.id, obj.integration_id, obj.is_3d_secure, obj.is_auth, obj.is_capture, obj.is_refunded,
        obj.is_standalone_payment, obj.is_voided, obj.order?.id, obj.owner, obj.pending,
        obj.source_data?.pan, obj.source_data?.sub_type, obj.source_data?.type, obj.success,
      ].join("");
      return crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET!).update(s).digest("hex");
    };

    // Invalid HMAC rejected with 401
    const badHmacRes = await fetch(`${baseUrl}/api/paymob/webhook?hmac=bad_sig`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj: failObj }),
    });
    assert.equal(badHmacRes.status, 401);

    // Valid failed payment does not unlock ebook
    const failRes = await fetch(`${baseUrl}/api/paymob/webhook?hmac=${makeSig(failObj)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj: failObj }),
    });
    assert.equal(failRes.status, 200);
    const stillForbidden = await fetch(`${baseUrl}/api/ebooks/${BOOK_2}/manifest`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(stillForbidden.status, 403);

    // 3. Successful verified Paymob webhook grants ownership atomically + idempotency blocks duplicate replay
    const successObj = { ...failObj, id: 777002, success: true, error_occured: false };
    const okSig = makeSig(successObj);
    const okRes = await fetch(`${baseUrl}/api/paymob/webhook?hmac=${okSig}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj: successObj }),
    });
    assert.equal(okRes.status, 200);

    // Replay same webhook -> idempotently acknowledged as duplicate without duplicating ownership
    const replayOk = await fetch(`${baseUrl}/api/paymob/webhook?hmac=${okSig}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "TRANSACTION", obj: successObj }),
    });
    const replayJson = await replayOk.json();
    assert.equal(replayJson.duplicate, true);
    assert.equal(db.ebook_ownership.filter((o) => o.user_id === USER_B.id && o.book_id === BOOK_2).length, 1);

    // Now Bob CAN read Book 2!
    const bobRead = await fetch(`${baseUrl}/api/ebooks/${BOOK_2}/chapters/${CHAP_2_PUB}`, {
      headers: { Authorization: "Bearer token-bob" },
    });
    assert.equal(bobRead.status, 200);
  });

  it("saves & restores reading progress and records reading session duration", async () => {
    const saveRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/progress`, {
      method: "POST",
      headers: { Authorization: "Bearer token-alice", "Content-Type": "application/json" },
      body: JSON.stringify({
        chapterId: CHAP_1_PUB,
        chapterNumber: 1,
        pageIndex: 2,
        totalPagesInChapter: 5,
        scrollRatio: 0.6,
        progressPercent: 60,
        durationDeltaSeconds: 30,
        startNewSession: true,
      }),
    });
    assert.equal(saveRes.status, 200);
    const saved = await saveRes.json();
    assert.ok(saved.sessionId);
    assert.equal(saved.progress.page_index, 2);

    const manifestRes = await fetch(`${baseUrl}/api/ebooks/${BOOK_1}/manifest`, {
      headers: { Authorization: "Bearer token-alice" },
    });
    const manifest = await manifestRes.json();
    assert.equal(manifest.progress.page_index, 2);
    assert.equal(manifest.progress.progress_percent, 60);
  });

  it("splits bulk pasted manuscripts by Arabic and English chapter headings and sanitizes HTML", () => {
    const manuscript = `
الفصل الأول: بداية الطريق
في صباح هادئ بدأت الحكاية.

الفصل الثاني: العبور
عبر المسافر النهر الطويل.
    `.trim();

    const chapters = parseBulkManuscript(manuscript);
    assert.equal(chapters.length, 2);
    assert.equal(chapters[0].title_ar, "الفصل الأول: بداية الطريق");
    assert.equal(chapters[0].direction, "rtl");
    assert.equal(chapters[1].title_ar, "الفصل الثاني: العبور");

    const enManuscript = `
Chapter 1: Dawn
Light broke across the valley.

Chapter 2: Dusk
Shadows fell slowly.
    `.trim();
    const enChapters = parseBulkManuscript(enManuscript);
    assert.equal(enChapters.length, 2);
    assert.equal(enChapters[0].direction, "ltr");
    assert.equal(enChapters[0].title_en, "Chapter 1: Dawn");

    const cleaned = sanitizeChapterHTML('<p onclick="steal()">Hello</p><script>evil()</script><a href="javascript:alert(1)">Link</a>');
    assert.ok(!cleaned.includes("<script>"));
    assert.ok(!cleaned.includes("onclick"));
    assert.ok(!cleaned.includes("javascript:"));
    assert.equal(countWords("<p>واحد اثنان ثلاثة</p>"), 3);
    assert.equal(verifyPaymobHmac({ obj: {} }, "abc", "secret"), false);
  });
});
