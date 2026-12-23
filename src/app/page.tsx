"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Compass,
  ShieldCheck,
  SkipForward,
  Table2,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface OverviewData {
  totalLeads: number;
  pendingQueue: number;
  suppressionCount: number;
  outboxCount: number;
  sentToday: number;
  killSwitch: boolean;
  byStage: Array<{ stage: string; count: number }>;
  byMode: Array<{ mode: string; count: number }>;
  byPriority: Array<{ priority: string; count: number }>;
  byCategory: Array<{ slug: string; name: string; count: number; avgScore: number; accentHex: string }>;
  jobsByState: Array<{ state: string; count: number }>;
  credits: {
    actionsSpent: number;
    actionCap: number;
    dataCreditsSpent: number;
    dataCreditCap: number;
    creditsSaved: number;
  };
  circuitBreakers: Array<{
    name: string;
    state: string;
    consecutiveFailures: number;
    totalSuccesses: number;
    totalFailures: number;
  }>;
  recentTraces: Array<{
    id: string;
    company_name: string;
    provider: string;
    status: string;
    credits_saved: number;
    summary: string;
    latency_ms: number;
  }>;
}

export default function CommandCenterPage() {
  const [data, setData] = useState<OverviewData | null>(null);

  useEffect(() => {
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => r.json())
      .then(setData)
      .catch(() => null);
  }, []);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-[#E4E3DC] rounded animate-pulse" />
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E4E3DC] rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const modeCount = (m: string) => Number(data.byMode.find((x) => x.mode === m)?.count ?? 0);
  const p0Count = Number(data.byPriority.find((x) => x.priority === "P0")?.count ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
            Lead Generation Operating System
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">Command Center</h1>
        </div>
        <div className="flex gap-2">
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#141413] text-white text-[13px] font-medium hover:opacity-90"
          >
            <Compass className="w-4 h-4" /> Discover Leads
          </Link>
          <Link
            href="/queue"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E4E3DC] text-[13px] font-medium hover:bg-[#F1F0EC]"
          >
            <CheckSquare className="w-4 h-4" /> HITL Queue ({data.pendingQueue})
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white border border-[#E4E3DC]">
          <div className="text-[12px] text-[#5C5B55]">Canonical Leads</div>
          <div className="text-[28px] font-mono font-semibold tabular-nums mt-1">{data.totalLeads}</div>
          <div className="text-[11px] text-[#B91C1C] font-medium mt-1">{p0Count} urgent P0 targets</div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E4E3DC]">
          <div className="text-[12px] text-[#5C5B55]">HITL Pending Review</div>
          <div className="text-[28px] font-mono font-semibold tabular-nums mt-1">{data.pendingQueue}</div>
          <div className="text-[11px] text-[#92400E] font-medium mt-1">Awaiting human gate</div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E4E3DC]">
          <div className="text-[12px] text-[#5C5B55]">Credits Saved (Waterfall)</div>
          <div className="text-[28px] font-mono font-semibold tabular-nums text-[#059669] mt-1">
            {data.credits.creditsSaved}
          </div>
          <div className="text-[11px] text-[#5C5B55] mt-1">
            {data.credits.dataCreditsSpent} spent / {data.credits.actionsSpent} actions
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#E4E3DC]">
          <div className="text-[12px] text-[#5C5B55]">Safe Outbox Dispatched</div>
          <div className="text-[28px] font-mono font-semibold tabular-nums mt-1">{data.outboxCount}</div>
          <div className="text-[11px] text-[#5C5B55] mt-1">{data.suppressionCount} DNC suppressed</div>
        </div>
      </div>

      {/* 3-Tier Operational Mode Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: "Manual Workbench",
            count: modeCount("manual"),
            desc: "Boolean dorks, CSV import, direct audit & copy launch.",
            href: "/discover?tab=manual",
            pill: "Human Control",
            pillCls: "bg-[#F1F0EC] text-[#3F3E39]",
          },
          {
            title: "Semi-Auto (HITL Co-Pilot)",
            count: modeCount("semi_auto"),
            desc: "Auto-discovery + explainable verdict gated by approval queue.",
            href: "/queue",
            pill: "Human-in-the-Loop",
            pillCls: "bg-[#FEF3C7] text-[#92400E]",
          },
          {
            title: "Fully Automatic (Autopilot)",
            count: modeCount("auto"),
            desc: "Durable state machine with rate limits, caps & idempotency.",
            href: "/orchestrator",
            pill: data.killSwitch ? "Halted" : "Guarded Active",
            pillCls: data.killSwitch ? "bg-[#FEF2F2] text-[#B91C1C]" : "bg-[#ECFDF5] text-[#065F46]",
          },
        ].map((card) => (
          <Link
            key={card.title}
            href={card.href}
            className="p-4 rounded-xl bg-white border border-[#E4E3DC] hover:border-[#141413] transition-colors flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${card.pillCls}`}>{card.pill}</span>
                <span className="font-mono text-[20px] font-semibold tabular-nums">{card.count}</span>
              </div>
              <div className="text-[15px] font-semibold">{card.title}</div>
              <p className="text-[12px] text-[#5C5B55] mt-1">{card.desc}</p>
            </div>
            <div className="text-[12px] font-medium inline-flex items-center gap-1 text-[#141413]">
              Open workspace <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </Link>
        ))}
      </div>

      {/* Category Chart + Circuit Breakers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-5 rounded-xl bg-white border border-[#E4E3DC]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15px] font-semibold">Coverage Across 10 Industry Categories</h2>
              <p className="text-[12px] text-[#8A887F]">Lead count per vertical (demo seed + live pulls + CSV imports)</p>
            </div>
            <Link href="/leads" className="text-[12px] font-medium text-[#2563EB] inline-flex items-center gap-1 hover:underline">
              <Table2 className="w-3.5 h-3.5" /> View all
            </Link>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byCategory} margin={{ top: 8, right: 8, left: -16, bottom: 32 }}>
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: "#5C5B55" }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis tick={{ fontSize: 11, fill: "#8A887F" }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: "1px solid #E4E3DC",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" radius={[5, 5, 0, 0]}>
                  {data.byCategory.map((entry) => (
                    <Cell key={entry.slug} fill={entry.accentHex} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white border border-[#E4E3DC] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[15px] font-semibold">Connector Guardrails</h2>
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
            </div>
            <div className="space-y-2">
              {data.circuitBreakers.map((cb) => (
                <div
                  key={cb.name}
                  className="px-3 py-2 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] flex items-center justify-between text-[12px]"
                >
                  <span className="font-mono font-medium">{cb.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                      cb.state === "CLOSED"
                        ? "bg-[#ECFDF5] text-[#065F46]"
                        : "bg-[#FEF2F2] text-[#B91C1C]"
                    }`}
                  >
                    {cb.state}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <Link
            href="/orchestrator"
            className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg border border-[#E4E3DC] text-[12px] font-medium hover:bg-[#F1F0EC]"
          >
            <Activity className="w-3.5 h-3.5" /> Open Autopilot Orchestrator
          </Link>
        </div>
      </div>

      {/* Recent Waterfall Traces */}
      <div className="rounded-xl bg-white border border-[#E4E3DC] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E3DC] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Recent Waterfall Trace Receipts</h2>
          <span className="text-[11px] font-mono text-[#8A887F]">Latest 12 cascade steps</span>
        </div>
        <div className="divide-y divide-[#E4E3DC]">
          {data.recentTraces.map((tr) => {
            const Icon =
              tr.status === "hit"
                ? CheckCircle2
                : tr.status === "skipped_shortcircuit"
                  ? SkipForward
                  : XCircle;
            const iconCls =
              tr.status === "hit"
                ? "text-[#059669]"
                : tr.status === "skipped_shortcircuit"
                  ? "text-[#2563EB]"
                  : "text-[#8A887F]";
            return (
              <div key={tr.id} className="px-5 py-2.5 flex items-center justify-between gap-4 text-[12px]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${iconCls}`} />
                  <span className="font-medium truncate">{tr.company_name}</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#F1F0EC] text-[#5C5B55]">
                    {tr.provider}
                  </span>
                  <span className="text-[#5C5B55] truncate">{tr.summary}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[#8A887F] tabular-nums">
                  {tr.credits_saved > 0 && <span className="text-[#059669]">-{tr.credits_saved} cr</span>}
                  <span>{tr.latency_ms}ms</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
