import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { changeUserPlan } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db/client";
import { verifyWebhookSignature } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

/**
 * Signed payment gateway webhook receiver (Stripe & Razorpay compatible).
 * Enforces HMAC-SHA256 verification (timingSafeEqual) and replay protection
 * via processed_webhooks table. Never upgrades a plan on unsigned payloads.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const provider = req.headers.get("x-razorpay-signature") ? "razorpay" : "stripe";

  if (provider === "razorpay") {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || "";
    const sig = req.headers.get("x-razorpay-signature") || "";
    if (!secret || !sig || !verifyWebhookSignature(rawBody, secret, sig)) {
      return NextResponse.json({ error: "Invalid Razorpay webhook signature." }, { status: 401 });
    }
  } else {
    const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
    const sigHeader = req.headers.get("stripe-signature") || "";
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

  let event: { id?: string; event?: string; userId?: string; planSlug?: string; invoiceId?: string };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const eventId = event.id || crypto.createHash("sha256").update(rawBody).digest("hex");
  const alreadyProcessed = queryOne("SELECT event_id FROM processed_webhooks WHERE event_id = ?", [eventId]);
  if (alreadyProcessed) {
    return NextResponse.json({ received: true, replayIgnored: true });
  }

  const now = new Date().toISOString();
  execute("INSERT INTO processed_webhooks (event_id, provider, processed_at) VALUES (?, ?, ?)", [
    eventId,
    provider,
    now,
  ]);

  if (event.userId && (event.planSlug === "starter" || event.planSlug === "pro")) {
    changeUserPlan(event.userId, event.planSlug);
    if (event.invoiceId) {
      execute("UPDATE invoices SET status = 'paid_live' WHERE id = ? AND user_id = ?", [
        event.invoiceId,
        event.userId,
      ]);
    }
  }

  return NextResponse.json({ received: true });
}
