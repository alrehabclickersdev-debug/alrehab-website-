import { Router, Request, Response } from "express";
import crypto from "crypto";
import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { fulfillOrRevokeOrder } from "../lib/ebookAccess";
import { isValidUuid } from "../lib/htmlSanitizer";
import { monitor } from "../lib/monitor";

const router = Router();

const PaymobPayloadSchema = z.object({
  type: z.string(),
  obj: z.object({
    id: z.number(),
    success: z.boolean(),
    amount_cents: z.number().optional(),
    created_at: z.string().optional(),
    currency: z.string().optional(),
    error_occured: z.boolean().optional(),
    has_parent_transaction: z.boolean().optional(),
    integration_id: z.number().optional(),
    is_3d_secure: z.boolean().optional(),
    is_auth: z.boolean().optional(),
    is_capture: z.boolean().optional(),
    is_refunded: z.boolean().optional(),
    is_standalone_payment: z.boolean().optional(),
    is_voided: z.boolean().optional(),
    owner: z.number().optional(),
    pending: z.boolean().optional(),
    order: z.object({
      id: z.number().optional(),
      merchant_order_id: z.string(),
    }),
    source_data: z
      .object({
        pan: z.string().optional(),
        sub_type: z.string().optional(),
        type: z.string().optional(),
      })
      .optional(),
  }),
});

/**
 * Timing-safe Paymob HMAC-SHA512 signature validator.
 */
export function verifyPaymobHmac(reqBody: any, signature: string, secret?: string): boolean {
  const activeSecret = secret ?? process.env.PAYMOB_HMAC_SECRET ?? "";
  if (!activeSecret || !reqBody || !reqBody.obj || typeof signature !== "string") return false;

  const obj = reqBody.obj;
  const connectedString = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    obj.order?.id,
    obj.owner,
    obj.pending,
    obj.source_data?.pan,
    obj.source_data?.sub_type,
    obj.source_data?.type,
    obj.success,
  ].join("");

  const hmac = crypto.createHmac("sha512", activeSecret);
  hmac.update(connectedString);
  const calculatedSignature = hmac.digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const calcBuf = Buffer.from(calculatedSignature, "utf8");
  if (sigBuf.length !== calcBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, calcBuf);
}

router.post("/webhook", async (req: Request, res: Response): Promise<any> => {
  const { hmac: hmacSignature } = req.query;
  const payload = req.body;

  // 1. Strict HMAC signature verification
  if (!hmacSignature || typeof hmacSignature !== "string" || !verifyPaymobHmac(payload, hmacSignature)) {
    monitor.error("Invalid HMAC signature — possible spoofing attempt", "PaymobWebhook", { ip: req.ip });
    return res.status(401).json({ error: "Invalid signature" });
  }

  // 2. Payload validation
  const validation = PaymobPayloadSchema.safeParse(payload);
  if (!validation.success) {
    monitor.warn("Malformed Paymob payload received", "PaymobWebhook", { errors: validation.error.format() });
    return res.status(400).json({ error: "Invalid payload format" });
  }

  const obj = validation.data.obj;
  const orderId = obj.order.merchant_order_id;
  if (!isValidUuid(orderId)) {
    return res.status(400).json({ error: "Invalid merchant_order_id" });
  }

  const externalTxId = `paymob_${obj.id}_${obj.is_refunded ? "refund" : obj.is_voided ? "void" : obj.success ? "success" : "fail"}`;

  try {
    const supabase = getSupabaseAdmin();

    // 3. Idempotency check: prevent replay of already processed webhook events
    const { data: existingEvent } = await supabase
      .from("ebook_payment_events")
      .select("id")
      .eq("provider", "paymob")
      .eq("external_tx_id", externalTxId)
      .maybeSingle();

    if (existingEvent) {
      return res.status(200).json({ ok: true, duplicate: true });
    }

    // 4. Verify order exists and amount matches if succeeded
    const { data: order } = await supabase
      .from("orders")
      .select("id, total_amount, payment_status")
      .eq("id", orderId)
      .maybeSingle();

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    if (obj.success && typeof obj.amount_cents === "number") {
      const expectedCents = Math.round(Number(order.total_amount) * 100);
      if (obj.amount_cents < expectedCents) {
        monitor.error("Paymob amount mismatch", "PaymobWebhook", {
          orderId,
          expectedCents,
          receivedCents: obj.amount_cents,
        });
        return res.status(400).json({ error: "Payment amount mismatch" });
      }
    }

    // 5. Record idempotency event before fulfillment
    const eventStatus = obj.is_refunded || obj.is_voided ? "refunded" : obj.success ? "verified" : "failed";
    await supabase.from("ebook_payment_events").insert({
      provider: "paymob",
      external_tx_id: externalTxId,
      order_id: orderId,
      event_status: eventStatus,
      payload: validation.data,
    });

    // 6. Fulfill or revoke based on verified outcome
    if (obj.is_refunded || obj.is_voided) {
      await fulfillOrRevokeOrder(supabase, orderId, "refunded", undefined, String(obj.id));
    } else if (obj.success && !obj.pending && !obj.error_occured) {
      await fulfillOrRevokeOrder(supabase, orderId, "paid", undefined, String(obj.id));
    } else if (!obj.success || obj.error_occured) {
      await fulfillOrRevokeOrder(supabase, orderId, "cancelled", undefined, String(obj.id));
    }

    return res.status(200).json({ ok: true, status: eventStatus });
  } catch (err: any) {
    monitor.error("Paymob webhook processing error", "PaymobWebhook", { error: err?.message, orderId });
    return res.status(500).json({ error: "Webhook processing error" });
  }
});

export default router;
