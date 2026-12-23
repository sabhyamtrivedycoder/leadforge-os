"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Hand,
  Loader2,
  Play,
  Search,
  Sparkles,
} from "lucide-react";
import { CATEGORIES } from "@/lib/categories";
import type { AutomationMode, CategorySlug } from "@/lib/types";

const CONNECTORS = [
  { id: "hackernews", label: "Hacker News Algolia (Show HN / Hiring)", defaultQuery: "saas" },
  { id: "yc_oss", label: "YC OSS Startup Index (Hiring)", defaultQuery: "ai" },
  { id: "github", label: "GitHub Public REST API (Repos & Orgs)", defaultQuery: "lead generation" },
  { id: "overpass", label: "OpenStreetMap Overpass (Local Businesses)", defaultQuery: "dentist" },
  { id: "sec_edgar", label: "SEC EDGAR Public Filings (10-K ABM)", defaultQuery: "software" },
] as const;

export default function DiscoverPage() {
  const [tab, setTab] = useState<"manual" | "semi_auto" | "auto">("semi_auto");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [briefBanner, setBriefBanner] = useState<string | null>(null);

  // Manual entry state
  const [manualForm, setManualForm] = useState({
    company_name: "",
    website_url: "",
    contact_name: "",
    email: "",
    phone: "",
    category: "local_smb" as CategorySlug,
    location: "",
  });
  const [manualMsg, setManualMsg] = useState<string | null>(null);

  // Dork builder state
  const [dorkCity, setDorkCity] = useState("Gurugram");
  const [dorkNiche, setDorkNiche] = useState("Cosmetic Dentist");
  const [dorkCat, setDorkCat] = useState<CategorySlug>("local_smb");
  const [dorks, setDorks] = useState<Array<{ label: string; platform: string; query: string; searchUrl: string }>>([]);

  // CSV Import state
  const [csvText, setCsvText] = useState("");
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);

  // Live connector discovery state
  const [connector, setConnector] = useState<string>("hackernews");
  const [discCat, setDiscCat] = useState<CategorySlug>("b2b_saas");
  const [discQuery, setDiscQuery] = useState("saas");
  const [discLocation, setDiscLocation] = useState("New Delhi");
  const [discLimit, setDiscLimit] = useState(6);
  const [discMode, setDiscMode] = useState<AutomationMode>("semi_auto");
  const [discLoading, setDiscLoading] = useState(false);
  const [discResult, setDiscResult] = useState<{
    foundCount?: number;
    insertedCount?: number;
    duplicateCount?: number;
    latencyMs?: number;
    error?: string;
    warning?: string;
    candidates?: Array<{ company_name: string; website_url: string | null; source_type: string; signals: string[] }>;
  } | null>(null);

  // Autopilot Campaign Builder
  const [camp, setCamp] = useState({
    name: "Q1 Signal-Led SaaS Pipeline",
    category: "b2b_saas" as CategorySlug,
    mode: "auto" as AutomationMode,
    product_brief: "Modern lead gen & technical audit services",
    target_brief: "Fresh Show HN and YC startups with active hiring signals",
    confidence_threshold: 0.72,
    credit_budget_cap: 300,
    daily_send_cap: 35,
    send_window_start: 9,
    send_window_end: 18,
  });
  const [campMsg, setCampMsg] = useState<string | null>(null);

  React.useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setRemaining(d.user.leads_remaining);
        const p = d?.profile;
        if (p) {
          setDiscCat(p.target_category as CategorySlug);
          if (p.target_location) setDiscLocation(p.target_location);
          if (p.operating_mode) {
            setDiscMode(p.operating_mode);
            setTab(p.operating_mode);
          }
          setBriefBanner(`Pre-filled from your Target Brief: ${p.ideal_customer} (${p.target_location})`);
        }
      })
      .catch(() => null);
  }, []);

  async function submitManualLead(e: React.FormEvent) {
    e.preventDefault();
    setManualMsg(null);
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...manualForm, mode: "manual" }),
    });
    const d = await res.json();
    if (res.ok) {
      setManualMsg(`Created manual lead "${d.lead.company_name}" (Score ${d.lead.composite_score}).`);
      if (typeof d.remaining === "number") {
        setRemaining(d.remaining);
        window.dispatchEvent(new Event("leadforge:refresh-auth"));
      }
      setManualForm({ company_name: "", website_url: "", contact_name: "", email: "", phone: "", category: manualForm.category, location: "" });
    } else {
      setManualMsg(`Error: ${d.error}`);
    }
  }

  async function generateDorks() {
    const res = await fetch("/api/dorks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: dorkCat, city: dorkCity, niche: dorkNiche }),
    });
    const d = await res.json();
    setDorks(d.queries || []);
  }

  async function runCsvImport(useSampleDossier: boolean) {
    setCsvLoading(true);
    setCsvMsg(null);
    try {
      const res = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvText,
          useSampleDossier,
          defaultCategory: "auto",
          mode: tab === "auto" ? "auto" : "semi_auto",
          skipDuplicates: true,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        setCsvMsg(`Parsed ${d.parsedRows} rows: inserted ${d.insertedCount} lead(s), skipped ${d.duplicateCount} duplicate(s).`);
        if (typeof d.remainingLeads === "number") {
          setRemaining(d.remainingLeads);
          window.dispatchEvent(new Event("leadforge:refresh-auth"));
        }
      } else {
        setCsvMsg(`Import error: ${d.error}`);
      }
    } finally {
      setCsvLoading(false);
    }
  }

  async function runLiveDiscovery() {
    setDiscLoading(true);
    setDiscResult(null);
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connector,
          category: discCat,
          query: discQuery,
          location: discLocation,
          limit: discLimit,
          mode: discMode,
          saveResults: true,
          autoEnqueue: discMode !== "manual",
        }),
      });
      const d = await res.json();
      setDiscResult(d);
      if (typeof d.remainingLeads === "number") {
        setRemaining(d.remainingLeads);
        window.dispatchEvent(new Event("leadforge:refresh-auth"));
      }
    } catch (err) {
      setDiscResult({ error: (err as Error).message });
    } finally {
      setDiscLoading(false);
    }
  }

  async function createCampaign(e: React.FormEvent) {
    e.preventDefault();
    setCampMsg(null);
    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(camp),
    });
    const d = await res.json();
    if (res.ok) {
      setCampMsg(`Created ${d.campaign.mode} campaign "${d.campaign.name}".`);
    } else {
      setCampMsg(`Error: ${d.error}`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
            10 Industry Categories | Real Public Sources
          </div>
          <h1 className="text-[22px] font-semibold tracking-tight mt-0.5">Discovery</h1>
        </div>
        {remaining !== null && (
          <div className="text-[12px] font-mono px-3 py-1.5 rounded-md bg-white border border-[#E6E5E1] text-[#18181B]">
            {remaining} lead credit(s) remaining{" "}
            <Link href="/pricing" className="text-[#1D4ED8] ml-1 hover:underline">Plans</Link>
          </div>
        )}
      </div>
      {briefBanner && (
        <div className="px-3.5 py-2.5 rounded-lg bg-white border border-[#E6E5E1] text-[12px] text-[#52525B] flex items-center justify-between gap-2">
          <span>{briefBanner}</span>
          <Link href="/onboarding" className="text-[#1D4ED8] hover:underline shrink-0">Edit brief</Link>
        </div>
      )}

      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          { id: "manual" as const, icon: Hand, title: "Manual Workbench", sub: "Direct entry, Boolean Dorks, CSV / Sample Dossier import" },
          { id: "semi_auto" as const, icon: Sparkles, title: "Semi-Auto (HITL Batch)", sub: "Live public API pulls queued for human review before dispatch" },
          { id: "auto" as const, icon: Bot, title: "Autopilot Campaign Builder", sub: "Autonomous guardrails, confidence gates, send windows & caps" },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                active ? "bg-[#141413] text-white border-[#141413]" : "bg-white text-[#141413] border-[#E4E3DC] hover:bg-[#FAFAF8]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[14px]">
                <Icon className="w-4 h-4" /> {item.title}
              </div>
              <div className={`text-[12px] mt-1 ${active ? "text-white/75" : "text-[#5C5B55]"}`}>{item.sub}</div>
            </button>
          );
        })}
      </div>

      {tab === "manual" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={submitManualLead} className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
            <h2 className="text-[15px] font-semibold">Add Single Lead Manually</h2>
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <input required placeholder="Company Name *" value={manualForm.company_name} onChange={(e) => setManualForm({ ...manualForm, company_name: e.target.value })} className="col-span-2 px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <input placeholder="Website URL" value={manualForm.website_url} onChange={(e) => setManualForm({ ...manualForm, website_url: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <select value={manualForm.category} onChange={(e) => setManualForm({ ...manualForm, category: e.target.value as CategorySlug })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
                {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
              <input placeholder="Contact Name" value={manualForm.contact_name} onChange={(e) => setManualForm({ ...manualForm, contact_name: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <input placeholder="Email" value={manualForm.email} onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <input placeholder="Phone / WhatsApp" value={manualForm.phone} onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <input placeholder="City / Location" value={manualForm.location} onChange={(e) => setManualForm({ ...manualForm, location: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#141413] text-white text-[13px] font-medium cursor-pointer">
              Save Manual Lead
            </button>
            {manualMsg && <div className="text-[12px] p-2.5 rounded-lg bg-[#ECFDF5] text-[#065F46]">{manualMsg}</div>}
          </form>

          <div className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
            <h2 className="text-[15px] font-semibold inline-flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4" /> CSV Import & Sample Dossier
            </h2>
            <p className="text-[12px] text-[#5C5B55]">
              Paste any CSV (auto-maps Business/Company, Website, Email, Phone, Niche, Market) or import the verified 48-lead sample dossier directly (read-only copy).
            </p>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"Company,Website,Email,Niche,City\nAcme Dental,https://example.com,hi@example.com,Dentist,Gurugram"}
              className="w-full p-3 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8] font-mono text-[12px]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => runCsvImport(false)}
                disabled={csvLoading || !csvText.trim()}
                className="px-3.5 py-2 rounded-lg bg-[#141413] text-white text-[12px] font-medium disabled:bg-[#CFCFC8] disabled:text-[#3F3E39] disabled:cursor-not-allowed cursor-pointer"
              >
                {csvLoading ? "Importing..." : "Import Pasted CSV"}
              </button>
              <button
                onClick={() => runCsvImport(true)}
                disabled={csvLoading}
                className="px-3.5 py-2 rounded-lg bg-white text-[#18181B] border border-[#D4D3CD] hover:bg-[#F2F2F0] text-[12px] font-medium cursor-pointer"
              >
                Import 48-Lead Audit CSV (optional)
              </button>
            </div>
            {csvMsg && <div className="text-[12px] p-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">{csvMsg}</div>}
          </div>

          <div className="lg:col-span-2 p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
            <h2 className="text-[15px] font-semibold inline-flex items-center gap-2">
              <Search className="w-4 h-4" /> Boolean / Search Dork Generator
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[13px]">
              <select value={dorkCat} onChange={(e) => setDorkCat(e.target.value as CategorySlug)} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
                {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
              <input value={dorkCity} onChange={(e) => setDorkCity(e.target.value)} placeholder="City" className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <input value={dorkNiche} onChange={(e) => setDorkNiche(e.target.value)} placeholder="Niche keyword" className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
              <button onClick={generateDorks} className="px-3 py-2 rounded-lg bg-[#141413] text-white font-medium cursor-pointer">
                Generate Queries
              </button>
            </div>
            {dorks.length > 0 && (
              <div className="space-y-2 pt-2">
                {dorks.map((dq, i) => (
                  <div key={i} className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold">{dq.label} <span className="text-[#8A887F] font-mono">({dq.platform})</span></div>
                      <div className="text-[12px] font-mono text-[#5C5B55] break-all mt-0.5">{dq.query}</div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => navigator.clipboard.writeText(dq.query)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E4E3DC] bg-white text-[11px] cursor-pointer">
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                      <a href={dq.searchUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#141413] text-white text-[11px]">
                        Search <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "semi_auto" && (
        <div className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-[16px] font-semibold">Live Zero-Key Connector Discovery</h2>
              <p className="text-[12px] text-[#5C5B55]">
                Pulls real public business/startup/developer records, deduplicates via apex domain + Levenshtein, scores fit, and enqueues waterfall jobs.
              </p>
            </div>
            <Link href="/leads" className="text-[12px] text-[#2563EB] hover:underline font-medium">
              View Leads Table
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Public Connector</label>
              <select
                value={connector}
                onChange={(e) => {
                  const id = e.target.value;
                  setConnector(id);
                  const found = CONNECTORS.find((c) => c.id === id);
                  if (found) setDiscQuery(found.defaultQuery);
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]"
              >
                {CONNECTORS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Target Category</label>
              <select value={discCat} onChange={(e) => setDiscCat(e.target.value as CategorySlug)} className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
                {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Assign Mode</label>
              <select value={discMode} onChange={(e) => setDiscMode(e.target.value as AutomationMode)} className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
                <option value="manual">Manual (Save only)</option>
                <option value="semi_auto">Semi-Auto (HITL Review Queue)</option>
                <option value="auto">Autopilot (Durable Pipeline)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Search Query / Niche</label>
              <input value={discQuery} onChange={(e) => setDiscQuery(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            </div>
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Location (for Overpass / local)</label>
              <input value={discLocation} onChange={(e) => setDiscLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            </div>
            <div>
              <label className="block text-[11px] text-[#5C5B55] mb-1">Max Leads (1–20)</label>
              <input type="number" min={1} max={20} value={discLimit} onChange={(e) => setDiscLimit(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            </div>
          </div>

          <button
            onClick={runLiveDiscovery}
            disabled={discLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#141413] text-white text-[13px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {discLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Run Live Discovery Batch
          </button>

          {discResult && (
            <div className="space-y-3 pt-2">
              {discResult.error ? (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12px]">
                  {discResult.error}
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[12px] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Found {discResult.foundCount} live record(s) in {discResult.latencyMs}ms — inserted {discResult.insertedCount}, skipped {discResult.duplicateCount} duplicate(s).
                </div>
              )}
              {discResult.warning && <div className="text-[12px] text-[#92400E]">{discResult.warning}</div>}
              {discResult.candidates && discResult.candidates.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {discResult.candidates.map((c, i) => (
                    <div key={i} className="p-3 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8] text-[12px]">
                      <div className="font-semibold">{c.company_name}</div>
                      <div className="font-mono text-[11px] text-[#5C5B55] truncate">{c.website_url || "No URL"}</div>
                      <div className="text-[11px] text-[#8A887F] mt-1">{c.source_type} | {c.signals.join(", ")}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "auto" && (
        <form onSubmit={createCampaign} className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-4">
          <div>
            <h2 className="text-[16px] font-semibold">Create Guarded Campaign</h2>
            <p className="text-[12px] text-[#5C5B55]">
              Configure confidence gating, credit budget caps, daily send caps, and business-hour sending windows.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
            <input required value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} placeholder="Campaign Name" className="md:col-span-2 px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            <select value={camp.mode} onChange={(e) => setCamp({ ...camp, mode: e.target.value as AutomationMode })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
              <option value="manual">Manual</option>
              <option value="semi_auto">Semi-Auto (HITL)</option>
              <option value="auto">Fully Automatic (Autopilot)</option>
            </select>
            <select value={camp.category} onChange={(e) => setCamp({ ...camp, category: e.target.value as CategorySlug })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]">
              {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            <input type="number" step="0.05" min="0.1" max="0.99" value={camp.confidence_threshold} onChange={(e) => setCamp({ ...camp, confidence_threshold: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" title="Confidence Threshold" />
            <input type="number" min="1" max="500" value={camp.daily_send_cap} onChange={(e) => setCamp({ ...camp, daily_send_cap: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" title="Daily Send Cap" />
            <textarea rows={2} value={camp.product_brief} onChange={(e) => setCamp({ ...camp, product_brief: e.target.value })} placeholder="Product brief" className="md:col-span-3 px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
            <textarea rows={2} value={camp.target_brief} onChange={(e) => setCamp({ ...camp, target_brief: e.target.value })} placeholder="Target ICP brief" className="md:col-span-3 px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8]" />
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#141413] text-white text-[13px] font-medium cursor-pointer">
              Launch Campaign Profile
            </button>
            <Link href="/orchestrator" className="text-[12px] text-[#2563EB] hover:underline">Manage in Autopilot Engine</Link>
          </div>
          {campMsg && <div className="text-[12px] p-2.5 rounded-lg bg-[#ECFDF5] text-[#065F46]">{campMsg}</div>}
        </form>
      )}
    </div>
  );
}
