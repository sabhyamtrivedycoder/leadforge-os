"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Compass, Sliders } from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyStateArt } from "@/components/BrandMark";

interface OverviewResponse {
  user: {
    name: string;
    plan_slug: string;
    lead_quota_limit: number;
    leads_used: number;
    leads_remaining: number;
  };
  profile: {
    offering_type: string;
    offering: string;
    target_category: string;
    ideal_customer: string;
    target_location: string;
    operating_mode: string;
    priority_signals_json: string;
  } | null;
  totalLeads: number;
  pendingQueue: number;
  suppressionCount: number;
  outboxCount: number;
  byCategory: Array<{ slug: string; name: string; count: number; accentHex: string }>;
  byMode: Array<{ mode: string; count: number }>;
  credits: { creditsSaved: number; dataCreditsSpent: number; actionsSpent: number };
}

export default function DashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);

  useEffect(() => {
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => null);
  }, []);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-48 rounded bg-[#E6E5E1] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-[#E6E5E1]" />
          ))}
        </div>
      </div>
    );
  }

  const modeCount = (m: string) => Number(data.byMode.find((x) => x.mode === m)?.count ?? 0);
  const nonZeroCategories = data.byCategory.filter((c) => c.count > 0);
  let signals: string[] = [];
  if (data.profile?.priority_signals_json) {
    try {
      signals = JSON.parse(data.profile.priority_signals_json);
    } catch {
      signals = [];
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            Welcome back, {data.user.name.split(" ")[0]}
          </h1>
          <p className="text-[13px] text-[#71717A] mt-0.5">
            Real leads only. Nothing is pre-seeded or fabricated.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A]"
          >
            <Compass className="w-4 h-4" /> Find real leads
          </Link>
        </div>
      </div>

      {/* Quota + Real Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white border border-[#E6E5E1]">
          <div className="text-[12px] text-[#71717A]">Leads Remaining</div>
          <div className="text-[26px] font-mono font-semibold tabular-nums mt-1">
            {data.user.leads_remaining}
          </div>
          <div className="text-[11px] text-[#52525B] mt-1 font-mono tabular-nums">
            of {data.user.lead_quota_limit} ({data.user.plan_slug})
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E6E5E1]">
          <div className="text-[12px] text-[#71717A]">Saved Leads</div>
          <div className="text-[26px] font-mono font-semibold tabular-nums mt-1">
            {data.totalLeads}
          </div>
          <div className="text-[11px] text-[#52525B] mt-1">
            {modeCount("manual")} manual / {modeCount("semi_auto")} semi / {modeCount("auto")} auto
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E6E5E1]">
          <div className="text-[12px] text-[#71717A]">Pending Approval</div>
          <div className="text-[26px] font-mono font-semibold tabular-nums mt-1">
            {data.pendingQueue}
          </div>
          <div className="text-[11px] text-[#52525B] mt-1">In HITL queue</div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E6E5E1]">
          <div className="text-[12px] text-[#71717A]">Messages Logged</div>
          <div className="text-[26px] font-mono font-semibold tabular-nums mt-1">
            {data.outboxCount}
          </div>
          <div className="text-[11px] text-[#52525B] mt-1">{data.suppressionCount} suppressed</div>
        </div>
      </div>

      {/* Saved 6-Q&A Target Clarity Brief */}
      {data.profile && (
        <div className="p-5 rounded-xl bg-white border border-[#E6E5E1] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                Your Target Clarity Brief
              </div>
              <h2 className="text-[15px] font-semibold mt-0.5">
                {data.profile.offering_type} targeting {data.profile.target_location}
              </h2>
            </div>
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#52525B] hover:text-[#18181B]"
            >
              <Sliders className="w-3.5 h-3.5" /> Edit brief
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px] pt-2 border-t border-[#ECECE9]">
            <div>
              <div className="text-[11px] text-[#71717A]">Offering</div>
              <p className="mt-0.5 text-[#18181B]">{data.profile.offering}</p>
            </div>
            <div>
              <div className="text-[11px] text-[#71717A]">Ideal Customer</div>
              <p className="mt-0.5 text-[#18181B]">{data.profile.ideal_customer}</p>
            </div>
            <div>
              <div className="text-[11px] text-[#71717A]">Priority Signals ({data.profile.operating_mode.replace("_", "-")})</div>
              <p className="mt-0.5 text-[#52525B] text-[12px]">{signals.join(" | ") || "None set"}</p>
            </div>
          </div>
        </div>
      )}

      {/* Honest Empty State or Live Category Breakdown */}
      {data.totalLeads === 0 ? (
        <div className="p-10 rounded-xl bg-white border border-[#E6E5E1] text-center space-y-4">
          <EmptyStateArt label="No leads yet" />
          <div className="space-y-1 max-w-[440px] mx-auto">
            <h3 className="text-[16px] font-semibold">No leads collected yet</h3>
            <p className="text-[13px] text-[#71717A]">
              You have <strong>{data.user.leads_remaining} free leads</strong> ready to use. Pull real
              records from OpenStreetMap, Hacker News, YC Startups, GitHub, SEC EDGAR, or upload a CSV.
            </p>
          </div>
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A]"
          >
            Go to Discovery <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="p-5 rounded-xl bg-white border border-[#E6E5E1] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">Real Leads by Industry</h2>
            <Link href="/leads" className="text-[12px] text-[#1D4ED8] hover:underline font-medium">
              Open Leads table
            </Link>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={nonZeroCategories} margin={{ top: 8, right: 8, left: -16, bottom: 20 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#52525B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#71717A" }} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 6, border: "1px solid #E6E5E1", fontSize: 12 }} />
                <Bar dataKey="count" barSize={56} radius={[4, 4, 0, 0]}>
                  {nonZeroCategories.map((entry) => (
                    <Cell key={entry.slug} fill="#18181B" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
