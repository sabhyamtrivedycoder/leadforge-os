import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { changeUserPlanAsync, requireApiUser } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db/client";
import { hasNeonDb, neonExecute, neonQueryOne } from "@/lib/db/neon";
import { calculateServerOrderAmount } from "@/lib/pricing";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

const VerifySchema = z.object({
  invoiceId: z.string().trim().min(4).max(80),
  razorpay_order_id: z.string().trim().min(6).max(80),
  razorpay_payment_id: z.string().trim().min(6).max(80),
  razorpay_signature: z.string().trim().min(16).max(200),
});

interface InvoiceRow {
  id: string;
  invoice_number: string;
  user_id: string;
  plan_slug: string;
  billing_interval: "monthly" | "annual";
  currency: "INR" | "USD";
  amount_cents: number;
  gateway_mode: string;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  status: string;
}

/**
 * Verifies Razorpay Checkout handler signature server-side using HMAC-SHA256
 * (timingSafeEqual) against RAZORPAY_KEY_SECRET before upgrading the account.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const limited = enforceRouteRateLimit(req, "razorpay_verify", 15, 15 * 60_000, user.id);
  if (limited) return limited;

  const parsed = VerifySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Missing or invalid Razorpay verification parameters." },
      { status: 400 }
    );
  }

  const secret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  if (!secret) {
    return NextResponse.json(
      { error: "Razorpay secret is not configured on the server." },
      { status: 503 }
    );
  }

  const { invoiceId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

  // Owner-scoped invoice lookup (prevents IDOR cross-account upgrades)
  const invoice = hasNeonDb()
    ? await neonQueryOne<InvoiceRow>(
        "SELECT * FROM invoices WHERE id = ? AND user_id = ? AND gateway_mode = 'razorpay'",
        [invoiceId, user.id]
      )
    : queryOne<InvoiceRow>(
        "SELECT * FROM invoices WHERE id = ? AND user_id = ? AND gateway_mode = 'razorpay'",
        [invoiceId, user.id]
      );
  if (!invoice) {
    return NextResponse.json({ error: "Razorpay invoice not found." }, { status: 404 });
  }

  if (invoice.gateway_order_id !== razorpay_order_id) {
    return NextResponse.json({ error: "Order ID mismatch." }, { status: 400 });
  }

  const valid = verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    secret,
  });

  if (!valid) {
    return NextResponse.json(
      { error: "Payment signature verification failed." },
      { status: 400 }
    );
  }

  const priced = calculateServerOrderAmount(
    invoice.plan_slug,
    invoice.billing_interval,
    invoice.currency
  );

  // Idempotent if already marked paid (e.g., webhook arrived first or user refreshed)
  if (invoice.status === "paid_live") {
    return NextResponse.json({
      verified: true,
      alreadyVerified: true,
      invoice,
      displayAmount: priced.displayAmount,
      user,
      message: `Payment confirmed (${invoice.invoice_number}). Account is active on ${priced.plan.name}.`,
    });
  }

  if (hasNeonDb()) {
    await neonExecute(
      "UPDATE invoices SET status = 'paid_live', gateway_payment_id = ? WHERE id = ? AND user_id = ?",
      [razorpay_payment_id, invoice.id, user.id]
    );
  } else {
    execute(
      "UPDATE invoices SET status = 'paid_live', gateway_payment_id = ? WHERE id = ? AND user_id = ?",
      [razorpay_payment_id, invoice.id, user.id]
    );
  }

  const updatedUser = await changeUserPlanAsync(user.id, invoice.plan_slug);
  const updatedInvoice = hasNeonDb()
    ? await neonQueryOne("SELECT * FROM invoices WHERE id = ?", [invoice.id])
    : queryOne("SELECT * FROM invoices WHERE id = ?", [invoice.id]);

  return NextResponse.json({
    verified: true,
    invoice: updatedInvoice,
    displayAmount: priced.displayAmount,
    user: updatedUser,
    message: `Payment verified via Razorpay (${priced.displayAmount}). Upgraded to ${priced.plan.name} (${priced.plan.leadLimit.toLocaleString()} leads).`,
  });
}
