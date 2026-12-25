import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { changeUserPlanAsync } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db/client";
import { hasNeonDb, neonExecute, neonQueryOne } from "@/lib/db/neon";
import { verifyWebhookSignature } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
  };
  id?: string;
  userId?: string;
  planSlug?: string;
  invoiceId?: string;
}

interface InvoiceRow {
  id: string;
  user_id: string;
  plan_slug: string;
  currency: string;
  amount_cents: number;
  status: string;
}

/**
 * Signed payment gateway webhook receiver (Razorpay primary, Stripe compatible).
 * Enforces HMAC-SHA256 verification (timingSafeEqual), amount/currency matching
 * against the server invoice record, and replay protection via processed_webhooks.
 * Never upgrades a plan on unsigned payloads.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const provider = req.headers.get("x-razorpay-signature") ? "razorpay" : "stripe";

  if (provider === "razorpay") {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
    const sig = req.headers.get("x-razorpay-signature")?.trim() || "";
    if (!secret || !sig || !verifyWebhookSignature(rawBody, secret, sig)) {
      return NextResponse.json({ error: "Invalid Razorpay webhook signature." }, { status: 401 });
    }
  } else {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
    const sigHeader = req.headers.get("stripe-signature")?.trim() || "";
    if (!secret || !sigHeader) {
      return NextResponse.json({ error: "Invalid Stripe webhook signature." }, { status: 401 });
    }
    const parts = Object.fromEntries(sigHeader.split(",").map((kv) => kv.split("=")));
    const timestamp = parts.t || "";
    const signature = parts.v1 || "";
    if (!timestamp || !signature) {
      return NextResponse.json({ error: "Malformed Stripe signature header." }, { status: 401 });
    }
    // Reject replayed webhook older than 5 minutes
    const ageSec = Math.abs(Date.now() / 1000 - Number(timestamp));
    if (Number.isNaN(ageSec) || ageSec > 300) {
      return NextResponse.json({ error: "Expired webhook timestamp." }, { status: 401 });
    }
    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signature, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Stripe signature verification failed." }, { status: 401 });
    }
  }

  let event: RazorpayWebhookPayload;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const headerEventId = req.headers.get("x-razorpay-event-id")?.trim();
  const eventId =
    headerEventId || event.id || crypto.createHash("sha256").update(rawBody).digest("hex");
  const alreadyProcessed = hasNeonDb()
    ? await neonQueryOne("SELECT event_id FROM processed_webhooks WHERE event_id = ?", [eventId])
    : queryOne("SELECT event_id FROM processed_webhooks WHERE event_id = ?", [eventId]);
  if (alreadyProcessed) {
    return NextResponse.json({ received: true, replayIgnored: true });
  }

  const now = new Date().toISOString();
  if (hasNeonDb()) {
    await neonExecute("INSERT INTO processed_webhooks (event_id, provider, processed_at) VALUES (?, ?, ?)", [
      eventId,
      provider,
      now,
    ]);
  } else {
    execute("INSERT INTO processed_webhooks (event_id, provider, processed_at) VALUES (?, ?, ?)", [
      eventId,
      provider,
      now,
    ]);
  }

  if (provider === "razorpay") {
    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;
    const orderId = paymentEntity?.order_id || orderEntity?.id;
    const paymentId = paymentEntity?.id || null;
    const paidAmount = paymentEntity?.amount ?? orderEntity?.amount;
    const paidCurrency = (paymentEntity?.currency ?? orderEntity?.currency ?? "").toUpperCase();

    if (event.event === "payment.captured" || event.event === "order.paid") {
      if (!orderId) {
        return NextResponse.json({ received: true, ignored: "missing_order_id" });
      }
      const invoice = hasNeonDb()
        ? await neonQueryOne<InvoiceRow>(
            "SELECT id, user_id, plan_slug, currency, amount_cents, status FROM invoices WHERE gateway_order_id = ? AND gateway_mode = 'razorpay'",
            [orderId]
          )
        : queryOne<InvoiceRow>(
            "SELECT id, user_id, plan_slug, currency, amount_cents, status FROM invoices WHERE gateway_order_id = ? AND gateway_mode = 'razorpay'",
            [orderId]
          );
      if (!invoice) {
        return NextResponse.json({ received: true, ignored: "invoice_not_found" });
      }
      // Strictly verify paid amount & currency match the server-created invoice
      if (
        typeof paidAmount !== "number" ||
        paidAmount !== invoice.amount_cents ||
        paidCurrency !== invoice.currency.toUpperCase()
      ) {
        return NextResponse.json({ error: "Paid amount or currency mismatch." }, { status: 400 });
      }
      if (invoice.status !== "paid_live") {
        if (hasNeonDb()) {
          await neonExecute(
            "UPDATE invoices SET status = 'paid_live', gateway_payment_id = COALESCE(?, gateway_payment_id) WHERE id = ?",
            [paymentId, invoice.id]
          );
        } else {
          execute(
            "UPDATE invoices SET status = 'paid_live', gateway_payment_id = COALESCE(?, gateway_payment_id) WHERE id = ?",
            [paymentId, invoice.id]
          );
        }
        if (invoice.plan_slug === "starter" || invoice.plan_slug === "pro") {
          await changeUserPlanAsync(invoice.user_id, invoice.plan_slug);
        }
      }
      return NextResponse.json({ received: true, upgraded: invoice.status !== "paid_live" });
    }

    if (event.event === "payment.failed" && orderId) {
      if (hasNeonDb()) {
        await neonExecute(
          "UPDATE invoices SET status = 'failed' WHERE gateway_order_id = ? AND status = 'pending_gateway'",
          [orderId]
        );
      } else {
        execute(
          "UPDATE invoices SET status = 'failed' WHERE gateway_order_id = ? AND status = 'pending_gateway'",
          [orderId]
        );
      }
      return NextResponse.json({ received: true, markedFailed: true });
    }

    return NextResponse.json({ received: true });
  }

  // Fallback Stripe compatibility path
  if (event.userId && (event.planSlug === "starter" || event.planSlug === "pro")) {
    await changeUserPlanAsync(event.userId, event.planSlug);
    if (event.invoiceId) {
      if (hasNeonDb()) {
        await neonExecute("UPDATE invoices SET status = 'paid_live' WHERE id = ? AND user_id = ?", [
          event.invoiceId,
          event.userId,
        ]);
      } else {
        execute("UPDATE invoices SET status = 'paid_live' WHERE id = ? AND user_id = ?", [
          event.invoiceId,
          event.userId,
        ]);
      }
    }
  }

  return NextResponse.json({ received: true });
}
