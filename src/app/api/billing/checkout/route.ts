import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { changeUserPlan, requireApiUser } from "@/lib/auth";
import { execute, queryAll, queryOne } from "@/lib/db/client";
import { calculateServerOrderAmount } from "@/lib/pricing";
import { createId, createIdempotencyKey } from "@/lib/security/crypto";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";
import { sanitizeUntrustedText } from "@/lib/security/sanitize";

export const dynamic = "force-dynamic";

const CheckoutSchema = z.object({
  planSlug: z.enum(["starter", "pro"]),
  interval: z.enum(["monthly", "annual"]).default("monthly"),
  currency: z.enum(["USD", "INR"]).default("USD"),
  paymentMethod: z.enum(["stripe_card", "razorpay_upi", "sandbox_test"]).default("sandbox_test"),
  billingName: z.string().trim().min(2, "Enter billing name").max(100),
  billingEmail: z.string().trim().email("Enter a valid billing email").max(160),
  companyTaxId: z.string().trim().max(40).optional().default(""),
  idempotencyNonce: z.string().trim().min(6).max(80),
});

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const invoices = queryAll(
    "SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
    [user.id]
  );
  return NextResponse.json({
    invoices,
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const limited = enforceRouteRateLimit(req, "billing_checkout", 10, 15 * 60_000, user.id);
  if (limited) return limited;

  const parsed = CheckoutSchema.safeParse(await req.json());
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
  const existing = queryOne("SELECT * FROM invoices WHERE idempotency_key = ? AND user_id = ?", [
    idempotencyKey,
    user.id,
  ]);
  if (existing) {
    return NextResponse.json({ invoice: existing, user, deduped: true });
  }

  // Always calculate amount strictly server-side from catalog
  const priced = calculateServerOrderAmount(d.planSlug, d.interval, d.currency);
  const now = new Date().toISOString();
  const invNum = `INV-LF-${now.slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const invId = createId("inv");

  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);
  const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

  // Refuse simulated upgrades in locked production unless explicitly allowed
  const sandboxAllowed =
    process.env.NODE_ENV !== "production" || process.env.ALLOW_SANDBOX_BILLING === "true";

  if (d.paymentMethod === "stripe_card" && !hasStripe && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Stripe is not configured in production yet." },
      { status: 503 }
    );
  }
  if (d.paymentMethod === "razorpay_upi" && !hasRazorpay && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Razorpay is not configured in production yet." },
      { status: 503 }
    );
  }

  const gatewayMode =
    d.paymentMethod === "stripe_card" && hasStripe
      ? "stripe"
      : d.paymentMethod === "razorpay_upi" && hasRazorpay
        ? "razorpay"
        : "sandbox";

  if (gatewayMode === "sandbox" && !sandboxAllowed) {
    return NextResponse.json(
      { error: "Sandbox checkout is disabled in production." },
      { status: 403 }
    );
  }

  const status = gatewayMode === "sandbox" ? "paid_sandbox" : "pending_gateway";

  execute(
    `INSERT INTO invoices (
       id, invoice_number, user_id, plan_slug, billing_interval, currency, amount_cents,
       payment_method, billing_name, billing_email, company_tax_id, idempotency_key,
       gateway_mode, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      invId,
      invNum,
      user.id,
      priced.plan.slug,
      d.interval,
      d.currency,
      priced.amountCents,
      d.paymentMethod,
      sanitizeUntrustedText(d.billingName, 100),
      d.billingEmail.normalize("NFKC").trim().toLowerCase(),
      sanitizeUntrustedText(d.companyTaxId || "", 40),
      idempotencyKey,
      gatewayMode,
      status,
      now,
    ]
  );

  // Upgrade account immediately only in sandbox mode; live mode upgrades exclusively via signed webhook!
  const updatedUser = gatewayMode === "sandbox" ? changeUserPlan(user.id, priced.plan.slug) : user;
  const invoice = queryOne("SELECT * FROM invoices WHERE id = ?", [invId]);

  return NextResponse.json(
    {
      invoice,
      displayAmount: priced.displayAmount,
      gatewayMode,
      user: updatedUser,
      message:
        gatewayMode === "sandbox"
          ? `Sandbox payment completed (${priced.displayAmount}). No real card was charged. Upgraded to ${priced.plan.name} (${priced.plan.leadLimit} leads).`
          : `Order ${invNum} created. Complete payment on the hosted ${gatewayMode} checkout.`,
    },
    { status: 201 }
  );
}
