"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Pause, Play, RefreshCw, RotateCcw } from "lucide-react";
import { ModeBadge } from "@/components/Badges";
import type { AutomationMode } from "@/lib/types";

interface Campaign {
  id: string;
  name: string;
  category: string;
  mode: AutomationMode;
  confidence_threshold: number;
  daily_send_cap: number;
  send_window_start: number;
  send_window_end: number;
  status: "active" | "paused" | "stopped";
  lead_count: number;
  sent_today: number;
  icp_refinements_json: string;
}

interface JobRow {
  id: string;
  job_type: string;
  company_name: string | null;
  campaign_name: string | null;
  state: string;
  attempts: number;
  max_attempts: number;
  idempotency_key: string;
  error_message: string | null;
  result_json: string | null;
  created_at: string;
}

const PIPELINE_STAGES = [
  "Discover",
  "Normalize & Dedup",
  "Waterfall Enrich",
  "Qualify & Gate",
  "Personalize",
  "Guarded Dispatch",
];

export default function OrchestratorPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [ticking, setTicking] = useState(false);
  const [tickResult, setTickResult] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [cRes, jRes] = await Promise.all([
      fetch("/api/campaigns", { cache: "no-store" }),
      fetch("/api/jobs", { cache: "no-store" }),
    ]);
    if (cRes.ok) {
      const cd = await cRes.json();
      setCampaigns(cd.campaigns || []);
    }
    if (jRes.ok) {
      const jd = await jRes.json();
      setJobs(jd.jobs || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function runTick() {
    setTicking(true);
    setTickResult(null);
    try {
      const res = await fetch("/api/orchestrator/tick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxJobs: 8, ignoreSendingWindow: true }),
      });
      const d = await res.json();
      if (d.haltedByKillSwitch) {
        setTickResult("Halted: Global Kill Switch is ACTIVE.");
      } else {
        setTickResult(
          `Processed ${d.processed} job(s): ${d.completed} completed, ${d.awaitingHuman} escalated to HITL, ${d.failed} failed.`
        );
      }
      await loadAll();
    } finally {
      setTicking(false);
    }
  }

  async function toggleCampaign(c: Campaign) {
    const nextStatus = c.status === "active" ? "paused" : "active";
    await fetch("/api/campaigns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, status: nextStatus }),
    });
    await loadAll();
  }

  async function retryJob(jobId: string) {
    await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry_dead_letter", jobId }),
    });
    await loadAll();
  }

  const stateBadge = (st: string) => {
    const cls =
      st === "completed"
        ? "bg-[#ECFDF5] text-[#065F46]"
        : st === "awaiting_human"
          ? "bg-[#FEF3C7] text-[#92400E]"
          : st === "queued"
            ? "bg-[#EFF6FF] text-[#1D4ED8]"
            : st === "dead_letter" || st === "failed"
              ? "bg-[#FEF2F2] text-[#B91C1C]"
              : "bg-[#F1F0EC] text-[#5C5B55]";
    return <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${cls}`}>{st}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
            Durable SQLite State Machine | Idempotent Job Queue
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">Autopilot Engine</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E4E3DC] text-[12px] font-medium cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={runTick}
            disabled={ticking}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-[#D9F99D] text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4" /> {ticking ? "Running Tick..." : "Run Orchestrator Tick"}
          </button>
        </div>
      </div>

      {tickResult && (
        <div className="px-4 py-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[12px] font-medium">
          {tickResult}
        </div>
      )}

      {/* Visual 6-stage Pipeline DAG */}
      <div className="p-4 rounded-xl bg-white border border-[#E4E3DC] overflow-x-auto">
        <div className="text-[11px] font-mono uppercase text-[#8A887F] mb-3">Execution Pipeline DAG</div>
        <div className="flex items-center gap-2 min-w-[780px]">
          {PIPELINE_STAGES.map((stage, i) => (
            <React.Fragment key={stage}>
              <div className="flex-1 px-3 py-2.5 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] text-center">
                <div className="text-[10px] font-mono text-[#8A887F]">0{i + 1}</div>
                <div className="text-[12px] font-semibold mt-0.5">{stage}</div>
              </div>
              {i < PIPELINE_STAGES.length - 1 && <ArrowRight className="w-4 h-4 text-[#8A887F] shrink-0" />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Active Campaigns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {campaigns.map((c) => {
          let refinements: string[] = [];
          try {
            refinements = JSON.parse(c.icp_refinements_json || "[]");
          } catch {
            refinements = [];
          }
          return (
            <div key={c.id} className="p-4 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <ModeBadge mode={c.mode} />
                  <h3 className="text-[14px] font-semibold mt-1.5">{c.name}</h3>
                </div>
                <button
                  onClick={() => toggleCampaign(c)}
                  className="p-1.5 rounded-lg border border-[#E4E3DC] hover:bg-[#F1F0EC] cursor-pointer"
                  title={c.status === "active" ? "Pause" : "Resume"}
                >
                  {c.status === "active" ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-[#5C5B55]">
                <div className="p-2 rounded bg-[#FAFAF8] border border-[#E4E3DC]">
                  <div>Leads</div>
                  <div className="text-[14px] text-[#141413] font-semibold">{c.lead_count}</div>
                </div>
                <div className="p-2 rounded bg-[#FAFAF8] border border-[#E4E3DC]">
                  <div>Daily Cap</div>
                  <div className="text-[14px] text-[#141413] font-semibold">{c.sent_today}/{c.daily_send_cap}</div>
                </div>
                <div className="p-2 rounded bg-[#FAFAF8] border border-[#E4E3DC]">
                  <div>Conf Gate</div>
                  <div className="text-[13px] text-[#141413] font-semibold">{Math.round(c.confidence_threshold * 100)}%</div>
                </div>
                <div className="p-2 rounded bg-[#FAFAF8] border border-[#E4E3DC]">
                  <div>Window</div>
                  <div className="text-[13px] text-[#141413] font-semibold">{c.send_window_start}:00-{c.send_window_end}:00</div>
                </div>
              </div>
              {refinements.length > 0 && (
                <div className="text-[11px] text-[#92400E] bg-[#FEF3C7] px-2.5 py-1.5 rounded">
                  {refinements.length} ICP refinement(s) logged from HITL feedback
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Durable Job Queue Table */}
      <div className="rounded-xl bg-white border border-[#E4E3DC] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E3DC] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Durable Job Queue & Trace Log</h2>
          <span className="text-[11px] font-mono text-[#8A887F]">{jobs.length} job(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#E4E3DC] bg-[#FAFAF8] text-[11px] font-mono uppercase text-[#8A887F]">
                <th className="p-3">Job Type</th>
                <th className="p-3">Lead</th>
                <th className="p-3">Campaign</th>
                <th className="p-3">State</th>
                <th className="p-3">Attempts</th>
                <th className="p-3">Idempotency Key</th>
                <th className="p-3">Result / Error</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E3DC]">
              {jobs.map((j) => (
                <tr key={j.id} className="hover:bg-[#FAFAF8]">
                  <td className="p-3 font-mono font-semibold">{j.job_type}</td>
                  <td className="p-3">{j.company_name || "-"}</td>
                  <td className="p-3 text-[#5C5B55]">{j.campaign_name || "-"}</td>
                  <td className="p-3">{stateBadge(j.state)}</td>
                  <td className="p-3 font-mono tabular-nums">{j.attempts}/{j.max_attempts}</td>
                  <td className="p-3 font-mono text-[11px] text-[#8A887F]">{j.idempotency_key.slice(0, 12)}...</td>
                  <td className="p-3 font-mono text-[11px] text-[#5C5B55] max-w-[240px] truncate">
                    {j.error_message || j.result_json || "-"}
                  </td>
                  <td className="p-3">
                    {(j.state === "dead_letter" || j.state === "failed") && (
                      <button
                        onClick={() => retryJob(j.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E4E3DC] hover:bg-[#F1F0EC] text-[11px] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
