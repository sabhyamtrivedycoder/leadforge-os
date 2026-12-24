import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { calculateServerOrderAmount } from "@/lib/pricing";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";

describe("Server-Side Payment Pricing & Discount Integrity", () => {
  it("computes exact monthly USD amounts from plan catalog", () => {
    const starter = calculateServerOrderAmount("starter", "monthly", "USD");
    const pro = calculateServerOrderAmount("pro", "monthly", "USD");
    expect(starter.amountCents).toBe(2900);
    expect(starter.displayAmount).toBe("$29.00");
    expect(pro.amountCents).toBe(7900);
    expect(pro.displayAmount).toBe("$79.00");
  });

  it("applies exact 20% annual discount and INR conversion server-side", () => {
    const starterAnnual = calculateServerOrderAmount("starter", "annual", "USD");
    expect(starterAnnual.discountPercent).toBe(20);
    expect(starterAnnual.months).toBe(12);
    // 29 * 12 * 0.8 = 278.40
    expect(starterAnnual.amountCents).toBe(27840);
    expect(starterAnnual.displayAmount).toBe("$278.40");

    const proInr = calculateServerOrderAmount("pro", "monthly", "INR");
    expect(proInr.amountCents).toBe(79 * 84 * 100);
    expect(proInr.displayAmount).toContain("INR");
  });

  it("falls back safely to free plan on unknown slug instead of allowing bypass", () => {
    const weird = calculateServerOrderAmount("hacked_unlimited", "monthly", "USD");
    expect(weird.plan.slug).toBe("free");
    expect(weird.plan.leadLimit).toBe(10);
  });
});

describe("Razorpay HMAC-SHA256 Payment Signature Verification", () => {
  const testSecret = "rzp_test_unit_secret_only";
  const orderId = "order_LfTest000001";
  const paymentId = "pay_LfTest000001";
  const validSig = crypto
    .createHmac("sha256", testSecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  it("accepts a valid Razorpay signature", () => {
    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: validSig,
        secret: testSecret,
      })
    ).toBe(true);
  });

  it("rejects tampered payment IDs, wrong secrets, and malformed inputs", () => {
    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId: "pay_tampered",
        signature: validSig,
        secret: testSecret,
      })
    ).toBe(false);
    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: validSig,
        secret: "wrong_secret",
      })
    ).toBe(false);
    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: "",
        secret: testSecret,
      })
    ).toBe(false);
  });
});
