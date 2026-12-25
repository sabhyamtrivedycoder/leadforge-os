import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { changeUserPlanAsync, requireApiUser } from "@/lib/auth";
import { execute, queryAll, queryOne } from "@/lib/db/client";
import { hasNeonDb, neonExecute, neonQueryAll, neonQueryOne } from "@/lib/db/neon";
import { calculateServerOrderAmount } from "@/lib/pricing";
import {
  createRazorpayOrder,
  getRazorpayPublicKeyId,
  isRazorpayConfigured,
  RazorpayApiError,
} from "@/lib/razorpay";
import { createId, createIdempotencyKey } from "@/lib/security/crypto";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";
import { sanitizeUntrustedText } from "@/lib/security/sanitize";

export const dynamic = "force-dynamic";

const CheckoutSchema = z.object({
  planSlug: z.enum(["starter", "pro"]),
  interval: z.enum(["monthly", "annual"]).default("monthly"),
  currency: z.enum(["USD", "INR"]).default("INR"),
  paymentMethod: z
    .enum(["razorpay_upi", "stripe_card", "sandbox_test"])
    .default("razorpay_upi"),
  billingName: z.string().trim().min(2, "Enter billing name").max(100),
  billingEmail: z.string().trim().email("Enter a valid billing email").max(160),
  companyTaxId: z.string().trim().max(40).optional().default(""),
  idempotencyNonce: z.string().trim().min(6).max(80),
});

interface InvoiceRecord {
  id: string;
  invoice_number: string;
  user_id: string;
  plan_slug: string;
  billing_interval: string;
  currency: "INR" | "USD";
  amount_cents: number;
  payment_method: string;
  billing_name: string;
  billing_email: string;
  gateway_mode: string;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  status: string;
  created_at: string;
}

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const invoices = hasNeonDb()
    ? await neonQueryAll(
        "SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
        [user.id]
      )
    : queryAll(
        "SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
        [user.id]
      );
  const razorpayReady = isRazorpayConfigured();
  const sandboxAllowed =
    process.env.NODE_ENV !== "production" || process.env.ALLOW_SANDBOX_BILLING === "true";

  return NextResponse.json({
    invoices,
    razorpayConfigured: razorpayReady,
    razorpayMode: razorpayReady
      ? getRazorpayPublicKeyId().startsWith("rzp_live_")
        ? "live"
        : "test"
      : "unconfigured",
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    sandboxAllowed,
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const limited = enforceRouteRateLimit(req, "billing_checkout", 10, 15 * 60_000, user.id);
  if (limited) return limited;

  const parsed = CheckoutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid checkout details." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const idempotencyKey = createIdempotencyKey([
    user.id,
    d.planSlug,
    d.interval,
    d.currency,
    d.idempotencyNonce,
  ]);

  // Prevent duplicate orders/double-charging on retry or double-click
  const existing = hasNeonDb()
    ? await neonQueryOne<InvoiceRecord>(
        "SELECT * FROM invoices WHERE idempotency_key = ? AND user_id = ?",
        [idempotencyKey, user.id]
      )
    : queryOne<InvoiceRecord>(
        "SELECT * FROM invoices WHERE idempotency_key = ? AND user_id = ?",
        [idempotencyKey, user.id]
      );
  if (existing) {
    const pricedExisting = calculateServerOrderAmount(
      existing.plan_slug,
      existing.billing_interval as "monthly" | "annual",
      existing.currency
    );
    const razorpayPayload =
      existing.gateway_mode === "razorpay" && existing.gateway_order_id
        ? {
            keyId: getRazorpayPublicKeyId(),
            orderId: existing.gateway_order_id,
            amount: existing.amount_cents,
            currency: existing.currency,
            name: "LeadForge",
            description: `${pricedExisting.plan.name} plan (${existing.billing_interval})`,
            prefill: { name: existing.billing_name, email: existing.billing_email },
          }
        : undefined;
    return NextResponse.json({
      invoice: existing,
      displayAmount: pricedExisting.displayAmount,
      gatewayMode: existing.gateway_mode,
      razorpay: razorpayPayload,
      user,
      deduped: true,
    });
  }

  // Always calculate amount strictly server-side from catalog
  const priced = calculateServerOrderAmount(d.planSlug, d.interval, d.currency);
  const now = new Date().toISOString();
  const invNum = `INV-LF-${now.slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const invId = createId("inv");

  const hasRazorpay = isRazorpayConfigured();
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);

  // Refuse simulated upgrades in locked production unless explicitly allowed
  const sandboxAllowed =
    process.env.NODE_ENV !== "production" || process.env.ALLOW_SANDBOX_BILLING === "true";

  if (d.paymentMethod === "stripe_card" && !hasStripe && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Stripe is not enabled. Please pay using Razorpay (UPI / Cards / NetBanking)." },
      { status: 503 }
    );
  }
  if (d.paymentMethod === "razorpay_upi" && !hasRazorpay && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Razorpay keys are not configured on this server yet." },
      { status: 503 }
    );
  }

  const gatewayMode =
    d.paymentMethod === "razorpay_upi" && hasRazorpay
      ? "razorpay"
      : d.paymentMethod === "stripe_card" && hasStripe
        ? "stripe"
        : "sandbox";

  if (gatewayMode === "sandbox" && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Sandbox checkout is disabled in production." },
      { status: 403 }
    );
  }

  const cleanBillingName = sanitizeUntrustedText(d.billingName, 100);
  const cleanBillingEmail = d.billingEmail.normalize("NFKC").trim().toLowerCase();
  const cleanTaxId = sanitizeUntrustedText(d.companyTaxId || "", 40);

  let gatewayOrderId: string | null = null;
  let razorpayPayload:
    | {
        keyId: string;
        orderId: string;
        amount: number;
        currency: "INR" | "USD";
        name: string;
        description: string;
        prefill: { name: string; email: string };
      }
    | undefined;

  if (gatewayMode === "razorpay") {
    try {
      const order = await createRazorpayOrder({
        amountSubunits: priced.amountCents,
        currency: d.currency,
        receipt: invNum,
        notes: {
          invoiceId: invId,
          invoiceNumber: invNum,
          userId: user.id,
          planSlug: priced.plan.slug,
          interval: d.interval,
        },
      });
      gatewayOrderId = order.id;
      razorpayPayload = {
        keyId: getRazorpayPublicKeyId(),
        orderId: order.id,
        amount: order.amount,
        currency: order.currency as "INR" | "USD",
        name: "LeadForge",
        description: `${priced.plan.name} plan (${d.interval}) - ${priced.plan.leadLimit.toLocaleString()} leads`,
        prefill: { name: cleanBillingName, email: cleanBillingEmail },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to initialize Razorpay order.";
      const status = err instanceof RazorpayApiError ? err.statusCode : 500;
      return NextResponse.json({ error: msg }, { status });
    }
  }

  const status = gatewayMode === "sandbox" ? "paid_sandbox" : "pending_gateway";

  const insertInvSql = `INSERT INTO invoices (
       id, invoice_number, user_id, plan_slug, billing_interval, currency, amount_cents,
       payment_method, billing_name, billing_email, company_tax_id, idempotency_key,
       gateway_mode, gateway_order_id, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  const insertInvParams = [
    invId,
    invNum,
    user.id,
    priced.plan.slug,
    d.interval,
    d.currency,
    priced.amountCents,
    d.paymentMethod,
    cleanBillingName,
    cleanBillingEmail,
    cleanTaxId,
    idempotencyKey,
    gatewayMode,
    gatewayOrderId,
    status,
    now,
  ];
  if (hasNeonDb()) {
    await neonExecute(insertInvSql, insertInvParams);
  } else {
    execute(insertInvSql, insertInvParams);
  }

  // Upgrade account immediately only in sandbox mode; live/test Razorpay upgrades exclusively after HMAC signature verification!
  const updatedUser =
    gatewayMode === "sandbox" ? await changeUserPlanAsync(user.id, priced.plan.slug) : user;
  const invoice = hasNeonDb()
    ? await neonQueryOne("SELECT * FROM invoices WHERE id = ?", [invId])
    : queryOne("SELECT * FROM invoices WHERE id = ?", [invId]);

  return NextResponse.json(
    {
      invoice,
      displayAmount: priced.displayAmount,
      gatewayMode,
      razorpay: razorpayPayload,
      user: updatedUser,
      message:
        gatewayMode === "sandbox"
          ? `Sandbox payment completed (${priced.displayAmount}). No real card was charged. Upgraded to ${priced.plan.name} (${priced.plan.leadLimit} leads).`
          : gatewayMode === "razorpay"
            ? `Razorpay order ${gatewayOrderId} created. Complete payment in the secure Razorpay window.`
            : `Order ${invNum} created. Complete payment on the hosted ${gatewayMode} checkout.`,
    },
    { status: 201 }
  );
}
