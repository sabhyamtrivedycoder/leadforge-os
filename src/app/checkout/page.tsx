"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, CreditCard, Lock, Printer, Receipt } from "lucide-react";
import { calculateServerOrderAmount, type BillingCurrency, type BillingInterval } from "@/lib/pricing";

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
  status: string;
  created_at: string;
}

function CheckoutInner() {
  const params = useSearchParams();
  const initialPlan = params.get("plan") === "pro" ? "pro" : "starter";

  const [planSlug, setPlanSlug] = useState<"starter" | "pro">(initialPlan);
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [currency, setCurrency] = useState<BillingCurrency>("USD");
  const [paymentMethod, setPaymentMethod] = useState<"stripe_card" | "razorpay_upi" | "sandbox_test">("sandbox_test");
  const [billingName, setBillingName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [companyTaxId, setCompanyTaxId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ invoice: InvoiceRow; displayAmount: string; message: string } | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [nonce, setNonce] = useState(() => `chk_${Math.random().toString(36).slice(2, 12)}`);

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
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = calculateServerOrderAmount(planSlug, interval, currency);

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
        return;
      }
      setReceipt({
        invoice: d.invoice,
        displayAmount: d.displayAmount || summary.displayAmount,
        message: d.message,
      });
      setNonce(`chk_${Math.random().toString(36).slice(2, 12)}`);
      window.dispatchEvent(new Event("leadforge:refresh-auth"));
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-[980px] mx-auto space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#52525B]">
            Secure Checkout
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">Complete your plan upgrade</h1>
        </div>
        <Link href="/pricing" className="text-[13px] text-[#1D4ED8] hover:underline font-medium">
          Back to pricing
        </Link>
      </div>

      {receipt && (
        <div className="p-6 rounded-xl bg-white border border-[#047857] space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2.5 text-[#065F46]">
              <CheckCircle2 className="w-5 h-5" />
              <div>
                <h2 className="text-[16px] font-semibold">Payment Receipt — {receipt.invoice.invoice_number}</h2>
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
            <div><span className="text-[#52525B] block">Plan</span><strong className="uppercase font-mono">{receipt.invoice.plan_slug}</strong></div>
            <div><span className="text-[#52525B] block">Amount</span><strong className="font-mono">{receipt.displayAmount}</strong></div>
            <div><span className="text-[#52525B] block">Method</span><span className="font-mono">{receipt.invoice.payment_method}</span></div>
            <div><span className="text-[#52525B] block">Status</span><span className="font-mono uppercase">{receipt.invoice.status}</span></div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        <form onSubmit={onSubmit} className="lg:col-span-3 p-6 rounded-xl bg-white border border-[#E6E5E1] space-y-5">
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
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Billing Cycle</label>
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
                <option value="USD">USD ($)</option>
                <option value="INR">INR (Rs)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[12px] font-medium text-[#3F3F46]">Payment Method (PCI-Safe)</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: "sandbox_test" as const, label: "Sandbox Test", desc: "Instant test upgrade" },
                { id: "stripe_card" as const, label: "Card (Stripe)", desc: "Hosted checkout" },
                { id: "razorpay_upi" as const, label: "UPI (Razorpay)", desc: "India UPI / Cards" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`p-3 rounded-lg border text-left cursor-pointer ${
                    paymentMethod === m.id ? "border-[#18181B] bg-[#FAFAF9]" : "border-[#E6E5E1] bg-white"
                  }`}
                >
                  <div className="text-[12px] font-semibold">{m.label}</div>
                  <div className="text-[11px] text-[#52525B]">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Billing Name *</label>
              <input
                required
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Billing Email *</label>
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
              <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Company / GST / Tax ID (Optional)</label>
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
              We never collect or store raw card numbers, CVVs, or UPI PINs on this server. Live payments route exclusively through signed Stripe or Razorpay hosted checkouts; sandbox mode performs an instant test upgrade with no real charge.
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
            {submitting ? "Processing..." : `Complete Order (${summary.displayAmount})`}
          </button>
        </form>

        <aside className="lg:col-span-2 space-y-4">
          <div className="p-5 rounded-xl bg-white border border-[#E6E5E1] space-y-3 text-[13px]">
            <h2 className="text-[14px] font-semibold">Order Summary</h2>
            <div className="flex justify-between">
              <span className="text-[#52525B]">{summary.plan.name} plan ({summary.months} mo)</span>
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
              Final total is calculated strictly server-side from the plan catalog and protected by an idempotency key.
            </p>
          </div>

          {invoices.length > 0 && (
            <div className="rounded-xl bg-white border border-[#E6E5E1] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E5E1] flex items-center gap-2 text-[13px] font-semibold">
                <Receipt className="w-4 h-4" /> Recent Invoices
              </div>
              <div className="divide-y divide-[#ECECE9] text-[12px]">
                {invoices.slice(0, 6).map((inv) => (
                  <div key={inv.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-medium truncate">{inv.invoice_number}</div>
                      <div className="text-[11px] text-[#52525B] uppercase">{inv.plan_slug} | {inv.status}</div>
                    </div>
                    <span className="font-mono shrink-0">
                      {inv.currency === "INR" ? `INR ${(inv.amount_cents / 100).toLocaleString("en-IN")}` : `$${(inv.amount_cents / 100).toFixed(2)}`}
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
    <Suspense fallback={<div className="p-10 text-center text-[13px] text-[#52525B]">Loading checkout...</div>}>
      <CheckoutInner />
    </Suspense>
  );
}
