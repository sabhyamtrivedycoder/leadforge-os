"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Filter, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { CategoryPill, EmailStatusBadge, ModeBadge, PriorityBadge, ProvenanceBadge, StageBadge } from "@/components/Badges";
import { LeadInspector } from "@/components/LeadInspector";
import { CATEGORIES } from "@/lib/categories";
import type { AutomationMode, LeadRecord, LeadStage } from "@/lib/types";

export default function LeadsPage() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [mode, setMode] = useState("");
  const [priority, setPriority] = useState("");
  const [stage, setStage] = useState("");
  const [provenance, setProvenance] = useState("");
  const [showFilters, setShowFilters] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (category) qs.set("category", category);
      if (mode) qs.set("mode", mode);
      if (priority) qs.set("priority", priority);
      if (stage) qs.set("stage", stage);
      if (provenance) qs.set("provenance", provenance);
      const res = await fetch(`/api/leads?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setLeads(d.leads || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, category, mode, priority, stage, provenance]);

  useEffect(() => {
    const t = setTimeout(loadLeads, 150);
    return () => clearTimeout(t);
  }, [loadLeads]);

  const activeFilterCount = [category, mode, priority, stage, provenance].filter(Boolean).length;

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function bulkUpdate(patch: { mode?: AutomationMode; stage?: LeadStage }) {
    if (selectedIds.length === 0) return;
    await fetch("/api/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedIds, ...patch }),
    });
    setSelectedIds([]);
    await loadLeads();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
            Faceted Lead Index & Waterfall Inspector
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">
            Leads <span className="text-[#8A887F] font-mono text-[16px]">({leads.length})</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E4E3DC] text-[12px] font-medium hover:bg-[#F1F0EC] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}
          </button>
          <button
            onClick={() => { window.location.href = "/api/leads/export?format=csv"; }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E4E3DC] text-[12px] font-medium hover:bg-[#F1F0EC] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            onClick={() => { window.location.href = "/api/leads/export?format=jsonl"; }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141413] text-white text-[12px] font-medium hover:opacity-90 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export JSONL
          </button>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div className="px-4 py-2.5 rounded-lg bg-[#141413] text-white flex items-center justify-between gap-3 flex-wrap text-[12px]">
          <span className="font-mono">{selectedIds.length} lead(s) selected</span>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => bulkUpdate({ mode: "manual" })} className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 cursor-pointer">
              Set Manual
            </button>
            <button onClick={() => bulkUpdate({ mode: "semi_auto" })} className="px-2.5 py-1 rounded bg-[#FEF3C7] text-[#92400E] cursor-pointer">
              Set HITL
            </button>
            <button onClick={() => bulkUpdate({ mode: "auto" })} className="px-2.5 py-1 rounded bg-[#D9F99D] text-[#141413] cursor-pointer">
              Set Autopilot
            </button>
            <button onClick={() => bulkUpdate({ stage: "qualified" })} className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 cursor-pointer">
              Mark Qualified
            </button>
            <button onClick={() => setSelectedIds([])} className="p-1 hover:bg-white/10 rounded cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-start">
        {showFilters && (
          <aside className="w-full xl:w-[208px] shrink-0 p-3.5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold inline-flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5" /> Faceted Filters
              </span>
              {activeFilterCount > 0 && (
                <button
                  onClick={() => {
                    setCategory("");
                    setMode("");
                    setPriority("");
                    setStage("");
                    setProvenance("");
                  }}
                  className="text-[11px] text-[#2563EB] hover:underline cursor-pointer"
                >
                  Clear ({activeFilterCount})
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[#5C5B55] font-medium mb-1">Operating Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[12px] bg-[#FAFAF8]">
                <option value="">All modes</option>
                <option value="manual">Manual</option>
                <option value="semi_auto">HITL Co-Pilot</option>
                <option value="auto">Autopilot</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#5C5B55] font-medium mb-1">Category (10)</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[12px] bg-[#FAFAF8]">
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.shortName}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#5C5B55] font-medium mb-1">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[12px] bg-[#FAFAF8]">
                <option value="">All priorities</option>
                <option value="P0">P0 - Urgent</option>
                <option value="P1">P1 - High Impact</option>
                <option value="P2">P2 - Standard</option>
                <option value="P3">P3 - Low</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#5C5B55] font-medium mb-1">Stage</label>
              <select value={stage} onChange={(e) => setStage(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[12px] bg-[#FAFAF8]">
                <option value="">All stages</option>
                <option value="discovered">Discovered</option>
                <option value="audited">Audited</option>
                <option value="qualified">Qualified</option>
                <option value="pending_approval">Pending HITL</option>
                <option value="approved">Approved</option>
                <option value="sequenced">Sequenced</option>
                <option value="replied">Replied</option>
                <option value="won">Won</option>
                <option value="suppressed">Suppressed</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#5C5B55] font-medium mb-1">Provenance</label>
              <select value={provenance} onChange={(e) => setProvenance(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[12px] bg-[#FAFAF8]">
                <option value="">All sources</option>
                <option value="live_api">Live API</option>
                <option value="csv_import">CSV Import</option>
                <option value="manual">Manual Entry</option>
                <option value="demo_seed">Demo Seed</option>
              </select>
            </div>
          </aside>
        )}

        <div className="flex-1 min-w-0 rounded-xl bg-white border border-[#E4E3DC] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E4E3DC] flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#8A887F] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, domain, contact, niche, city..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E4E3DC] text-[13px] bg-[#FAFAF8] focus:outline-none focus:border-[#141413]"
              />
            </div>
            <button onClick={loadLeads} className="p-2 rounded-lg border border-[#E4E3DC] hover:bg-[#F1F0EC] cursor-pointer" title="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E3DC] bg-[#FAFAF8] text-[11px] font-mono uppercase text-[#8A887F]">
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={leads.length > 0 && selectedIds.length === leads.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? leads.map((l) => l.id) : [])}
                    />
                  </th>
                  <th className="p-3">Company / Domain</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Mode</th>
                  <th className="p-3">Score</th>
                  <th className="p-3">Priority</th>
                  <th className="p-3">Contact & Email</th>
                  <th className="p-3">Stage</th>
                  <th className="p-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E3DC] text-[13px]">
                {leads.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setActiveLeadId(l.id)}
                    className="hover:bg-[#FAFAF8] transition-colors cursor-pointer"
                  >
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(l.id)}
                        onChange={() => toggleSelect(l.id)}
                      />
                    </td>
                    <td className="p-3 min-w-[200px]">
                      <div className="font-medium text-[#141413]">{l.company_name}</div>
                      <div className="text-[11px] font-mono text-[#8A887F]">{l.canonical_domain || l.location || "-"}</div>
                    </td>
                    <td className="p-3"><CategoryPill slug={l.category} /></td>
                    <td className="p-3"><ModeBadge mode={l.mode} /></td>
                    <td className="p-3 font-mono font-semibold tabular-nums">{l.composite_score}</td>
                    <td className="p-3"><PriorityBadge priority={l.priority} /></td>
                    <td className="p-3 min-w-[190px]">
                      <div className="text-[12px] truncate max-w-[180px]">{l.email || "No email"}</div>
                      <div className="mt-0.5"><EmailStatusBadge status={l.email_status} /></div>
                    </td>
                    <td className="p-3"><StageBadge stage={l.stage} /></td>
                    <td className="p-3"><ProvenanceBadge provenance={l.provenance} /></td>
                  </tr>
                ))}
                {!loading && leads.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-[#8A887F] text-[13px]">
                      No leads match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <LeadInspector
        leadId={activeLeadId}
        onClose={() => setActiveLeadId(null)}
        onMutated={loadLeads}
      />
    </div>
  );
}
