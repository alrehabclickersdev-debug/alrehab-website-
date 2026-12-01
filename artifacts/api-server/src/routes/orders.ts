import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { requireAuth, requireAdmin } from "../middleware/auth";
import { checkoutLimiter, standardLimiter } from "../middleware/rateLimiter";
import { fulfillOrRevokeOrder } from "../lib/ebookAccess";
import { isValidUuid } from "../lib/htmlSanitizer";
import { logger } from "../lib/logger";

const router = Router();

const CreateOrderSchema = z.object({
  items: z
    .array(
      z.object({
        bookId: z.string().uuid(),
        format: z.enum(["physical", "ebook", "both"]),
        quantity: z.number().int().min(1).max(50).default(1),
      })
    )
    .min(1)
    .max(50),
  paymentMethod: z.enum(["instapay", "vodafone_cash", "paymob", "bank_transfer"]).default("instapay"),
  shippingAddress: z.string().max(1000).optional().default(""),
  transactionId: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  notes: z.string().max(1000).optional(),
});

/**
 * POST /api/orders
 * Authoritative server-side order creation:
 * - Never trusts frontend prices or totals
 * - Validates format availability (physical vs ebook vs both) per book
 * - Prevents duplicate transaction_id replay
 * - Prevents purchasing an ebook the customer already actively owns
 * - Leaves status = 'pending' until payment is verified by webhook or admin
 */
router.post("/", requireAuth, checkoutLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = CreateOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid order data", details: parsed.error.flatten() });
    }

    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();
    const { items, paymentMethod, shippingAddress, transactionId, phone, notes } = parsed.data;

    // 1. Check shipping address requirement if any item includes physical book
    const hasPhysical = items.some((i) => i.format === "physical" || i.format === "both");
    if (hasPhysical && !shippingAddress.trim()) {
      return res.status(400).json({ error: "Shipping address is required for physical books" });
    }

    // 2. Check duplicate transactionId replay for wallet/manual transfers
    const normalizedTxId = transactionId?.trim() || null;
    if (normalizedTxId) {
      const { data: existingTx } = await supabase
        .from("orders")
        .select("id")
        .ilike("transaction_id", normalizedTxId)
        .maybeSingle();

      if (existingTx) {
        return res.status(409).json({
          error: "This transfer reference number has already been submitted for another order",
        });
      }
    }

    // 3. Fetch authoritative book & ebook_edition records from database
    const bookIds = Array.from(new Set(items.map((i) => i.bookId)));
    const [booksRes, editionsRes, ownershipRes] = await Promise.all([
      supabase
        .from("books")
        .select("id, title_ar, title_en, price, physical_available, ebook_available, ebook_price, bundle_price, ebook_status, format, status")
        .in("id", bookIds),
      supabase
        .from("ebook_editions")
        .select("book_id, is_enabled, price, bundle_price, status")
        .in("book_id", bookIds),
      supabase
        .from("ebook_ownership")
        .select("book_id, status, revoked_at")
        .eq("user_id", authUser.id)
        .eq("status", "active")
        .is("revoked_at", null)
        .in("book_id", bookIds),
    ]);

    if (booksRes.error) throw booksRes.error;
    const bookMap = new Map<string, any>((booksRes.data || []).map((b: any) => [b.id, b]));
    const editionMap = new Map<string, any>((editionsRes.data || []).map((e: any) => [e.book_id, e]));
    const ownedBookIds = new Set<string>((ownershipRes.data || []).map((o: any) => o.book_id));

    let serverTotal = 0;
    const verifiedOrderItems: { book_id: string; format: string; quantity: number; unit_price: number }[] = [];

    for (const item of items) {
      const book = bookMap.get(item.bookId);
      if (!book || book.status !== "published") {
        return res.status(400).json({ error: "One or more requested books are unavailable" });
      }

      const edition = editionMap.get(item.bookId);
      const physicalEnabled = book.physical_available ?? (book.format === "physical" || book.format === "both");
      const ebookEnabled =
        Boolean(book.ebook_available) &&
        (edition ? edition.is_enabled && edition.status === "published" : book.ebook_status === "published");

      const physicalPrice = Number(book.price || 0);
      const ebookPrice = Number(book.ebook_price ?? edition?.price ?? 0);
      const bundlePrice =
        book.bundle_price !== null && book.bundle_price !== undefined
          ? Number(book.bundle_price)
          : edition?.bundle_price !== null && edition?.bundle_price !== undefined
            ? Number(edition.bundle_price)
            : physicalPrice + ebookPrice;

      if (item.format === "physical") {
        if (!physicalEnabled) {
          return res.status(400).json({ error: `Physical edition is unavailable for ${book.title_ar || book.title_en}` });
        }
        serverTotal += physicalPrice * item.quantity;
        verifiedOrderItems.push({
          book_id: book.id,
          format: "physical",
          quantity: item.quantity,
          unit_price: physicalPrice,
        });
      } else if (item.format === "ebook") {
        if (!ebookEnabled) {
          return res.status(400).json({ error: `Ebook edition is unavailable for ${book.title_ar || book.title_en}` });
        }
        if (ownedBookIds.has(book.id)) {
          return res.status(409).json({
            error: `You already own the digital edition of ${book.title_ar || book.title_en}`,
          });
        }
        serverTotal += ebookPrice;
        verifiedOrderItems.push({
          book_id: book.id,
          format: "ebook",
          quantity: 1,
          unit_price: ebookPrice,
        });
      } else if (item.format === "both") {
        if (!physicalEnabled || !ebookEnabled) {
          return res.status(400).json({ error: `Combined bundle is unavailable for ${book.title_ar || book.title_en}` });
        }
        if (ownedBookIds.has(book.id)) {
          return res.status(409).json({
            error: `You already own the digital edition of ${book.title_ar || book.title_en}. Please order the physical copy separately.`,
          });
        }
        serverTotal += bundlePrice * item.quantity;
        verifiedOrderItems.push({
          book_id: book.id,
          format: "both",
          quantity: item.quantity,
          unit_price: bundlePrice,
        });
      }
    }

    // Update customer phone if supplied
    if (phone && phone.trim()) {
      await supabase.from("profiles").update({ phone: phone.trim() }).eq("id", authUser.id);
    }

    // Insert pending order (NEVER grant ownership until payment is verified)
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: authUser.id,
        total_amount: Number(serverTotal.toFixed(2)),
        payment_method: paymentMethod,
        shipping_address: shippingAddress.trim() || (hasPhysical ? "" : "Digital Delivery (My Library)"),
        transaction_id: normalizedTxId,
        notes: notes?.trim() || null,
        status: "pending",
        payment_status: "pending",
      })
      .select()
      .single();

    if (orderErr) throw orderErr;

    const orderItemsPayload = verifiedOrderItems.map((vi) => ({
      ...vi,
      order_id: order.id,
    }));

    const { error: itemsErr } = await supabase.from("order_items").insert(orderItemsPayload);
    if (itemsErr) {
      // Rollback orphan order if items insert fails
      await supabase.from("orders").delete().eq("id", order.id);
      throw itemsErr;
    }

    return res.status(201).json({ order, items: verifiedOrderItems });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Create order failed");
    if (err?.code === "23505") {
      return res.status(409).json({ error: "Duplicate transaction reference detected" });
    }
    return res.status(500).json({ error: err?.message || "Failed to create order" });
  }
});

/**
 * PATCH /api/orders/:orderId/status (Admin Only)
 * Confirms payment -> grants ebook ownership + user_library atomically
 * Cancels/refunds -> revokes ebook ownership atomically
 */
const StatusUpdateSchema = z.object({
  status: z.enum(["pending", "paid", "delivered", "cancelled", "refunded"]),
  providerRef: z.string().max(120).optional(),
});

router.patch("/:orderId/status", requireAuth, requireAdmin, standardLimiter, async (req: Request, res: Response) => {
  try {
    const orderId = String(req.params.orderId || "");
    if (!isValidUuid(orderId)) {
      return res.status(400).json({ error: "Invalid order ID" });
    }

    const parsed = StatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid status value" });
    }

    const authUser = req.authUser!;
    const supabase = getSupabaseAdmin();

    // If verifying payment with a transaction ID, log idempotency event for auditability
    if (parsed.data.status === "paid" && parsed.data.providerRef) {
      const { data: existingEvent } = await supabase
        .from("ebook_payment_events")
        .select("id, order_id")
        .eq("provider", "manual_admin")
        .eq("external_tx_id", parsed.data.providerRef)
        .maybeSingle();

      if (existingEvent && existingEvent.order_id !== orderId) {
        return res.status(409).json({ error: "Payment reference already confirmed on another order" });
      }

      if (!existingEvent) {
        await supabase.from("ebook_payment_events").insert({
          provider: "manual_admin",
          external_tx_id: parsed.data.providerRef,
          order_id: orderId,
          event_status: "verified",
          payload: { verifiedBy: authUser.id },
        });
      }
    }

    const result = await fulfillOrRevokeOrder(
      supabase,
      orderId,
      parsed.data.status,
      authUser.id,
      parsed.data.providerRef
    );

    return res.json({ ok: true, ...result });
  } catch (err: any) {
    logger.error({ error: err?.message }, "Order status update failed");
    return res.status(500).json({ error: err?.message || "Failed to update order status" });
  }
});

export default router;
