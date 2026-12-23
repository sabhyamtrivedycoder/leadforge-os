"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, CheckSquare, Save, X } from "lucide-react";
import { CategoryPill, EmailStatusBadge, PriorityBadge } from "@/components/Badges";
import type { EmailStatus, PriorityTier } from "@/lib/types";

interface QueueItem {
  id: string;
  lead_id: string;
  company_name: string;
  canonical_domain: string | null;
  contact_name: string | null;
  email: string | null;
  email_status: EmailStatus;
  category: string;
  priority: PriorityTier;
  composite_score: number;
  confidence: number;
  verdict_reason: string;
  draft_channel: string;
  draft_subject: string | null;
  draft_body: string;
  estimated_credits: number;
  latest_audit: {
    http_status: number | null;
    ttfb_ms: number | null;
    tech_stack: string;
    flaws_json: string;
  } | null;
}

export default function QueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");
  const [refineIcp, setRefineIcp] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    const res = await fetch("/api/queue?status=pending", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setItems(d.items || []);
      setActiveIdx(0);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const active = items[activeIdx] || null;

  useEffect(() => {
    if (active) {
      setSubject(active.draft_subject || "");
      setBody(active.draft_body || "");
      setNote("");
    }
  }, [active]);

  const decide = useCallback(
    async (decision: "approve" | "reject" | "save_edit") => {
      if (!active) return;
      const res = await fetch(`/api/queue/${active.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          draft_subject: subject,
          draft_body: body,
          reviewer_note: note || undefined,
          refine_icp: refineIcp,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setFeedback(
          decision === "approve"
            ? `Approved ${active.company_name} -> Safe Outbox (${d.dispatch?.status || "queued"}).`
            : decision === "reject"
              ? `Rejected ${active.company_name}${refineIcp && note ? " and logged ICP refinement." : "."}`
              : `Saved draft edits for ${active.company_name}.`
        );
        await loadQueue();
      }
    },
    [active, subject, body, note, refineIcp, loadQueue]
  );

  // Keyboard shortcuts: J/K navigate, A approve, R reject
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key.toLowerCase() === "j") setActiveIdx((i) => Math.min(items.length - 1, i + 1));
      if (e.key.toLowerCase() === "k") setActiveIdx((i) => Math.max(0, i - 1));
      if (e.key.toLowerCase() === "a") decide("approve");
      if (e.key.toLowerCase() === "r") decide("reject");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items.length, decide]);

  let flaws: string[] = [];
  if (active?.latest_audit?.flaws_json) {
    try {
      flaws = JSON.parse(active.latest_audit.flaws_json);
    } catch {
      flaws = [];
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
            Semi-Automatic Mode | Human-in-the-Loop Gate
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">
            HITL Approval Queue <span className="text-[#8A887F] font-mono text-[16px]">({items.length})</span>
          </h1>
        </div>
        <div className="text-[11px] font-mono text-[#5C5B55] bg-white border border-[#E4E3DC] px-3 py-1.5 rounded-lg">
          Shortcuts: [J/K] Navigate | [A] Approve | [R] Reject
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[12px]">
          {feedback}
        </div>
      )}

      {items.length === 0 ? (
        <div className="p-12 rounded-xl bg-white border border-[#E4E3DC] text-center space-y-2">
          <CheckSquare className="w-8 h-8 mx-auto text-[#059669]" />
          <div className="text-[15px] font-semibold">Approval queue is clear</div>
          <p className="text-[13px] text-[#5C5B55]">
            Run a Semi-Auto discovery batch or tick the Autopilot Engine to populate new HITL review items.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="rounded-xl bg-white border border-[#E4E3DC] divide-y divide-[#E4E3DC] overflow-hidden">
            {items.map((it, idx) => (
              <button
                key={it.id}
                onClick={() => setActiveIdx(idx)}
                className={`w-full p-3.5 text-left transition-colors cursor-pointer ${
                  idx === activeIdx ? "bg-[#141413] text-white" : "hover:bg-[#FAFAF8]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-semibold text-[13px] truncate">{it.company_name}</span>
                  <span className={`font-mono text-[12px] ${idx === activeIdx ? "text-[#D9F99D]" : "text-[#141413]"}`}>
                    {it.composite_score}
                  </span>
                </div>
                <div className={`text-[11px] flex items-center gap-2 ${idx === activeIdx ? "text-white/70" : "text-[#8A887F]"}`}>
                  <span>{it.priority}</span>
                  <span>{Math.round(it.confidence * 100)}% conf</span>
                  <span className="truncate">{it.canonical_domain}</span>
                </div>
              </button>
            ))}
          </div>

          {active && (
            <div className="lg:col-span-2 p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap border-b border-[#E4E3DC] pb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <PriorityBadge priority={active.priority} />
                    <CategoryPill slug={active.category} />
                    <EmailStatusBadge status={active.email_status} />
                  </div>
                  <h2 className="text-[19px] font-semibold">{active.company_name}</h2>
                  <div className="text-[12px] text-[#5C5B55] font-mono">
                    {active.contact_name || "Team"} | {active.email || "No email"} | {active.canonical_domain}
                  </div>
                </div>
                <div className="text-right font-mono text-[12px]">
                  <div>Score: <strong>{active.composite_score}</strong>/100</div>
                  <div className="text-[#8A887F]">Conf: {Math.round(active.confidence * 100)}%</div>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] space-y-1.5">
                <div className="text-[11px] font-mono uppercase text-[#8A887F]">Explainable Fit Verdict</div>
                <p className="text-[13px]">{active.verdict_reason}</p>
                {flaws.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {flaws.map((f, i) => (
                      <span key={i} className="text-[11px] px-2 py-0.5 rounded bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                        {f}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-mono uppercase text-[#8A887F]">Draft Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] text-[13px]"
                />
                <label className="block text-[11px] font-mono uppercase text-[#8A887F] pt-1">Draft Message</label>
                <textarea
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full p-3 rounded-lg border border-[#E4E3DC] text-[13px] leading-relaxed"
                />
              </div>

              <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] space-y-2">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional reviewer note / ICP feedback (used if rejected)..."
                  className="w-full px-3 py-1.5 rounded border border-[#E4E3DC] bg-white text-[12px]"
                />
                <label className="flex items-center gap-2 text-[12px] text-[#5C5B55]">
                  <input type="checkbox" checked={refineIcp} onChange={(e) => setRefineIcp(e.target.checked)} />
                  Log rejection reason into campaign ICP refinement feedback loop
                </label>
              </div>

              <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-[#E4E3DC]">
                <button
                  onClick={() => decide("approve")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] text-white text-[13px] font-medium hover:opacity-90 cursor-pointer"
                >
                  <Check className="w-4 h-4" /> Approve & Dispatch to Safe Outbox
                </button>
                <button
                  onClick={() => decide("save_edit")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E4E3DC] text-[13px] font-medium hover:bg-[#F1F0EC] cursor-pointer"
                >
                  <Save className="w-4 h-4" /> Save Draft
                </button>
                <button
                  onClick={() => decide("reject")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FECACA] text-[#B91C1C] text-[13px] font-medium hover:bg-[#FEF2F2] ml-auto cursor-pointer"
                >
                  <X className="w-4 h-4" /> Reject
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
