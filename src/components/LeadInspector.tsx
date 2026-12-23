"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { CategoryPill, EmailStatusBadge, ModeBadge, PriorityBadge, ProvenanceBadge, StageBadge } from "@/components/Badges";
import type { AutomationMode, LeadAuditRecord, LeadRecord, LeadStage, WaterfallTraceRecord } from "@/lib/types";

interface DraftSet {
  email: { subject: string; body: string; compliance_footer: string };
  whatsapp: { body: string };
  linkedin: { body: string };
}

export function LeadInspector({
  leadId,
  onClose,
  onMutated,
}: {
  leadId: string | null;
  onClose: () => void;
  onMutated: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "waterfall" | "audit" | "outreach">("overview");
  const [loading, setLoading] = useState(false);
  const [runningAudit, setRunningAudit] = useState(false);
  const [channel, setChannel] = useState<"email" | "whatsapp" | "linkedin">("email");
  const [lead, setLead] = useState<LeadRecord | null>(null);
  const [audits, setAudits] = useState<LeadAuditRecord[]>([]);
  const [traces, setTraces] = useState<WaterfallTraceRecord[]>([]);
  const [drafts, setDrafts] = useState<DraftSet | null>(null);
  const [dryRunEst, setDryRunEst] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/leads/${leadId}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setLead(data.lead);
      setAudits(data.audits || []);
      setTraces(data.traces || []);
      setDrafts(data.drafts || null);
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    setDryRunEst(null);
    loadDetail();
  }, [loadDetail]);

  if (!leadId) return null;

  async function updateField(patch: Partial<{ mode: AutomationMode; stage: LeadStage; suppressed: number }>) {
    await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    await loadDetail();
    onMutated();
  }

  async function runLiveAudit() {
    setRunningAudit(true);
    try {
      await fetch(`/api/leads/${leadId}/audit`, { method: "POST" });
      await loadDetail();
      onMutated();
      setTab("waterfall");
    } finally {
      setRunningAudit(false);
    }
  }

  async function runDryRunEstimate() {
    const res = await fetch(`/api/leads/${leadId}/enrich?dryRun=true`, { method: "POST" });
    if (res.ok) {
      const d = await res.json();
      setDryRunEst(`Est. ${d.estimatedCredits} data credit(s), ${d.actionsSpent} action(s), ${d.creditsSaved} saved via upstream match.`);
    }
  }

  async function gdprErase() {
    await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
    onMutated();
    onClose();
  }

  const latestAudit = audits[0] || null;
  let flaws: string[] = [];
  let mxRecords: string[] = [];
  let framework: { framework?: string; fields?: Record<string, string> } = {};
  try {
    flaws = latestAudit ? JSON.parse(latestAudit.flaws_json || "[]") : [];
    mxRecords = latestAudit ? JSON.parse(latestAudit.mx_records_json || "[]") : [];
    framework = lead ? JSON.parse(lead.framework_json || "{}") : {};
  } catch {
    flaws = [];
  }

  const totalSaved = traces.reduce((acc, t) => acc + (t.credits_saved || 0), 0);
  const totalSpent = traces.reduce((acc, t) => acc + (t.credits_spent || 0), 0);

  function copyDraft() {
    if (!drafts) return;
    const text =
      channel === "email"
        ? `Subject: ${drafts.email.subject}\n\n${drafts.email.body}\n\n${drafts.email.compliance_footer}`
        : drafts[channel].body;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20" onClick={onClose}>
      <aside
        className="w-full max-w-[600px] bg-white h-full border-l border-[#E4E3DC] shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E4E3DC] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {lead && <PriorityBadge priority={lead.priority} />}
              {lead && <ModeBadge mode={lead.mode} />}
              {lead && <ProvenanceBadge provenance={lead.provenance} />}
            </div>
            <h2 className="text-[18px] font-semibold tracking-tight truncate">
              {lead?.company_name || "Loading lead..."}
            </h2>
            <div className="text-[12px] text-[#5C5B55] flex items-center gap-2 mt-0.5">
              <span>{lead?.canonical_domain || "No domain"}</span>
              {lead?.website_url && (
                <a
                  href={lead.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F1F0EC] text-[#5C5B55] cursor-pointer"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2 border-b border-[#E4E3DC] flex items-center gap-1 bg-[#FAFAF8] overflow-x-auto">
          {(
            [
              { id: "overview", label: "Verdict & Fit" },
              { id: "waterfall", label: `Waterfall (${traces.length})` },
              { id: "audit", label: "Audit & DNS" },
              { id: "outreach", label: "Outreach Studio" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id ? "bg-white text-[#141413] border border-[#E4E3DC] shadow-xs" : "text-[#5C5B55] hover:text-[#141413]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && !lead && <div className="text-[13px] text-[#8A887F]">Loading record...</div>}

          {lead && tab === "overview" && (
            <>
              <div className="p-4 rounded-xl bg-[#FAFAF8] border border-[#E4E3DC]">
                <div className="text-[11px] font-mono uppercase text-[#8A887F] mb-1">
                  Explainable Qualification Verdict
                </div>
                <p className="text-[13px] leading-relaxed text-[#141413]">{lead.verdict_reason}</p>
                <div className="grid grid-cols-4 gap-2 mt-4">
                  {[
                    { label: "Composite", val: lead.composite_score, cls: "bg-[#141413] text-white" },
                    { label: "ICP Fit", val: lead.fit_score, cls: "bg-white border border-[#E4E3DC]" },
                    { label: "Digital Gap", val: lead.gap_score, cls: "bg-white border border-[#E4E3DC]" },
                    { label: "Intent", val: lead.intent_score, cls: "bg-white border border-[#E4E3DC]" },
                  ].map((m) => (
                    <div key={m.label} className={`p-2.5 rounded-lg ${m.cls}`}>
                      <div className="text-[10px] opacity-75">{m.label}</div>
                      <div className="text-[18px] font-mono font-semibold tabular-nums">{m.val}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div className="p-3 rounded-lg border border-[#E4E3DC]">
                  <div className="text-[11px] text-[#8A887F] mb-1">Contact</div>
                  <div className="font-medium">{lead.contact_name || "Unassigned"}</div>
                  <div className="text-[12px] text-[#5C5B55]">{lead.contact_role || "Role pending"}</div>
                  <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[12px] truncate">{lead.email || "No email"}</span>
                    <EmailStatusBadge status={lead.email_status} />
                  </div>
                  {lead.phone && <div className="font-mono text-[12px] text-[#5C5B55] mt-1">{lead.phone}</div>}
                </div>
                <div className="p-3 rounded-lg border border-[#E4E3DC] space-y-2">
                  <div className="text-[11px] text-[#8A887F]">Classification</div>
                  <div className="flex flex-wrap gap-1.5">
                    <CategoryPill slug={lead.category} />
                    <StageBadge stage={lead.stage} />
                  </div>
                  <div className="text-[12px] text-[#5C5B55]">
                    {lead.location || "Location pending"} {lead.ticket_estimate ? `| ${lead.ticket_estimate}` : ""}
                  </div>
                  <div className="text-[11px] text-[#8A887F] font-mono">
                    Confidence: {Math.round(lead.confidence * 100)}% | {lead.compliance_region}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-[#E4E3DC] flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[12px] font-medium text-[#5C5B55]">Operating Mode</div>
                <div className="flex gap-1">
                  {(["manual", "semi_auto", "auto"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => updateField({ mode: m })}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                        lead.mode === m
                          ? "bg-[#141413] text-white border-[#141413]"
                          : "bg-white text-[#5C5B55] border-[#E4E3DC] hover:bg-[#F1F0EC]"
                      }`}
                    >
                      {m === "manual" ? "Manual" : m === "semi_auto" ? "HITL" : "Autopilot"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-[#E4E3DC] rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-[#FAFAF8] border-b border-[#E4E3DC] text-[11px] font-mono uppercase text-[#5C5B55]">
                  {framework.framework || "BANT"} Qualification Snapshot
                </div>
                <div className="divide-y divide-[#E4E3DC]">
                  {Object.entries(framework.fields || {}).map(([k, v]) => (
                    <div key={k} className="px-3 py-2 flex justify-between text-[12px] gap-4">
                      <span className="text-[#5C5B55] font-medium">{k}</span>
                      <span className="text-[#141413] text-right">{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E4E3DC]">
                <button
                  onClick={runLiveAudit}
                  disabled={runningAudit}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141413] text-white text-[12px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {runningAudit ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  Run Live Audit & Waterfall
                </button>
                <button
                  onClick={runDryRunEstimate}
                  className="px-3 py-2 rounded-lg border border-[#E4E3DC] text-[12px] font-medium hover:bg-[#F1F0EC] cursor-pointer"
                >
                  Dry-Run Credit Estimate
                </button>
                <button
                  onClick={gdprErase}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#FECACA] text-[#B91C1C] text-[12px] font-medium hover:bg-[#FEF2F2] ml-auto cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> GDPR Erase
                </button>
              </div>
              {dryRunEst && (
                <div className="text-[12px] p-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">
                  {dryRunEst}
                </div>
              )}
            </>
          )}

          {lead && tab === "waterfall" && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0]">
                  <div className="text-[11px] text-[#065F46]">Credits Saved</div>
                  <div className="text-[18px] font-mono font-semibold text-[#065F46] tabular-nums">{totalSaved}</div>
                </div>
                <div className="p-3 rounded-lg bg-white border border-[#E4E3DC]">
                  <div className="text-[11px] text-[#5C5B55]">Credits Spent</div>
                  <div className="text-[18px] font-mono font-semibold tabular-nums">{totalSpent}</div>
                </div>
                <div className="p-3 rounded-lg bg-white border border-[#E4E3DC]">
                  <div className="text-[11px] text-[#5C5B55]">Cascade Steps</div>
                  <div className="text-[18px] font-mono font-semibold tabular-nums">{traces.length}</div>
                </div>
              </div>

              <div className="space-y-2">
                {traces.map((t) => {
                  const Icon =
                    t.status === "hit"
                      ? CheckCircle2
                      : t.status === "skipped_shortcircuit"
                        ? SkipForward
                        : t.status === "miss"
                          ? XCircle
                          : ShieldAlert;
                  const color =
                    t.status === "hit"
                      ? "text-[#059669]"
                      : t.status === "skipped_shortcircuit"
                        ? "text-[#2563EB]"
                        : t.status === "error" || t.status === "blocked"
                          ? "text-[#B45309]"
                          : "text-[#8A887F]";
                  return (
                    <div key={t.id} className="p-3 rounded-lg border border-[#E4E3DC] bg-white">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${color}`} />
                          <span className="font-mono text-[12px] font-semibold">
                            {t.step_order}. {t.provider}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-[#8A887F] tabular-nums">
                          <span>{t.latency_ms}ms</span>
                          {t.credits_saved > 0 && (
                            <span className="text-[#059669] bg-[#ECFDF5] px-1.5 py-0.5 rounded">
                              -{t.credits_saved} saved
                            </span>
                          )}
                          {t.credits_spent > 0 && (
                            <span className="text-[#1D4ED8] bg-[#EFF6FF] px-1.5 py-0.5 rounded">
                              {t.credits_spent} cr
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[12px] text-[#5C5B55] mt-1.5">{t.summary}</p>
                    </div>
                  );
                })}
                {traces.length === 0 && (
                  <div className="p-6 text-center text-[13px] text-[#8A887F] border border-dashed border-[#E4E3DC] rounded-lg">
                    No waterfall receipt yet. Run a live audit to generate step-by-step provenance.
                  </div>
                )}
              </div>
            </div>
          )}

          {lead && tab === "audit" && (
            <div className="space-y-4">
              {!latestAudit ? (
                <div className="p-6 text-center text-[13px] text-[#8A887F] border border-dashed border-[#E4E3DC] rounded-lg">
                  No website/DNS audit stored yet.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2 text-[12px]">
                    <div className="p-3 rounded-lg border border-[#E4E3DC]">
                      <div className="text-[#8A887F] text-[11px]">HTTP Status</div>
                      <div className="font-mono text-[16px] font-semibold tabular-nums">
                        {latestAudit.http_status ?? "-"}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-[#E4E3DC]">
                      <div className="text-[#8A887F] text-[11px]">TTFB</div>
                      <div className="font-mono text-[16px] font-semibold tabular-nums">
                        {latestAudit.ttfb_ms ?? "-"} ms
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-[#E4E3DC]">
                      <div className="text-[#8A887F] text-[11px]">HTML Payload</div>
                      <div className="font-mono text-[16px] font-semibold tabular-nums">
                        {latestAudit.html_kb ?? "-"} KB
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-[#E4E3DC] space-y-1.5 text-[12px]">
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">Tech Stack</span>
                      <span className="font-mono font-medium">{latestAudit.tech_stack}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">Mobile Viewport</span>
                      <span>{latestAudit.has_viewport ? "Present" : "Missing"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">OpenGraph Preview</span>
                      <span>{latestAudit.has_og_tags ? "Present" : "Missing"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">Copyright Footer</span>
                      <span className="font-mono">{latestAudit.copyright_year || "Not detected"}</span>
                    </div>
                    {latestAudit.ssl_error && (
                      <div className="flex justify-between text-[#B91C1C]">
                        <span>SSL/TLS Error</span>
                        <span className="font-mono">{latestAudit.ssl_error}</span>
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg border border-[#E4E3DC] space-y-1.5 text-[12px]">
                    <div className="flex items-center gap-1.5 font-medium text-[#141413] mb-1">
                      <ShieldCheck className="w-4 h-4 text-[#059669]" /> DNS Email Security Posture
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">MX Records</span>
                      <span className="font-mono">{latestAudit.mx_valid ? `Valid (${mxRecords.length})` : "Missing"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">SPF Record</span>
                      <span className="font-mono">
                        {latestAudit.spf_present
                          ? `Present (${latestAudit.spf_lookup_count ?? 0}/10 lookups)`
                          : "Missing"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C5B55]">DMARC Policy</span>
                      <span className="font-mono uppercase">{latestAudit.dmarc_policy || "missing"}</span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-mono uppercase text-[#8A887F] mb-2">
                      Detected Digital Gaps ({flaws.length})
                    </div>
                    {flaws.length === 0 ? (
                      <div className="text-[12px] text-[#059669]">No critical site/DNS flaws detected.</div>
                    ) : (
                      <ul className="space-y-1.5">
                        {flaws.map((f, i) => (
                          <li
                            key={i}
                            className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12px]"
                          >
                            {f}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {lead && tab === "outreach" && drafts && (
            <div className="space-y-3">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: "email", label: "Email" },
                    { id: "whatsapp", label: "WhatsApp" },
                    { id: "linkedin", label: "LinkedIn" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setChannel(c.id)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer ${
                      channel === c.id
                        ? "bg-[#141413] text-white border-[#141413]"
                        : "bg-white text-[#5C5B55] border-[#E4E3DC]"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {channel === "email" && (
                <div className="p-3 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
                  <div className="text-[11px] text-[#8A887F]">Subject</div>
                  <div className="text-[13px] font-medium mt-0.5">{drafts.email.subject}</div>
                </div>
              )}
              <div className="p-3 rounded-lg border border-[#E4E3DC] bg-white whitespace-pre-wrap text-[13px] leading-relaxed">
                {drafts[channel].body}
              </div>
              {channel === "email" && drafts.email.compliance_footer && (
                <div className="p-3 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8] whitespace-pre-wrap text-[11px] font-mono text-[#5C5B55]">
                  {drafts.email.compliance_footer}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={copyDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141413] text-white text-[12px] font-medium cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> {copied ? "Copied" : "Copy Script"}
                </button>
                {channel === "email" && lead.email && (
                  <a
                    href={`mailto:${lead.email}?subject=${encodeURIComponent(drafts.email.subject)}&body=${encodeURIComponent(drafts.email.body)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E4E3DC] text-[12px] font-medium hover:bg-[#F1F0EC]"
                  >
                    <Mail className="w-3.5 h-3.5" /> Open Mail Client
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
