"use client";

import React, { useEffect, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";

interface AdminAuditResponse {
  stats: { users: number; leads: number; activeSessions: number; suppressedEntries: number };
  controls: Record<string, string | number | boolean>;
}

export default function AdminSecurityPage() {
  const [data, setData] = useState<AdminAuditResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/audit", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setStatusError(d.error || "Forbidden: admin role required.");
          return;
        }
        setData(await res.json());
      })
      .catch(() => setStatusError("Failed to load admin audit status."));
  }, []);

  if (statusError) {
    return (
      <div className="max-w-[520px] mx-auto mt-16 p-8 rounded-xl bg-white border border-[#E6E5E1] text-center space-y-3">
        <Lock className="w-7 h-7 mx-auto text-[#71717A]" />
        <h1 className="text-[18px] font-semibold">Admin access required</h1>
        <p className="text-[13px] text-[#52525B]">{statusError}</p>
        <p className="text-[11px] font-mono text-[#71717A]">
          Set ADMIN_EMAIL in .env.local and register with that email to unlock admin controls.
        </p>
      </div>
    );
  }

  if (!data) {
    return <div className="text-[13px] text-[#71717A]">Loading security status...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
          Protected Admin Console (RBAC Verified)
        </div>
        <h1 className="text-[22px] font-semibold tracking-tight mt-0.5">Security Posture</h1>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Registered Users", val: data.stats.users },
          { label: "Total Leads", val: data.stats.leads },
          { label: "Active Sessions", val: data.stats.activeSessions },
          { label: "Suppressed Entries", val: data.stats.suppressedEntries },
        ].map((s) => (
          <div key={s.label} className="p-4 rounded-xl bg-white border border-[#E6E5E1]">
            <div className="text-[12px] text-[#71717A]">{s.label}</div>
            <div className="text-[26px] font-mono font-semibold tabular-nums mt-1">{s.val}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-white border border-[#E6E5E1] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6E5E1] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#047857]" />
          <h2 className="text-[14px] font-semibold">Active Security Controls</h2>
        </div>
        <div className="divide-y divide-[#ECECE9]">
          {Object.entries(data.controls).map(([k, v]) => (
            <div key={k} className="px-5 py-2.5 flex items-center justify-between gap-4 text-[12px]">
              <span className="font-mono text-[#52525B]">{k}</span>
              <span className="font-mono text-[#18181B] text-right">{String(v)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
