import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { CATEGORIES } from "@/lib/categories";
import { PLANS } from "@/lib/pricing";

export default function LandingPage() {
  return (
    <div className="bg-[#F8F8F7] text-[#18181B]">
      {/* Hero */}
      <section className="max-w-[1160px] mx-auto px-6 pt-16 pb-14 lg:pt-24 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white border border-[#E6E5E1] text-[12px] text-[#52525B]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#047857]" />
            Real public data sources — 10 free leads after login
          </div>
          <h1 className="text-[38px] lg:text-[48px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#18181B]">
            Find real leads the way your team actually works.
          </h1>
          <p className="text-[16px] leading-relaxed text-[#52525B] max-w-[540px]">
            Run discovery manually, review AI-assisted verdicts before outreach, or automate the
            full pipeline with rate limits and compliance guards. Answer 6 short questions after
            login so we know exactly what to find and where.
          </p>
          <div className="flex items-center gap-3 flex-wrap pt-1">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#18181B] text-white text-[14px] font-medium hover:bg-[#27272A] transition-colors"
            >
              Get 10 free leads <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-white border border-[#E6E5E1] text-[#18181B] text-[14px] font-medium hover:bg-[#F2F2F0] transition-colors"
            >
              View pricing
            </Link>
          </div>
          <p className="text-[12px] text-[#71717A]">
            No credit card required. No fake demo leads pre-loaded.
          </p>
        </div>

        {/* Minimal restrained architectural diagram graphic (no neon / no slop) */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-[#E6E5E1] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#ECECE9] pb-3">
              <span className="text-[12px] font-medium text-[#18181B]">How a workspace runs</span>
              <span className="text-[11px] font-mono text-[#71717A]">6-step brief</span>
            </div>
            <div className="space-y-2.5 text-[13px]">
              {[
                { step: "01", title: "Sign up & claim 10 free leads", meta: "Real quota" },
                { step: "02", title: "Answer 6 clarity Q&As", meta: "ICP + source" },
                { step: "03", title: "Pull from live public APIs or CSV", meta: "Zero fake data" },
                { step: "04", title: "Audit site speed, SSL, MX/SPF/DMARC", meta: "SSRF-safe" },
                { step: "05", title: "Pick Manual, Semi-Auto, or Full Auto", meta: "Your control" },
              ].map((row) => (
                <div
                  key={row.step}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#FAFAF9] border border-[#ECECE9]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[11px] text-[#71717A]">{row.step}</span>
                    <span className="font-medium text-[#18181B] truncate">{row.title}</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#52525B] shrink-0">{row.meta}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Three Operating Modes */}
      <section className="border-t border-[#E6E5E1] bg-white py-16">
        <div className="max-w-[1160px] mx-auto px-6 space-y-10">
          <div className="max-w-[540px]">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
              Three Operating Modes
            </div>
            <h2 className="text-[26px] font-semibold tracking-tight mt-1">
              From manual control to full automation.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                label: "Manual",
                title: "Research workbench",
                desc: "Build Boolean search queries, import CSVs, enter targets directly, run one-click site audits, and copy clean outreach scripts.",
              },
              {
                label: "Semi-Auto",
                title: "Human-in-the-loop review",
                desc: "Pull candidates automatically from public APIs, score fit and site flaws, and review every drafted message in an approval queue.",
              },
              {
                label: "Full Auto",
                title: "Guarded autopilot",
                desc: "State-machine job queue with idempotency keys, daily caps, sending windows, suppression lists, and a one-click kill switch.",
              },
            ].map((m) => (
              <div key={m.label} className="p-6 rounded-xl border border-[#E6E5E1] bg-[#FAFAF9] space-y-2.5">
                <span className="inline-block text-[11px] font-mono uppercase tracking-wide text-[#52525B] px-2 py-0.5 rounded bg-white border border-[#E6E5E1]">
                  {m.label}
                </span>
                <h3 className="text-[16px] font-semibold">{m.title}</h3>
                <p className="text-[13px] leading-relaxed text-[#52525B]">{m.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10 Real Categories */}
      <section className="max-w-[1160px] mx-auto px-6 py-16 space-y-8">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
              Industry Coverage
            </div>
            <h2 className="text-[26px] font-semibold tracking-tight mt-1">
              Ten categories, tailored sources.
            </h2>
          </div>
          <span className="text-[13px] text-[#52525B]">
            OpenStreetMap, Hacker News, YC Index, GitHub, SEC EDGAR, CSV
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {CATEGORIES.map((cat) => (
            <div key={cat.slug} className="p-4 rounded-lg bg-white border border-[#E6E5E1] space-y-1.5">
              <div className="text-[13px] font-semibold">{cat.shortName}</div>
              <p className="text-[12px] text-[#71717A] leading-snug">{cat.framework} scoring</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="border-t border-[#E6E5E1] bg-white py-16">
        <div className="max-w-[1160px] mx-auto px-6 space-y-10">
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                Simple Pricing
              </div>
              <h2 className="text-[26px] font-semibold tracking-tight mt-1">
                Start free with 10 real leads.
              </h2>
            </div>
            <Link href="/pricing" className="text-[13px] font-medium text-[#1D4ED8] hover:underline">
              Full plan comparison
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PLANS.map((p) => (
              <div
                key={p.slug}
                className={`p-6 rounded-xl border flex flex-col justify-between gap-6 ${
                  p.highlighted ? "border-[#18181B] bg-[#FAFAF9]" : "border-[#E6E5E1] bg-white"
                }`}
              >
                <div className="space-y-4">
                  <div>
                    <div className="text-[14px] font-semibold">{p.name}</div>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="text-[32px] font-semibold font-mono tabular-nums">
                        ${p.monthlyPriceUsd}
                      </span>
                      <span className="text-[13px] text-[#71717A]">/ month</span>
                    </div>
                    <p className="text-[12px] text-[#52525B] mt-1">{p.tagline}</p>
                  </div>
                  <ul className="space-y-2 text-[13px] text-[#3F3F46]">
                    {p.features.slice(0, 4).map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/signup"
                  className={`text-center py-2 rounded-md text-[13px] font-medium transition-colors ${
                    p.highlighted
                      ? "bg-[#18181B] text-white hover:bg-[#27272A]"
                      : "bg-white border border-[#E6E5E1] text-[#18181B] hover:bg-[#F2F2F0]"
                  }`}
                >
                  {p.slug === "free" ? "Start free (10 leads)" : `Choose ${p.name}`}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
