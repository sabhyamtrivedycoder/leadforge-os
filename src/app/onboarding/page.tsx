"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { CATEGORIES } from "@/lib/categories";
import type { AutomationMode, CategorySlug } from "@/lib/types";

const OFFERING_TYPES = [
  "Web / Design Agency",
  "B2B SaaS Product",
  "Marketing / SEO Services",
  "Freelance / Consulting",
  "Recruiting / Staffing",
  "Other",
];

const SOURCE_OPTIONS = [
  { id: "overpass", label: "OpenStreetMap Overpass", desc: "Local clinics, shops, real estate, hospitality" },
  { id: "hackernews", label: "Hacker News Algolia", desc: "New SaaS launches (Show HN) & hiring posts" },
  { id: "yc_oss", label: "YC Startup Index", desc: "Funded YC companies actively hiring" },
  { id: "github", label: "GitHub Public API", desc: "Active engineering orgs & OSS maintainers" },
  { id: "sec_edgar", label: "SEC EDGAR Filings", desc: "Public US enterprise accounts (10-K)" },
  { id: "csv", label: "CSV Upload / Manual Search", desc: "Your own lists or Boolean dorks" },
];

const SIGNAL_OPTIONS = [
  "Broken, slow, or outdated website",
  "Missing SSL, mobile viewport, or SEO/OG tags",
  "Recently launched product or startup batch",
  "Actively hiring or growing team",
  "Using free webmail (@gmail/@hotmail) on a business",
  "Public company filing or active GitHub repo",
];

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [offeringType, setOfferingType] = useState("Web / Design Agency");
  const [offering, setOffering] = useState("");
  const [targetCategory, setTargetCategory] = useState<CategorySlug>("local_smb");
  const [idealCustomer, setIdealCustomer] = useState("");
  const [targetLocation, setTargetLocation] = useState("");
  const [ticketSize, setTicketSize] = useState("");
  const [preferredSources, setPreferredSources] = useState<string[]>(["overpass", "csv"]);
  const [prioritySignals, setPrioritySignals] = useState<string[]>([
    "Broken, slow, or outdated website",
  ]);
  const [operatingMode, setOperatingMode] = useState<AutomationMode>("semi_auto");

  // Pre-fill when editing an existing Target Brief
  useEffect(() => {
    fetch("/api/onboarding", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const p = d?.profile;
        if (!p) return;
        if (p.offering_type) setOfferingType(p.offering_type);
        if (p.offering) setOffering(p.offering);
        if (p.target_category) setTargetCategory(p.target_category);
        if (p.ideal_customer) setIdealCustomer(p.ideal_customer);
        if (p.target_location) setTargetLocation(p.target_location);
        if (p.ticket_size) setTicketSize(p.ticket_size);
        if (p.operating_mode) setOperatingMode(p.operating_mode);
        try {
          const srcs = JSON.parse(p.preferred_sources_json || "[]");
          if (Array.isArray(srcs) && srcs.length) setPreferredSources(srcs);
        } catch {}
        try {
          const sigs = JSON.parse(p.priority_signals_json || "[]");
          if (Array.isArray(sigs) && sigs.length) setPrioritySignals(sigs);
        } catch {}
      })
      .catch(() => null);
  }, []);

  function toggleItem(list: string[], setList: (v: string[]) => void, id: string) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  const TOTAL_STEPS = 6;

  function canAdvance(): boolean {
    if (step === 0) return offering.trim().length >= 2;
    if (step === 1) return Boolean(targetCategory);
    if (step === 2) return idealCustomer.trim().length >= 2 && targetLocation.trim().length >= 1;
    if (step === 3) return preferredSources.length > 0;
    if (step === 4) return prioritySignals.length > 0;
    return true;
  }

  async function finish() {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offering,
          offering_type: offeringType,
          target_category: targetCategory,
          ideal_customer: idealCustomer,
          target_location: targetLocation,
          ticket_size: ticketSize,
          preferred_sources: preferredSources,
          priority_signals: prioritySignals,
          operating_mode: operatingMode,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Could not save your brief.");
        return;
      }
      window.location.href = "/discover";
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-[680px] mx-auto space-y-6">
      {/* Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12px] text-[#71717A]">
          <span className="font-mono">Question {step + 1} of {TOTAL_STEPS}</span>
          <span>Target Clarity Brief</span>
        </div>
        <div className="h-1.5 rounded-full bg-[#E6E5E1] overflow-hidden">
          <div
            className="h-full bg-[#18181B] rounded-full transition-all duration-300"
            style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }}
          />
        </div>
      </div>

      <div className="bg-white border border-[#E6E5E1] rounded-xl p-7 space-y-6">
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">What are you offering?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                So we frame lead scores and outreach around what you actually sell.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {OFFERING_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOfferingType(t)}
                  className={`px-3 py-1.5 rounded-md text-[12px] font-medium border cursor-pointer ${
                    offeringType === t
                      ? "bg-[#18181B] text-white border-[#18181B]"
                      : "bg-[#FAFAF9] text-[#3F3F46] border-[#E6E5E1] hover:bg-[#F2F2F0]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={offering}
              onChange={(e) => setOffering(e.target.value)}
              placeholder="Example: Fast custom websites and redesigns for high-ticket clinics and luxury studios."
              className="w-full p-3 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px] focus:outline-none focus:border-[#18181B]"
            />
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Which industry should we target first?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                Choose one primary category to start. You can switch or add more anytime.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CATEGORIES.map((c) => {
                const active = targetCategory === c.slug;
                return (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => setTargetCategory(c.slug)}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? "border-[#18181B] bg-[#FAFAF9]"
                        : "border-[#E6E5E1] bg-white hover:bg-[#FAFAF9]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold">{c.name}</span>
                      {active && <Check className="w-4 h-4 text-[#18181B]" />}
                    </div>
                    <p className="text-[11px] text-[#71717A] mt-1 line-clamp-2">{c.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Who is the ideal customer & where?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                Be specific so discovery queries hit the right businesses on the first pass.
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Who do we want to find?</label>
                <input
                  value={idealCustomer}
                  onChange={(e) => setIdealCustomer(e.target.value)}
                  placeholder="Example: Cosmetic dentists, boutique interior firms, or Seed-stage SaaS founders"
                  className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">City, country, or region</label>
                  <input
                    value={targetLocation}
                    onChange={(e) => setTargetLocation(e.target.value)}
                    placeholder="Example: Gurugram, Dubai, or USA"
                    className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#3F3F46] mb-1">Typical deal size (optional)</label>
                  <input
                    value={ticketSize}
                    onChange={(e) => setTicketSize(e.target.value)}
                    placeholder="Example: $1,500 - $5,000"
                    className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Where should we look for leads?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                Select one or more real, keyless public data sources or CSV uploads.
              </p>
            </div>
            <div className="space-y-2">
              {SOURCE_OPTIONS.map((s) => {
                const active = preferredSources.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleItem(preferredSources, setPreferredSources, s.id)}
                    className={`w-full p-3.5 rounded-lg border text-left flex items-center justify-between gap-3 cursor-pointer ${
                      active ? "border-[#18181B] bg-[#FAFAF9]" : "border-[#E6E5E1] bg-white hover:bg-[#FAFAF9]"
                    }`}
                  >
                    <div>
                      <div className="text-[13px] font-semibold">{s.label}</div>
                      <div className="text-[12px] text-[#71717A]">{s.desc}</div>
                    </div>
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        active ? "bg-[#18181B] border-[#18181B] text-white" : "border-[#D4D4D8]"
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Which signals or flaws matter most?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                We use these priorities to explain why each lead is ranked high or low.
              </p>
            </div>
            <div className="space-y-2">
              {SIGNAL_OPTIONS.map((sig) => {
                const active = prioritySignals.includes(sig);
                return (
                  <button
                    key={sig}
                    type="button"
                    onClick={() => toggleItem(prioritySignals, setPrioritySignals, sig)}
                    className={`w-full px-3.5 py-3 rounded-lg border text-left flex items-center justify-between gap-3 text-[13px] cursor-pointer ${
                      active ? "border-[#18181B] bg-[#FAFAF9] font-medium" : "border-[#E6E5E1] bg-white hover:bg-[#FAFAF9]"
                    }`}
                  >
                    <span>{sig}</span>
                    {active && <Check className="w-4 h-4 text-[#047857] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">How automated should we be?</h1>
              <p className="text-[13px] text-[#71717A] mt-1">
                You can change mode per lead or per campaign anytime inside the workspace.
              </p>
            </div>
            <div className="space-y-2.5">
              {[
                {
                  id: "manual" as const,
                  title: "Manual",
                  desc: "You search, import CSVs, audit websites, and copy outreach scripts yourself.",
                },
                {
                  id: "semi_auto" as const,
                  title: "Semi-Auto (Recommended)",
                  desc: "We discover, enrich, and score leads, then pause every draft in your Approval Queue before anything sends.",
                },
                {
                  id: "auto" as const,
                  title: "Fully Automatic",
                  desc: "Runs the state-machine pipeline end-to-end with daily caps, sending windows, suppression checks, and a kill switch.",
                },
              ].map((m) => {
                const active = operatingMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOperatingMode(m.id)}
                    className={`w-full p-4 rounded-lg border text-left cursor-pointer ${
                      active ? "border-[#18181B] bg-[#FAFAF9]" : "border-[#E6E5E1] bg-white hover:bg-[#FAFAF9]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[14px] font-semibold">{m.title}</span>
                      {active && <Check className="w-4 h-4 text-[#18181B]" />}
                    </div>
                    <p className="text-[12px] text-[#52525B] mt-1">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12px]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-[#ECECE9]">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-[13px] text-[#52525B] hover:text-[#18181B] disabled:opacity-30 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              disabled={!canAdvance()}
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-40 cursor-pointer"
            >
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={finish}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving brief..." : "Save brief & start finding leads"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
