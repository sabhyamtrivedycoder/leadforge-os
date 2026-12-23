"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { CategoryPill, ModeBadge, PriorityBadge } from "@/components/Badges";
import { LeadInspector } from "@/components/LeadInspector";
import type { LeadRecord, LeadStage } from "@/lib/types";

const COLUMNS: Array<{ stage: LeadStage; label: string }> = [
  { stage: "discovered", label: "Discovered" },
  { stage: "audited", label: "Audited" },
  { stage: "qualified", label: "Qualified" },
  { stage: "pending_approval", label: "Pending HITL" },
  { stage: "approved", label: "Approved" },
  { stage: "sequenced", label: "Sequenced" },
  { stage: "replied", label: "Replied" },
  { stage: "won", label: "Won" },
];

export default function PipelinePage() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    const res = await fetch("/api/leads", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setLeads((d.leads || []).filter((l: LeadRecord) => l.stage !== "suppressed"));
    }
  }, []);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  async function advanceStage(lead: LeadRecord) {
    const idx = COLUMNS.findIndex((c) => c.stage === lead.stage);
    if (idx < 0 || idx >= COLUMNS.length - 1) return;
    const nextStage = COLUMNS[idx + 1].stage;
    await fetch(`/api/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: nextStage }),
    });
    await loadLeads();
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
          Twenty-Style Stage Kanban
        </div>
        <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">Pipeline Board</h1>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {COLUMNS.map((col, colIdx) => {
          const colLeads = leads.filter((l) => l.stage === col.stage);
          return (
            <div key={col.stage} className="w-[264px] shrink-0 rounded-xl bg-[#EFEFED] border border-[#E4E3DC] p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between px-1.5 py-1">
                <span className="text-[12px] font-semibold text-[#141413]">{col.label}</span>
                <span className="text-[11px] font-mono text-[#5C5B55] bg-white px-1.5 py-0.5 rounded border border-[#E4E3DC]">
                  {colLeads.length}
                </span>
              </div>
              <div className="space-y-2 min-h-[120px]">
                {colLeads.map((l) => (
                  <div
                    key={l.id}
                    onClick={() => setActiveLeadId(l.id)}
                    className="p-3 rounded-lg bg-white border border-[#E4E3DC] hover:border-[#141413] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PriorityBadge priority={l.priority} />
                      <span className="font-mono text-[12px] font-semibold tabular-nums">{l.composite_score}</span>
                    </div>
                    <div className="text-[13px] font-semibold leading-snug">{l.company_name}</div>
                    <div className="flex flex-wrap gap-1">
                      <CategoryPill slug={l.category} />
                      <ModeBadge mode={l.mode} />
                    </div>
                    {colIdx < COLUMNS.length - 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          advanceStage(l);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-[#E4E3DC] text-[11px] text-[#5C5B55] hover:bg-[#F1F0EC] cursor-pointer"
                      >
                        Move to {COLUMNS[colIdx + 1].label} <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <LeadInspector leadId={activeLeadId} onClose={() => setActiveLeadId(null)} onMutated={loadLeads} />
    </div>
  );
}
