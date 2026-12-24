"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, CreditCard, Lock, Printer, Receipt, ShieldCheck } from "lucide-react";
import {
  calculateServerOrderAmount,
  type BillingCurrency,
  type BillingInterval,
} from "@/lib/pricing";

interface InvoiceRow {
  id: string;
  invoice_number: string;
  plan_slug: string;
  billing_interval: string;
  currency: string;
  amount_cents: number;
  payment_method: string;
  billing_name: string;
  billing_email: string;
  gateway_mode: string;
  gateway_order_id?: string | null;
  gateway_payment_id?: string | null;
  status: string;
  created_at: string;
}

interface RazorpayOrderPayload {
  keyId: string;
  orderId: string;
  amount: number;
  currency: "INR" | "USD";
  name: string;
  description: string;
  prefill: { name: string; email: string };
}

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: { description?: string; reason?: string };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: "payment.failed", handler: (resp: RazorpayFailureResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function generateNonce(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `chk_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `chk_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function CheckoutInner() {
  const params = useSearchParams();
  const initialPlan = params.get("plan") === "pro" ? "pro" : "starter";

  const [planSlug, setPlanSlug] = useState<"starter" | "pro">(initialPlan);
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [currency, setCurrency] = useState<BillingCurrency>("INR");
  const [paymentMethod, setPaymentMethod] = useState<"razorpay_upi" | "sandbox_test">("razorpay_upi");
  const [billingName, setBillingName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [companyTaxId, setCompanyTaxId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [razorpayMode, setRazorpayMode] = useState<"live" | "test" | "unconfigured">("unconfigured");
  const [sandboxAllowed, setSandboxAllowed] = useState(false);
  const [receipt, setReceipt] = useState<{
    invoice: InvoiceRow;
    displayAmount: string;
    message: string;
  } | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [nonce, setNonce] = useState<string>(() => generateNonce());

  const loadData = useCallback(async () => {
    const [meRes, invRes] = await Promise.all([
      fetch("/api/auth/me", { cache: "no-store" }),
      fetch("/api/billing/checkout", { cache: "no-store" }),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      if (me?.user) {
        setBillingName((prev) => prev || me.user.name || "");
        setBillingEmail((prev) => prev || me.user.email || "");
      }
    }
    if (invRes.ok) {
      const inv = await invRes.json();
      setInvoices(inv.invoices || []);
      setRazorpayConfigured(Boolean(inv.razorpayConfigured));
      setRazorpayMode(inv.razorpayMode || "unconfigured");
      setSandboxAllowed(Boolean(inv.sandboxAllowed));
      if (!inv.sandboxAllowed) {
        setPaymentMethod("razorpay_upi");
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = calculateServerOrderAmount(planSlug, interval, currency);

  async function verifyRazorpayPayment(invoiceId: string, resp: RazorpaySuccessResponse) {
    const verifyRes = await fetch("/api/billing/razorpay/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      }),
    });
    const verified = await verifyRes.json();
    if (!verifyRes.ok) {
      setError(verified.error || "Unable to verify Razorpay payment signature.");
      setSubmitting(false);
      return;
    }
    setReceipt({
      invoice: verified.invoice,
      displayAmount: verified.displayAmount || summary.displayAmount,
      message: verified.message,
    });
    setNonce(generateNonce());
    window.dispatchEvent(new Event("leadforge:refresh-auth"));
    await loadData();
    setSubmitting(false);
  }

  async function openRazorpayModal(invoice: InvoiceRow, rzp: RazorpayOrderPayload) {
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setError("Could not load Razorpay Checkout script. Check your network and try again.");
      setSubmitting(false);
      return;
    }

    const rzpCheckout = new window.Razorpay({
      key: rzp.keyId,
      amount: rzp.amount,
      currency: rzp.currency,
      name: rzp.name,
      description: rzp.description,
      order_id: rzp.orderId,
      prefill: rzp.prefill,
      notes: { invoice_number: invoice.invoice_number },
      theme: { color: "#18181B" },
      modal: {
        ondismiss: () => {
          setError(`Payment window closed before completion. Order ${invoice.invoice_number} remains pending.`);
          setSubmitting(false);
        },
      },
      handler: (resp: RazorpaySuccessResponse) => {
        verifyRazorpayPayment(invoice.id, resp).catch(() => {
          setError("Network error while verifying payment. Please contact support with your Payment ID.");
          setSubmitting(false);
        });
      },
    });

    rzpCheckout.on("payment.failed", (failure: RazorpayFailureResponse) => {
      setError(failure?.error?.description || "Razorpay payment failed. Please try another method.");
      setSubmitting(false);
    });

    rzpCheckout.open();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planSlug,
          interval,
          currency,
          paymentMethod,
          billingName,
          billingEmail,
          companyTaxId,
          idempotencyNonce: nonce,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to complete checkout.");
        setSubmitting(false);
        return;
      }

      if (d.gatewayMode === "razorpay" && d.razorpay) {
        await openRazorpayModal(d.invoice, d.razorpay);
        return;
      }

      setReceipt({
        invoice: d.invoice,
        displayAmount: d.displayAmount || summary.displayAmount,
        message: d.message,
      });
      setNonce(generateNonce());
      window.dispatchEvent(new Event("leadforge:refresh-auth"));
      await loadData();
      setSubmitting(false);
    } catch {
      setError("Network error while starting checkout.");
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-[980px] mx-auto space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#52525B]">
            Razorpay Secure Checkout
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">
            Complete your plan upgrade
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
              razorpayConfigured
                ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {razorpayConfigured
              ? razorpayMode === "live"
                ? "Razorpay live secured"
                : "Razorpay test mode"
              : "Gateway keys missing"}
          </span>
          <Link href="/pricing" className="text-[13px] text-[#1D4ED8] hover:underline font-medium">
            Back to pricing
          </Link>
        </div>
      </div>

      {receipt && (
        <div className="p-6 rounded-xl bg-white border border-[#047857] space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2.5 text-[#065F46]">
              <CheckCircle2 className="w-5 h-5" />
              <div>
                <h2 className="text-[16px] font-semibold">
                  Payment Receipt — {receipt.invoice.invoice_number}
                </h2>
                <p className="text-[12px] text-[#3F3F46]">{receipt.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E6E5E1] text-[12px] font-medium hover:bg-[#F2F2F0] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print receipt
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] pt-3 border-t border-[#ECECE9]">
            <div>
              <span className="text-[#52525B] block">Plan</span>
              <strong className="uppercase font-mono">{receipt.invoice.plan_slug}</strong>
            </div>
            <div>
              <span className="text-[#52525B] block">Amount</span>
              <strong className="font-mono">{receipt.displayAmount}</strong>
            </div>
            <div>
              <span className="text-[#52525B] block">Reference</span>
              <span className="font-mono break-all">
                {receipt.invoice.gateway_payment_id || receipt.invoice.payment_method}
              </span>
            </div>
            <div>
              <span className="text-[#52525B] block">Status</span>
              <span className="font-mono uppercase">{receipt.invoice.status}</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        <form
          onSubmit={onSubmit}
          className="lg:col-span-3 p-6 rounded-xl bg-white border border-[#E6E5E1] space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Plan</label>
              <select
                value={planSlug}
                onChange={(e) => setPlanSlug(e.target.value as "starter" | "pro")}
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              >
                <option value="starter">Starter (250 leads)</option>
                <option value="pro">Pro (1,500 leads)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">
                Billing Cycle
              </label>
              <select
                value={interval}
                onChange={(e) => setInterval(e.target.value as BillingInterval)}
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual (Save 20%)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as BillingCurrency)}
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              >
                <option value="INR">INR (Rs)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[12px] font-medium text-[#3F3F46]">
              Payment Method (PCI-Safe)
            </label>
            <div className={`grid grid-cols-1 ${sandboxAllowed ? "sm:grid-cols-2" : ""} gap-2`}>
              <button
                type="button"
                onClick={() => setPaymentMethod("razorpay_upi")}
                className={`p-3 rounded-lg border text-left cursor-pointer ${
                  paymentMethod === "razorpay_upi"
                    ? "border-[#18181B] bg-[#FAFAF9]"
                    : "border-[#E6E5E1] bg-white"
                }`}
              >
                <div className="text-[12px] font-semibold">Razorpay (UPI / Cards / NetBanking)</div>
                <div className="text-[11px] text-[#52525B]">
                  {razorpayConfigured
                    ? `Opens Razorpay ${razorpayMode} checkout`
                    : "Add Razorpay keys in server environment to activate"}
                </div>
              </button>
              {sandboxAllowed && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("sandbox_test")}
                  className={`p-3 rounded-lg border text-left cursor-pointer ${
                    paymentMethod === "sandbox_test"
                      ? "border-[#18181B] bg-[#FAFAF9]"
                      : "border-[#E6E5E1] bg-white"
                  }`}
                >
                  <div className="text-[12px] font-semibold">Local Test Upgrade</div>
                  <div className="text-[11px] text-[#52525B]">Dev-only upgrade (no charge)</div>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">
                Billing Name *
              </label>
              <input
                required
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">
                Billing Email *
              </label>
              <input
                required
                type="email"
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                placeholder="billing@company.com"
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">
                Company / GSTIN (Optional)
              </label>
              <input
                value={companyTaxId}
                onChange={(e) => setCompanyTaxId(e.target.value)}
                placeholder="Optional GSTIN or Tax ID for receipt"
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#FAFAF9] border border-[#E6E5E1] text-[12px] text-[#3F3F46] flex items-start gap-2">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#047857]" />
            <span>
              We never collect or store raw card numbers, CVVs, or UPI PINs. Razorpay orders are
              created server-side and verified with HMAC-SHA256 signatures before your plan is
              upgraded.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12px]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
          >
            <CreditCard className="w-4 h-4" />
            {submitting
              ? "Opening Razorpay..."
              : `Pay with Razorpay (${summary.displayAmount})`}
          </button>
        </form>

        <aside className="lg:col-span-2 space-y-4">
          <div className="p-5 rounded-xl bg-white border border-[#E6E5E1] space-y-3 text-[13px]">
            <h2 className="text-[14px] font-semibold">Order Summary</h2>
            <div className="flex justify-between">
              <span className="text-[#52525B]">
                {summary.plan.name} plan ({summary.months} mo)
              </span>
              <span className="font-mono">{summary.plan.leadLimit.toLocaleString()} leads</span>
            </div>
            {summary.discountPercent > 0 && (
              <div className="flex justify-between text-[#047857]">
                <span>Annual discount</span>
                <span className="font-mono">-{summary.discountPercent}%</span>
              </div>
            )}
            <div className="flex justify-between pt-3 border-t border-[#ECECE9] text-[15px] font-semibold">
              <span>Total due</span>
              <span className="font-mono">{summary.displayAmount}</span>
            </div>
            <p className="text-[11px] text-[#52525B]">
              Totals are computed strictly server-side in {currency} and protected by an idempotency
              key and signed webhook verification.
            </p>
          </div>

          {invoices.length > 0 && (
            <div className="rounded-xl bg-white border border-[#E6E5E1] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E5E1] flex items-center gap-2 text-[13px] font-semibold">
                <Receipt className="w-4 h-4" /> Recent Invoices
              </div>
              <div className="divide-y divide-[#ECECE9] text-[12px]">
                {invoices.slice(0, 6).map((inv) => (
                  <div
                    key={inv.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-medium truncate">{inv.invoice_number}</div>
                      <div className="text-[11px] text-[#52525B] uppercase">
                        {inv.plan_slug} | {inv.status}
                      </div>
                    </div>
                    <span className="font-mono shrink-0">
                      {inv.currency === "INR"
                        ? `INR ${(inv.amount_cents / 100).toLocaleString("en-IN")}`
                        : `$${(inv.amount_cents / 100).toFixed(2)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-[13px] text-[#52525B]">Loading checkout...</div>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}
