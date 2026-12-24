import crypto from "node:crypto";

export class RazorpayApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "RazorpayApiError";
    this.statusCode = statusCode;
  }
}

export interface RazorpayOrderResult {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );
}

/**
 * Returns only the public Razorpay Key ID (safe for Razorpay Checkout.js).
 * NEVER expose RAZORPAY_KEY_SECRET or RAZORPAY_WEBHOOK_SECRET to clients.
 */
export function getRazorpayPublicKeyId(): string {
  return process.env.RAZORPAY_KEY_ID?.trim() || "";
}

/**
 * Creates a server-side Razorpay Order using the official REST API.
 * Amount must be in smallest currency subunit (paise for INR, cents for USD).
 */
export async function createRazorpayOrder(params: {
  amountSubunits: number;
  currency: "INR" | "USD";
  receipt: string;
  notes: Record<string, string>;
}): Promise<RazorpayOrderResult> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  if (!keyId || !keySecret) {
    throw new Error("Razorpay API credentials are not configured.");
  }

  if (!Number.isInteger(params.amountSubunits) || params.amountSubunits < 100) {
    throw new Error("Invalid Razorpay order amount.");
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: params.amountSubunits,
        currency: params.currency,
        receipt: params.receipt.slice(0, 40),
        notes: params.notes,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const desc =
        typeof errBody?.error?.description === "string"
          ? errBody.error.description
          : `Razorpay order creation failed (HTTP ${res.status}).`;
      throw new RazorpayApiError(desc, res.status === 401 ? 401 : 502);
    }

    const data = (await res.json()) as Partial<RazorpayOrderResult>;
    if (!data.id || typeof data.amount !== "number" || !data.currency) {
      throw new Error("Unexpected response from Razorpay Orders API.");
    }

    return {
      id: data.id,
      amount: data.amount,
      currency: data.currency,
      receipt: String(data.receipt || params.receipt),
      status: String(data.status || "created"),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies the client checkout handler signature:
 * HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  if (!params.orderId || !params.paymentId || !params.signature || !params.secret) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
