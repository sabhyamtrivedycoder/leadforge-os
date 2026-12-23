"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CheckSquare,
  Compass,
  Kanban,
  LayoutDashboard,
  Power,
  ShieldCheck,
  Table2,
  Zap,
} from "lucide-react";

interface SidebarTelemetry {
  pendingQueue: number;
  killSwitch: boolean;
  actionsSpent: number;
  actionCap: number;
  dataCreditsSpent: number;
  dataCreditCap: number;
  creditsSaved: number;
}

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/leads", label: "Leads & Inspector", icon: Table2 },
  { href: "/discover", label: "Discovery Lab", icon: Compass },
  { href: "/queue", label: "HITL Queue", icon: CheckSquare, badgeKey: "pendingQueue" as const },
  { href: "/orchestrator", label: "Autopilot Engine", icon: Activity },
  { href: "/pipeline", label: "Pipeline Board", icon: Kanban },
  { href: "/compliance", label: "Compliance & Outbox", icon: ShieldCheck },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [telemetry, setTelemetry] = useState<SidebarTelemetry>({
    pendingQueue: 0,
    killSwitch: false,
    actionsSpent: 0,
    actionCap: 2500,
    dataCreditsSpent: 0,
    dataCreditCap: 500,
    creditsSaved: 0,
  });

  const loadTelemetry = useCallback(async () => {
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setTelemetry({
        pendingQueue: data.pendingQueue ?? 0,
        killSwitch: Boolean(data.killSwitch),
        actionsSpent: data.credits?.actionsSpent ?? 0,
        actionCap: data.credits?.actionCap ?? 2500,
        dataCreditsSpent: data.credits?.dataCreditsSpent ?? 0,
        dataCreditCap: data.credits?.dataCreditCap ?? 500,
        creditsSaved: data.credits?.creditsSaved ?? 0,
      });
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    loadTelemetry();
    const timer = setInterval(loadTelemetry, 15_000);
    return () => clearInterval(timer);
  }, [loadTelemetry, pathname]);

  async function toggleKillSwitch() {
    const next = !telemetry.killSwitch;
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ global_kill_switch: String(next) }),
    });
    setTelemetry((prev) => ({ ...prev, killSwitch: next }));
  }

  const actionPct = Math.min(100, Math.round((telemetry.actionsSpent / Math.max(1, telemetry.actionCap)) * 100));
  const creditPct = Math.min(100, Math.round((telemetry.dataCreditsSpent / Math.max(1, telemetry.dataCreditCap)) * 100));

  return (
    <div className="min-h-screen flex bg-[#F7F7F5] text-[#141413]">
      <aside className="w-[244px] shrink-0 border-r border-[#E4E3DC] bg-white flex flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="px-4 py-4 border-b border-[#E4E3DC] flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#141413] text-[#D9F99D] flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold tracking-tight leading-tight">LeadForge OS</div>
              <div className="text-[11px] text-[#8A887F] leading-tight">Manual / HITL / Autopilot</div>
            </div>
          </div>

          <nav className="p-2.5 space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const badgeVal = item.badgeKey ? telemetry[item.badgeKey] : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-[#141413] text-white"
                      : "text-[#5C5B55] hover:bg-[#F1F0EC] hover:text-[#141413]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {badgeVal > 0 && (
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded font-mono tabular-nums ${
                        active ? "bg-[#D9F99D] text-[#141413]" : "bg-[#FEF3C7] text-[#92400E]"
                      }`}
                    >
                      {badgeVal}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-[#E4E3DC] space-y-3 bg-[#FAFAF8]">
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px] text-[#5C5B55] mb-1">
                <span>Actions</span>
                <span className="font-mono tabular-nums">
                  {telemetry.actionsSpent}/{telemetry.actionCap}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E4E3DC] overflow-hidden">
                <div className="h-full bg-[#141413] rounded-full" style={{ width: `${Math.max(4, actionPct)}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[#5C5B55] mb-1">
                <span>Data Credits</span>
                <span className="font-mono tabular-nums">
                  {telemetry.dataCreditsSpent}/{telemetry.dataCreditCap}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E4E3DC] overflow-hidden">
                <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${Math.max(3, creditPct)}%` }} />
              </div>
            </div>
            <div className="text-[11px] text-[#059669] font-medium flex justify-between">
              <span>Waterfall Saved</span>
              <span className="font-mono tabular-nums">{telemetry.creditsSaved} cr</span>
            </div>
          </div>

          <button
            onClick={toggleKillSwitch}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
              telemetry.killSwitch
                ? "bg-[#FEF2F2] text-[#B91C1C] border-[#FCA5A5]"
                : "bg-white text-[#141413] border-[#E4E3DC] hover:bg-[#F1F0EC]"
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {telemetry.killSwitch ? "Kill Switch ACTIVE" : "Autopilot Armed"}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col">
        <div className="flex-1 p-6 max-w-[1480px] w-full mx-auto">{children}</div>
      </main>
    </div>
  );
}
