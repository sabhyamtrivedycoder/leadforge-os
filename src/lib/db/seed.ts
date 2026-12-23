import { execute, queryOne, setSetting } from "@/lib/db/client";
import { inferComplianceRegion, normalizeDomain } from "@/lib/engine/normalize";
import { generateGroundedDraft } from "@/lib/engine/personalizer";
import { scoreLead } from "@/lib/engine/scorer";
import { createId, createIdempotencyKey, createUnsubscribeToken, signWebhookPayload } from "@/lib/security/crypto";
import type {
  AutomationMode,
  CategorySlug,
  EmailStatus,
  LeadAuditRecord,
  LeadRecord,
  LeadStage,
} from "@/lib/types";

interface SeedLeadSpec {
  id: string;
  company_name: string;
  website_url: string;
  contact_name: string | null;
  contact_role: string | null;
  email: string | null;
  email_status: EmailStatus;
  phone: string | null;
  category: CategorySlug;
  sub_niche: string;
  location: string;
  country: string;
  ticket_estimate: string;
  source_type: string;
  mode: AutomationMode;
  stage: LeadStage;
  campaign_id: string;
  signals: string[];
  socials: Record<string, string>;
  audit: {
    http_status: number;
    ttfb_ms: number;
    html_kb: number;
    tech_stack: string;
    has_viewport: boolean;
    has_meta_desc: boolean;
    has_og_tags: boolean;
    copyright_year: number | null;
    ssl_error: string | null;
    mx_valid: boolean;
    spf_present: boolean;
    spf_lookup_count: number;
    dmarc_policy: string;
    flaws: string[];
  };
  waterfallHitStep: "local_record" | "live_site_auditor" | "hunter_byok";
}

const SEED_LEADS: SeedLeadSpec[] = [
  {
    id: "ld_seed_01",
    company_name: "Aura Dental Studio",
    website_url: "https://auradental-demo.example",
    contact_name: "Dr. Rohan Mehta",
    contact_role: "Founder & Lead Dentist",
    email: "rohan@auradental-demo.example",
    email_status: "mx_verified",
    phone: "+91 98110 44210",
    category: "local_smb",
    sub_niche: "Cosmetic Dentistry",
    location: "Gurugram",
    country: "India",
    ticket_estimate: "Rs 40k - 2.5L",
    source_type: "OpenStreetMap Overpass",
    mode: "manual",
    stage: "audited",
    campaign_id: "cmp_manual_bench",
    signals: ["OSM verified listing", "Audit flaw detected"],
    socials: { instagram: "@auradentalstudio_demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 4120,
      html_kb: 318,
      tech_stack: "WordPress+Elementor",
      has_viewport: true,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: 2019,
      ssl_error: null,
      mx_valid: true,
      spf_present: false,
      spf_lookup_count: 0,
      dmarc_policy: "missing",
      flaws: ["Slow TTFB (4120ms)", "Outdated copyright (2019)", "No OpenGraph social preview tags"],
    },
    waterfallHitStep: "local_record",
  },
  {
    id: "ld_seed_02",
    company_name: "VectorPulse Cloud",
    website_url: "https://vectorpulse-demo.example",
    contact_name: "Maya Lin",
    contact_role: "Co-founder & CEO",
    email: "maya@vectorpulse-demo.example",
    email_status: "mx_verified",
    phone: null,
    category: "b2b_saas",
    sub_niche: "Observability SaaS",
    location: "San Francisco, CA",
    country: "USA",
    ticket_estimate: "$18k ACV",
    source_type: "Hacker News Algolia",
    mode: "auto",
    stage: "sequenced",
    campaign_id: "cmp_auto_saas",
    signals: ["Show HN launch", "48 HN pts", "Actively hiring"],
    socials: { x: "@vectorpulse_demo", github: "https://github.com/vectorpulse-demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 480,
      html_kb: 94,
      tech_stack: "Next.js",
      has_viewport: true,
      has_meta_desc: true,
      has_og_tags: true,
      copyright_year: 2026,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 11,
      dmarc_policy: "none",
      flaws: ["SPF exceeds RFC 7208 10-lookup limit (11)", "DMARC policy set to p=none"],
    },
    waterfallHitStep: "live_site_auditor",
  },
  {
    id: "ld_seed_03",
    company_name: "Kala Loom Collective",
    website_url: "https://kalaloom-demo.example",
    contact_name: "Ananya Kapoor",
    contact_role: "Creative Director",
    email: "ananya@kalaloom-demo.example",
    email_status: "mx_verified",
    phone: "+91 98200 77812",
    category: "ecommerce_d2c",
    sub_niche: "Handloom D2C",
    location: "Jaipur",
    country: "India",
    ticket_estimate: "Rs 8k - 45k AOV",
    source_type: "CSV Import",
    mode: "semi_auto",
    stage: "pending_approval",
    campaign_id: "cmp_hitl_growth",
    signals: ["Heavy storefront payload"],
    socials: { instagram: "@kalaloom_demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 3680,
      html_kb: 842,
      tech_stack: "Shopify",
      has_viewport: true,
      has_meta_desc: true,
      has_og_tags: false,
      copyright_year: 2025,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 4,
      dmarc_policy: "missing",
      flaws: ["Heavy HTML payload (842KB)", "Slow TTFB (3680ms)", "No OpenGraph social preview tags"],
    },
    waterfallHitStep: "local_record",
  },
  {
    id: "ld_seed_04",
    company_name: "Northstar Creative Labs",
    website_url: "https://northstarlabs-demo.example",
    contact_name: "Liam O'Connor",
    contact_role: "Managing Partner",
    email: "liam@northstarlabs-demo.example",
    email_status: "mx_verified",
    phone: "+44 20 7946 0921",
    category: "agencies",
    sub_niche: "Brand & Web Agency",
    location: "London",
    country: "UK",
    ticket_estimate: "GBP 15k - 60k",
    source_type: "GitHub Public API",
    mode: "semi_auto",
    stage: "pending_approval",
    campaign_id: "cmp_hitl_growth",
    signals: ["Active repo", "320 stars"],
    socials: { linkedin: "https://linkedin.com/company/northstarlabs-demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 2150,
      html_kb: 274,
      tech_stack: "WordPress+Elementor",
      has_viewport: true,
      has_meta_desc: false,
      has_og_tags: true,
      copyright_year: 2023,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 6,
      dmarc_policy: "quarantine",
      flaws: ["Heavy WordPress+Elementor stack", "Missing SEO meta description"],
    },
    waterfallHitStep: "hunter_byok",
  },
  {
    id: "ld_seed_05",
    company_name: "Crestline Signature Villas",
    website_url: "https://crestlinevillas-demo.example",
    contact_name: "Kabir Singhania",
    contact_role: "Director",
    email: "info@crestlinevillas-demo.example",
    email_status: "role_based",
    phone: "+971 50 412 8890",
    category: "real_estate",
    sub_niche: "Ultra-Prime Brokerage",
    location: "Dubai",
    country: "UAE",
    ticket_estimate: "AED 5M - 40M",
    source_type: "OpenStreetMap Overpass",
    mode: "manual",
    stage: "qualified",
    campaign_id: "cmp_manual_bench",
    signals: ["Audit flaw detected"],
    socials: { instagram: "@crestlinevillas_demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 6180,
      html_kb: 1090,
      tech_stack: "Wix",
      has_viewport: true,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: 2021,
      ssl_error: null,
      mx_valid: true,
      spf_present: false,
      spf_lookup_count: 0,
      dmarc_policy: "missing",
      flaws: ["Template builder detected (Wix)", "Slow TTFB (6180ms)", "Heavy HTML payload (1090KB)"],
    },
    waterfallHitStep: "live_site_auditor",
  },
  {
    id: "ld_seed_06",
    company_name: "RelayFlow AI",
    website_url: "https://relayflow-demo.example",
    contact_name: "Priya Nair",
    contact_role: "Founder",
    email: "priya@relayflow-demo.example",
    email_status: "mx_verified",
    phone: null,
    category: "startups_funded",
    sub_niche: "Workflow Automation",
    location: "Bengaluru",
    country: "India",
    ticket_estimate: "$12k - $40k ACV",
    source_type: "YC OSS Index",
    mode: "auto",
    stage: "qualified",
    campaign_id: "cmp_auto_saas",
    signals: ["YC W26", "Actively hiring"],
    socials: { x: "@relayflow_demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 610,
      html_kb: 112,
      tech_stack: "Next.js",
      has_viewport: true,
      has_meta_desc: true,
      has_og_tags: true,
      copyright_year: 2026,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 5,
      dmarc_policy: "reject",
      flaws: [],
    },
    waterfallHitStep: "local_record",
  },
  {
    id: "ld_seed_07",
    company_name: "Meridian Industrial Systems",
    website_url: "https://meridianind-demo.example",
    contact_name: "Elena Rostova",
    contact_role: "VP Operations",
    email: "erostova@meridianind-demo.example",
    email_status: "mx_verified",
    phone: "+1 312 555 0149",
    category: "enterprise_public",
    sub_niche: "Industrial Automation (10-K)",
    location: "Chicago, IL",
    country: "USA",
    ticket_estimate: "$85k+ Enterprise ABM",
    source_type: "SEC EDGAR API",
    mode: "semi_auto",
    stage: "pending_approval",
    campaign_id: "cmp_hitl_growth",
    signals: ["SEC 10-K filing", "Filed 2026-11-12"],
    socials: { linkedin: "https://linkedin.com/company/meridian-ind-demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 1940,
      html_kb: 245,
      tech_stack: "Custom/Unknown",
      has_viewport: true,
      has_meta_desc: true,
      has_og_tags: false,
      copyright_year: 2024,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 12,
      dmarc_policy: "none",
      flaws: ["SPF exceeds RFC 7208 10-lookup limit (12)", "No OpenGraph social preview tags"],
    },
    waterfallHitStep: "hunter_byok",
  },
  {
    id: "ld_seed_08",
    company_name: "ByteCraft Runtime",
    website_url: "https://bytecraft-demo.example",
    contact_name: "Devon Brooks",
    contact_role: "Staff Maintainer",
    email: "devon@bytecraft-demo.example",
    email_status: "mx_verified",
    phone: null,
    category: "recruiting_tech",
    sub_niche: "Rust Systems OSS",
    location: "Berlin",
    country: "Germany",
    ticket_estimate: "Talent / DevRel",
    source_type: "GitHub Public API",
    mode: "auto",
    stage: "replied",
    campaign_id: "cmp_auto_saas",
    signals: ["Active repo", "Active hiring signal"],
    socials: { github: "https://github.com/bytecraft-demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 340,
      html_kb: 68,
      tech_stack: "Webflow",
      has_viewport: true,
      has_meta_desc: true,
      has_og_tags: true,
      copyright_year: 2026,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 3,
      dmarc_policy: "quarantine",
      flaws: [],
    },
    waterfallHitStep: "local_record",
  },
  {
    id: "ld_seed_09",
    company_name: "Silicon Brief Newsletter",
    website_url: "https://siliconbrief-demo.example",
    contact_name: "Arjun Verma",
    contact_role: "Creator & Editor",
    email: "arjun.brief@gmail.com",
    email_status: "free_webmail",
    phone: null,
    category: "creators_influencers",
    sub_niche: "AI & Tech Newsletter (65k subs)",
    location: "Mumbai",
    country: "India",
    ticket_estimate: "$2,500 / sponsor slot",
    source_type: "Manual Entry",
    mode: "manual",
    stage: "discovered",
    campaign_id: "cmp_manual_bench",
    signals: ["Sponsor inventory open"],
    socials: { x: "@siliconbrief_demo", youtube: "@siliconbrief" },
    audit: {
      http_status: 200,
      ttfb_ms: 1120,
      html_kb: 140,
      tech_stack: "Custom/Unknown",
      has_viewport: true,
      has_meta_desc: false,
      has_og_tags: true,
      copyright_year: 2025,
      ssl_error: null,
      mx_valid: true,
      spf_present: true,
      spf_lookup_count: 2,
      dmarc_policy: "none",
      flaws: ["Missing SEO meta description"],
    },
    waterfallHitStep: "live_site_auditor",
  },
  {
    id: "ld_seed_10",
    company_name: "Jaipur Heritage Gems",
    website_url: "https://jaipurheritage-demo.example",
    contact_name: "Siddharth Kothari",
    contact_role: "Managing Director",
    email: "siddharth@hotmail.com",
    email_status: "free_webmail",
    phone: "+91 98290 11234",
    category: "hospitality_luxury",
    sub_niche: "Haute Fine Jewelry Export",
    location: "Jaipur",
    country: "India",
    ticket_estimate: "Rs 3L - 35L",
    source_type: "CSV Import",
    mode: "semi_auto",
    stage: "audited",
    campaign_id: "cmp_hitl_growth",
    signals: ["Expired SSL error", "Audit flaw detected"],
    socials: { instagram: "@jaipurheritage_demo" },
    audit: {
      http_status: 500,
      ttfb_ms: 5410,
      html_kb: 0,
      tech_stack: "Unreachable",
      has_viewport: false,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: 2018,
      ssl_error: "CERT_HAS_EXPIRED",
      mx_valid: true,
      spf_present: false,
      spf_lookup_count: 0,
      dmarc_policy: "missing",
      flaws: ["HTTP 500 server error", "SSL/TLS failure (CERT_HAS_EXPIRED)", "Using free webmail on high-ticket business"],
    },
    waterfallHitStep: "live_site_auditor",
  },
  {
    id: "ld_seed_11",
    company_name: "Harbor Medspa Miami",
    website_url: "https://harbormedspa-demo.example",
    contact_name: "Sofia Alvarez",
    contact_role: "Owner",
    email: "sofia@harbormedspa-demo.example",
    email_status: "mx_verified",
    phone: "+1 305 555 0194",
    category: "hospitality_luxury",
    sub_niche: "Aesthetic Medspa",
    location: "Miami, FL",
    country: "USA",
    ticket_estimate: "$800 - $5,000",
    source_type: "OpenStreetMap Overpass",
    mode: "auto",
    stage: "won",
    campaign_id: "cmp_auto_saas",
    signals: ["Audit flaw detected"],
    socials: { instagram: "@harbormedspa_demo" },
    audit: {
      http_status: 200,
      ttfb_ms: 3920,
      html_kb: 640,
      tech_stack: "WordPress+Elementor",
      has_viewport: true,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: 2020,
      ssl_error: null,
      mx_valid: true,
      spf_present: false,
      spf_lookup_count: 0,
      dmarc_policy: "missing",
      flaws: ["Slow TTFB (3920ms)", "Heavy HTML payload (640KB)", "Outdated copyright (2020)"],
    },
    waterfallHitStep: "local_record",
  },
  {
    id: "ld_seed_12",
    company_name: "Apex Ortho Care",
    website_url: "https://apexortho-demo.example",
    contact_name: "Dr. Meera Joshi",
    contact_role: "Clinic Director",
    email: "meera@apexortho-demo.example",
    email_status: "mx_verified",
    phone: "+91 97110 88231",
    category: "local_smb",
    sub_niche: "Orthopedic Clinic",
    location: "New Delhi",
    country: "India",
    ticket_estimate: "Rs 25k - 1.5L",
    source_type: "OpenStreetMap Overpass",
    mode: "auto",
    stage: "approved",
    campaign_id: "cmp_auto_saas",
    signals: ["OSM verified listing", "Missing viewport tag"],
    socials: {},
    audit: {
      http_status: 200,
      ttfb_ms: 2890,
      html_kb: 185,
      tech_stack: "GoDaddy Builder",
      has_viewport: false,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: 2017,
      ssl_error: null,
      mx_valid: true,
      spf_present: false,
      spf_lookup_count: 0,
      dmarc_policy: "missing",
      flaws: ["Template builder detected (GoDaddy Builder)", "Missing mobile viewport tag", "Outdated copyright (2017)"],
    },
    waterfallHitStep: "live_site_auditor",
  },
];

export function ensureSeeded(): { seeded: boolean } {
  const countRow = queryOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM leads");
  if (countRow && Number(countRow.cnt) > 0) {
    return { seeded: false };
  }

  const now = new Date().toISOString();

  // Default Settings
  setSetting("sender_name", "Sabhyam Trivedy");
  setSetting("sender_org", "LeadForge Studio");
  setSetting("physical_address", "Sector 50, Gurugram, Haryana 122018, India");
  setSetting("webhook_url", "https://example.com/webhooks/leadforge");
  setSetting("webhook_secret", "lf_demo_signing_secret_2026");
  setSetting("global_kill_switch", "false");
  setSetting("monthly_action_cap", "2500");
  setSetting("monthly_credit_cap", "500");

  // 3 Showcase Campaigns (one per operational tier)
  const campaigns = [
    {
      id: "cmp_manual_bench",
      name: "Manual Research Workbench",
      category: "local_smb",
      mode: "manual",
      product_brief: "Custom sub-second websites and conversion redesigns.",
      target_brief: "Local clinics, luxury property, and creator partners researched manually.",
      threshold: 0.7,
      budget: 100,
      cap: 20,
    },
    {
      id: "cmp_hitl_growth",
      name: "HITL Co-Pilot High-Ticket Queue",
      category: "hospitality_luxury",
      mode: "semi_auto",
      product_brief: "High-ticket digital modernization & growth audits.",
      target_brief: "Verified D2C, agencies, luxury exports, and enterprise accounts reviewed before dispatch.",
      threshold: 0.78,
      budget: 300,
      cap: 35,
    },
    {
      id: "cmp_auto_saas",
      name: "Autopilot SaaS & Signal Pipeline",
      category: "b2b_saas",
      mode: "auto",
      product_brief: "Automated GTM & technical domain hygiene solutions.",
      target_brief: "Fresh Show HN launches, YC startups, and active GitHub orgs with guardrails.",
      threshold: 0.65,
      budget: 500,
      cap: 40,
    },
  ];

  for (const c of campaigns) {
    execute(
      `INSERT INTO campaigns (
         id, name, category, mode, product_brief, target_brief, icp_refinements_json,
         confidence_threshold, credit_budget_cap, daily_send_cap, send_window_start,
         send_window_end, timezone, schedule_minutes, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, 9, 19, 'Asia/Kolkata', 60, 'active', ?, ?)`,
      [c.id, c.name, c.category, c.mode, c.product_brief, c.target_brief, c.threshold, c.budget, c.cap, now, now]
    );
  }

  // Insert Leads + Audits + Waterfall Traces
  for (const spec of SEED_LEADS) {
    const domain = normalizeDomain(spec.website_url);
    const scored = scoreLead({
      company_name: spec.company_name,
      category: spec.category,
      canonical_domain: domain,
      email: spec.email,
      email_status: spec.email_status,
      phone: spec.phone,
      contact_name: spec.contact_name,
      contact_role: spec.contact_role,
      location: spec.location,
      ticket_estimate: spec.ticket_estimate,
      social_links: spec.socials,
      signals: spec.signals,
      audit: spec.audit,
    });

    execute(
      `INSERT INTO leads (
         id, company_name, canonical_domain, website_url, contact_name, contact_role, email, phone,
         social_links_json, category, sub_niche, location, country, ticket_estimate, source_type,
         provenance, mode, stage, priority, fit_score, gap_score, intent_score, composite_score,
         confidence, verdict_reason, framework_json, email_status, compliance_region, consent_basis,
         suppressed, duplicate_of, campaign_id, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo_seed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Public business listing (demo seed)', 0, NULL, ?, ?, ?, ?)`,
      [
        spec.id,
        spec.company_name,
        domain,
        spec.website_url,
        spec.contact_name,
        spec.contact_role,
        spec.email,
        spec.phone,
        JSON.stringify(spec.socials),
        spec.category,
        spec.sub_niche,
        spec.location,
        spec.country,
        spec.ticket_estimate,
        spec.source_type,
        spec.mode,
        spec.stage,
        scored.priority,
        scored.fit_score,
        scored.gap_score,
        scored.intent_score,
        scored.composite_score,
        scored.confidence,
        scored.verdict_reason,
        JSON.stringify({ framework: scored.framework_name, fields: scored.framework_details }),
        spec.email_status,
        inferComplianceRegion(spec.country),
        spec.campaign_id,
        `Signals: ${spec.signals.join("; ")}`,
        now,
        now,
      ]
    );

    const auditId = createId("aud");
    execute(
      `INSERT INTO lead_audits (
         id, lead_id, http_status, ttfb_ms, html_kb, tech_stack, has_viewport, has_meta_desc, has_og_tags,
         copyright_year, ssl_error, mx_valid, mx_records_json, spf_present, spf_lookup_count, dmarc_policy,
         flaws_json, extracted_emails_json, extracted_phones_json, extracted_socials_json, raw_title, audited_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        auditId,
        spec.id,
        spec.audit.http_status,
        spec.audit.ttfb_ms,
        spec.audit.html_kb,
        spec.audit.tech_stack,
        spec.audit.has_viewport ? 1 : 0,
        spec.audit.has_meta_desc ? 1 : 0,
        spec.audit.has_og_tags ? 1 : 0,
        spec.audit.copyright_year,
        spec.audit.ssl_error,
        spec.audit.mx_valid ? 1 : 0,
        JSON.stringify(spec.audit.mx_valid ? [`aspmx.l.google.com (p1)`] : []),
        spec.audit.spf_present ? 1 : 0,
        spec.audit.spf_lookup_count,
        spec.audit.dmarc_policy,
        JSON.stringify(spec.audit.flaws),
        JSON.stringify(spec.email ? [spec.email] : []),
        JSON.stringify(spec.phone ? [spec.phone] : []),
        JSON.stringify(spec.socials),
        `${spec.company_name} | ${spec.sub_niche}`,
        now,
      ]
    );

    // Waterfall receipt per lead demonstrating short-circuiting & credit savings
    const runId = `run_seed_${spec.id}`;
    const hitLocal = spec.waterfallHitStep === "local_record";
    const hitSite = spec.waterfallHitStep === "live_site_auditor";
    const steps = [
      {
        order: 1,
        provider: "local_record",
        status: hitLocal ? "hit" : "miss",
        latency: 3,
        spent: 0,
        saved: 0,
        field: hitLocal ? "email" : null,
        summary: hitLocal ? `Resolved from source record (${spec.email})` : "No contact email in source record.",
      },
      {
        order: 2,
        provider: "live_site_auditor",
        status: hitSite ? "hit" : "hit",
        latency: spec.audit.ttfb_ms,
        spent: 0,
        saved: hitSite ? 1 : 0,
        field: hitSite ? "email,audit" : "audit",
        summary: `HTTP ${spec.audit.http_status} | ${spec.audit.ttfb_ms}ms | ${spec.audit.tech_stack} | ${spec.audit.flaws.length} flaw(s)`,
      },
      {
        order: 3,
        provider: "hunter_byok",
        status: hitLocal || hitSite ? "skipped_shortcircuit" : "hit",
        latency: hitLocal || hitSite ? 0 : 412,
        spent: hitLocal || hitSite ? 0 : 1,
        saved: hitLocal || hitSite ? 1 : 0,
        field: hitLocal || hitSite ? null : "email",
        summary:
          hitLocal || hitSite
            ? "Short-circuited upstream (1 credit saved)."
            : `Hunter resolved ${spec.email}`,
      },
      {
        order: 4,
        provider: "apollo_byok",
        status: "skipped_shortcircuit",
        latency: 0,
        spent: 0,
        saved: 2,
        field: null,
        summary: "Short-circuited upstream (2 credits saved).",
      },
      {
        order: 5,
        provider: "dns_mx_spf_dmarc",
        status: spec.audit.mx_valid ? "hit" : "miss",
        latency: 86,
        spent: 0,
        saved: 0,
        field: "mx,spf,dmarc",
        summary: `MX=${spec.audit.mx_valid ? "valid" : "none"} | SPF=${spec.audit.spf_present ? `${spec.audit.spf_lookup_count} lookups` : "missing"} | DMARC=${spec.audit.dmarc_policy}`,
      },
    ];

    for (const s of steps) {
      execute(
        `INSERT INTO waterfall_traces (
           id, lead_id, run_id, step_order, provider, status, latency_ms, credits_spent, credits_saved, field_found, summary, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [createId("trc"), spec.id, runId, s.order, s.provider, s.status, s.latency, s.spent, s.saved, s.field, s.summary, now]
      );
    }

    const totalSpent = steps.reduce((acc, s) => acc + s.spent, 0);
    const totalSaved = steps.reduce((acc, s) => acc + s.saved, 0);
    execute(
      `INSERT INTO credit_ledger (id, meter_type, amount, saved_by_shortcircuit, provider, lead_id, note, created_at)
       VALUES (?, 'action', 2, 0, 'site_audit_and_dns', ?, 'Seeded audit + DNS verification', ?)`,
      [createId("crd"), spec.id, now]
    );
    execute(
      `INSERT INTO credit_ledger (id, meter_type, amount, saved_by_shortcircuit, provider, lead_id, note, created_at)
       VALUES (?, 'data_credit', ?, ?, 'waterfall_cascade', ?, 'Seeded waterfall ledger', ?)`,
      [createId("crd"), totalSpent, totalSaved, spec.id, now]
    );

    // Seed HITL approval queue for pending_approval leads
    if (spec.stage === "pending_approval") {
      const leadRow = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [spec.id])!;
      const auditRow = queryOne<LeadAuditRecord>("SELECT * FROM lead_audits WHERE id = ?", [auditId])!;
      const draft = generateGroundedDraft({
        lead: leadRow,
        audit: auditRow,
        channel: "email",
        senderName: "Sabhyam Trivedy",
        senderOrg: "LeadForge Studio",
        physicalAddress: "Sector 50, Gurugram, Haryana 122018, India",
      });
      execute(
        `INSERT INTO approval_queue (
           id, lead_id, campaign_id, draft_channel, draft_subject, draft_body,
           verdict_reason, estimated_credits, confidence, status, created_at
         ) VALUES (?, ?, ?, 'email', ?, ?, ?, 0, ?, 'pending', ?)`,
        [createId("hitl"), spec.id, spec.campaign_id, draft.subject, draft.body, leadRow.verdict_reason, leadRow.confidence, now]
      );
    }
  }

  // Seed Outbox message + HMAC webhook delivery
  const vpLead = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = 'ld_seed_02'");
  const vpAudit = queryOne<LeadAuditRecord>("SELECT * FROM lead_audits WHERE lead_id = 'ld_seed_02'");
  if (vpLead) {
    const draft = generateGroundedDraft({
      lead: vpLead,
      audit: vpAudit,
      channel: "email",
      senderName: "Sabhyam Trivedy",
      senderOrg: "LeadForge Studio",
      physicalAddress: "Sector 50, Gurugram, Haryana 122018, India",
    });
    const outId = createId("msg");
    execute(
      `INSERT INTO outbox_messages (
         id, idempotency_key, lead_id, campaign_id, channel, to_address, subject, body,
         compliance_footer, unsubscribe_token, status, created_at
       ) VALUES (?, ?, ?, 'cmp_auto_saas', 'email', ?, ?, ?, ?, ?, 'simulated_sent', ?)`,
      [
        outId,
        createIdempotencyKey(["cmp_auto_saas", vpLead.id, "email", vpLead.email, "step_1"]),
        vpLead.id,
        vpLead.email || "",
        draft.subject,
        draft.body,
        draft.compliance_footer,
        createUnsubscribeToken(vpLead.id, vpLead.email || ""),
        now,
      ]
    );
    const payload = JSON.stringify({ event_type: "outreach.dispatched", lead_id: vpLead.id, company: vpLead.company_name, outbox_id: outId });
    execute(
      `INSERT INTO webhook_deliveries (id, event_type, event_id, target_url, payload_json, signature_sha256, status, http_status, created_at)
       VALUES (?, 'outreach.dispatched', ?, 'https://example.com/webhooks/leadforge', ?, ?, 'simulated_delivered', 200, ?)`,
      [createId("whk"), createId("evt"), payload, signWebhookPayload(payload, "lf_demo_signing_secret_2026"), now]
    );
  }

  // Seed Suppression list entry
  execute(
    `INSERT INTO suppression_list (id, email, canonical_domain, reason, created_at)
     VALUES (?, 'optout@donotcontact-example.org', 'donotcontact-example.org', 'Prior opt-out request (GDPR/CAN-SPAM test)', ?)`,
    [createId("sup"), now]
  );

  // Seed Durable Job Queue rows
  execute(
    `INSERT INTO jobs (id, campaign_id, lead_id, job_type, idempotency_key, state, attempts, max_attempts, next_run_at, payload_json, result_json, error_message, created_at, updated_at)
     VALUES (?, 'cmp_auto_saas', 'ld_seed_06', 'personalize', ?, 'queued', 0, 3, ?, '{}', NULL, NULL, ?, ?)`,
    [createId("job"), createIdempotencyKey(["cmp_auto_saas", "ld_seed_06", "personalize", "seed"]), now, now, now]
  );
  execute(
    `INSERT INTO jobs (id, campaign_id, lead_id, job_type, idempotency_key, state, attempts, max_attempts, next_run_at, payload_json, result_json, error_message, created_at, updated_at)
     VALUES (?, 'cmp_hitl_growth', 'ld_seed_03', 'personalize', ?, 'awaiting_human', 1, 3, ?, '{"needsHuman":true}', '{"queuedForHuman":true}', NULL, ?, ?)`,
    [createId("job"), createIdempotencyKey(["cmp_hitl_growth", "ld_seed_03", "personalize", "seed"]), now, now, now]
  );
  execute(
    `INSERT INTO jobs (id, campaign_id, lead_id, job_type, idempotency_key, state, attempts, max_attempts, next_run_at, payload_json, result_json, error_message, created_at, updated_at)
     VALUES (?, 'cmp_auto_saas', 'ld_seed_02', 'guarded_dispatch', ?, 'completed', 1, 3, ?, '{}', '{"status":"simulated_sent"}', NULL, ?, ?)`,
    [createId("job"), createIdempotencyKey(["cmp_auto_saas", "ld_seed_02", "guarded_dispatch", "seed"]), now, now, now]
  );

  return { seeded: true };
}
