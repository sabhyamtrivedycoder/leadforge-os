"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PLANS, type PlanDefinition } from "@/lib/pricing";

interface BillingUser {
  id: string;
  plan_slug: string;
  lead_quota_limit: number;
  leads_used: number;
  leads_remaining: number;
}

interface UsageEvent {
  id: string;
  event_type: string;
  delta: number;
  balance_after: number;
  note: string;
  created_at: string;
}

export default function PricingPage() {
  const [plans, setPlans] = useState<PlanDefinition[]>(PLANS);
  const [user, setUser] = useState<BillingUser | null>(null);
  const [usage, setUsage] = useState<UsageEvent[]>([]);
  const [billingMode, setBillingMode] = useState("razorpay");
  const [msg, setMsg] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/plans", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setPlans(d.plans || []);
      setUser(d.user || null);
      setUsage(d.usage || []);
      setBillingMode(d.billingMode || "razorpay");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function selectPlan(planSlug: string) {
    if (!user) return;
    setBusyPlan(planSlug);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug }),
      });
      const d = await res.json();
      if (res.ok) {
        setMsg(d.message);
        await load();
      } else {
        setMsg(d.error || "Plan switch failed.");
      }
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <div className="max-w-[1080px] mx-auto px-6 py-12 space-y-10">
      <div className="space-y-2 max-w-[600px]">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
          Pricing & Lead Quotas
        </div>
        <h1 className="text-[30px] font-semibold tracking-tight">
          Transparent plans, real quota enforcement.
        </h1>
        <p className="text-[14px] text-[#52525B]">
          Every new account starts with <strong>10 free leads</strong> after login. Lead counts
          are tracked server-side in a permanent usage ledger.
        </p>
        {billingMode === "sandbox" && (
          <div className="inline-block mt-1 px-2.5 py-1 rounded bg-[#FAFAF9] border border-[#E6E5E1] text-[12px] text-[#52525B]">
            Sandbox billing mode active — switching plans updates your quota immediately without charging a real card.
          </div>
        )}
      </div>

      {user && (
        <div className="p-4 rounded-xl bg-white border border-[#E6E5E1] flex items-center justify-between flex-wrap gap-4">
          <div className="text-[13px]">
            Current plan: <strong className="uppercase font-mono">{user.plan_slug}</strong>{" "}
            <span className="text-[#71717A] mx-2">|</span>
            Quota remaining:{" "}
            <strong className="font-mono tabular-nums">
              {user.leads_remaining} / {user.lead_quota_limit} leads
            </strong>
          </div>
          <Link href="/discover" className="text-[13px] font-medium text-[#1D4ED8] hover:underline">
            Use credits in Discovery
          </Link>
        </div>
      )}

      {msg && (
        <div className="px-4 py-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[13px]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p) => {
          const isCurrent = user?.plan_slug === p.slug;
          return (
            <div
              key={p.slug}
              className={`p-6 rounded-xl border flex flex-col justify-between gap-6 ${
                p.highlighted ? "border-[#18181B] bg-white" : "border-[#E6E5E1] bg-white"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold">{p.name}</span>
                  {isCurrent && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F2F2F0] text-[#18181B]">
                      Current
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-[34px] font-semibold font-mono tabular-nums">
                    ${p.monthlyPriceUsd}
                  </span>
                  <span className="text-[13px] text-[#71717A]">/ month</span>
                </div>
                <p className="text-[12px] text-[#52525B]">{p.tagline}</p>
                <div className="pt-3 border-t border-[#ECECE9] text-[12px] font-mono font-medium text-[#18181B]">
                  {p.leadLimit.toLocaleString()} leads included
                </div>
                <ul className="space-y-2 text-[13px] text-[#3F3F46]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {!user ? (
                <Link
                  href="/signup"
                  className={`text-center py-2.5 rounded-md text-[13px] font-medium ${
                    p.highlighted
                      ? "bg-[#18181B] text-white hover:bg-[#27272A]"
                      : "border border-[#E6E5E1] text-[#18181B] hover:bg-[#F2F2F0]"
                  }`}
                >
                  {p.slug === "free" ? "Start free (10 leads)" : `Sign up for ${p.name}`}
                </Link>
              ) : p.slug === "free" ? (
                <button
                  disabled={isCurrent || busyPlan === p.slug}
                  onClick={() => selectPlan(p.slug)}
                  className="py-2.5 rounded-md text-[13px] font-medium bg-[#F2F2F0] text-[#52525B]"
                >
                  {isCurrent ? "Active plan" : "Downgrade to Free"}
                </button>
              ) : isCurrent ? (
                <button
                  disabled
                  className="py-2.5 rounded-md text-[13px] font-medium bg-[#F2F2F0] text-[#52525B]"
                >
                  Active plan
                </button>
              ) : (
                <Link
                  href={`/checkout?plan=${p.slug}`}
                  className={`text-center py-2.5 rounded-md text-[13px] font-medium ${
                    p.highlighted
                      ? "bg-[#18181B] text-white hover:bg-[#27272A]"
                      : "border border-[#E6E5E1] text-[#18181B] hover:bg-[#F2F2F0]"
                  }`}
                >
                  Proceed to checkout
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {user && usage.length > 0 && (
        <div className="rounded-xl bg-white border border-[#E6E5E1] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6E5E1]">
            <h2 className="text-[14px] font-semibold">Credit Usage Ledger</h2>
          </div>
          <div className="divide-y divide-[#ECECE9] text-[12px]">
            {usage.map((ev) => (
              <div key={ev.id} className="px-5 py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="font-mono text-[11px] uppercase text-[#71717A] mr-2">{ev.event_type}</span>
                  <span className="text-[#18181B]">{ev.note}</span>
                </div>
                <div className="font-mono tabular-nums shrink-0 flex items-center gap-4">
                  <span className={ev.delta >= 0 ? "text-[#047857]" : "text-[#52525B]"}>
                    {ev.delta >= 0 ? `+${ev.delta}` : ev.delta}
                  </span>
                  <span className="text-[#71717A] w-20 text-right">bal {ev.balance_after}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
