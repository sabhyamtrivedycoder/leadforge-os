import { getCategory } from "@/lib/categories";
import type { CategorySlug, EmailStatus, PriorityTier } from "@/lib/types";

export interface ScoringInput {
  company_name: string;
  category: CategorySlug;
  canonical_domain?: string | null;
  email?: string | null;
  email_status?: EmailStatus;
  phone?: string | null;
  contact_name?: string | null;
  contact_role?: string | null;
  location?: string | null;
  ticket_estimate?: string | null;
  social_links?: Record<string, string>;
  signals?: string[];
  audit?: {
    http_status?: number | null;
    ttfb_ms?: number | null;
    html_kb?: number | null;
    tech_stack?: string | null;
    has_viewport?: boolean | number;
    has_meta_desc?: boolean | number;
    has_og_tags?: boolean | number;
    copyright_year?: number | null;
    ssl_error?: string | null;
    mx_valid?: boolean | number | null;
    spf_present?: boolean | number | null;
    spf_lookup_count?: number | null;
    dmarc_policy?: string | null;
    flaws?: string[];
  } | null;
}

export interface ScoringResult {
  fit_score: number;
  gap_score: number;
  intent_score: number;
  composite_score: number;
  confidence: number;
  priority: PriorityTier;
  verdict_reason: string;
  framework_name: string;
  framework_details: Record<string, string>;
  detected_flaws: string[];
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function scoreLead(input: ScoringInput): ScoringResult {
  const cat = getCategory(input.category);
  const flaws: string[] = [...(input.audit?.flaws || [])];

  // 1. FIT SCORE (data completeness + business fit + contactability)
  let fit = 32;
  if (input.canonical_domain) fit += 14;
  if (input.email) {
    fit += input.email_status === "mx_verified" ? 18 : 10;
    if (input.email_status === "role_based") fit -= 3;
    if (input.email_status === "disposable" || input.email_status === "syntax_invalid") fit -= 12;
  }
  if (input.phone) fit += 10;
  if (input.contact_name) fit += 8;
  if (input.contact_role && /founder|ceo|owner|director|partner|vp|head/i.test(input.contact_role)) {
    fit += 10;
  }
  if (input.location) fit += 5;
  if (input.ticket_estimate) fit += 6;
  const socialCount = Object.keys(input.social_links || {}).length;
  if (socialCount > 0) fit += Math.min(7, socialCount * 3);
  fit = clamp(fit);

  // 2. DIGITAL GAP SCORE (pain/opportunity discovered via live audit or missing web presence)
  let gap = 0;
  const a = input.audit;
  if (!input.canonical_domain) {
    gap += 45;
    if (!flaws.some((f) => /no website/i.test(f))) {
      flaws.push("No active website domain listed");
    }
  } else if (a) {
    if (a.ssl_error) {
      gap += 36;
      if (!flaws.some((f) => /ssl|cert/i.test(f))) {
        flaws.push(`SSL/TLS failure (${a.ssl_error})`);
      }
    }
    if (typeof a.http_status === "number" && (a.http_status >= 500 || a.http_status === 0)) {
      gap += 36;
      if (!flaws.some((f) => /http 500|unreachable/i.test(f))) {
        flaws.push(a.http_status >= 500 ? `HTTP ${a.http_status} server error` : "Domain unreachable");
      }
    }
    if (typeof a.ttfb_ms === "number" && a.ttfb_ms > 2500) {
      gap += a.ttfb_ms > 5000 ? 22 : 14;
      if (!flaws.some((f) => /ttfb|slow/i.test(f))) {
        flaws.push(`Slow response (${a.ttfb_ms}ms TTFB)`);
      }
    }
    if (typeof a.html_kb === "number" && a.html_kb > 250) {
      gap += 14;
      if (!flaws.some((f) => /bloat|payload|kb/i.test(f))) {
        flaws.push(`Heavy HTML payload (${Math.round(a.html_kb)}KB)`);
      }
    }
    if (a.tech_stack && /wix|godaddy|elementor|legacy/i.test(a.tech_stack)) {
      gap += 16;
      if (!flaws.some((f) => /wix|godaddy|elementor|legacy/i.test(f))) {
        flaws.push(`Template-heavy stack (${a.tech_stack})`);
      }
    }
    if (a.has_viewport === false || a.has_viewport === 0) {
      gap += 16;
      if (!flaws.some((f) => /viewport/i.test(f))) flaws.push("Missing mobile viewport tag");
    }
    if (a.has_meta_desc === false || a.has_meta_desc === 0) {
      gap += 8;
      if (!flaws.some((f) => /meta description/i.test(f))) flaws.push("Missing SEO meta description");
    }
    if (a.has_og_tags === false || a.has_og_tags === 0) {
      gap += 10;
      if (!flaws.some((f) => /opengraph|og/i.test(f))) flaws.push("No OpenGraph social preview tags");
    }
    const currentYear = new Date().getFullYear();
    if (a.copyright_year && a.copyright_year <= currentYear - 4) {
      gap += 18;
      if (!flaws.some((f) => /copyright/i.test(f))) flaws.push(`Outdated copyright (${a.copyright_year})`);
    }
    if (a.spf_present === false || a.spf_present === 0) {
      gap += 8;
      if (!flaws.some((f) => /spf/i.test(f))) flaws.push("Missing SPF email auth record");
    }
    if (typeof a.spf_lookup_count === "number" && a.spf_lookup_count > 10) {
      gap += 10;
      if (!flaws.some((f) => /10-lookup/i.test(f))) {
        flaws.push(`SPF exceeds RFC 7208 10-lookup limit (${a.spf_lookup_count})`);
      }
    }
    if (!a.dmarc_policy || a.dmarc_policy === "missing") {
      gap += 8;
      if (!flaws.some((f) => /dmarc/i.test(f))) flaws.push("Missing DMARC policy");
    }
  }

  if (
    input.email_status === "free_webmail" &&
    (input.category === "hospitality_luxury" ||
      input.category === "real_estate" ||
      input.category === "b2b_saas" ||
      input.category === "enterprise_public")
  ) {
    gap += 15;
    if (!flaws.some((f) => /webmail|gmail|hotmail/i.test(f))) {
      flaws.push("Using free webmail on high-ticket business");
    }
  }

  gap = clamp(gap);

  // 3. INTENT SCORE (external buying/momentum signals)
  let intent = 24;
  const signals = input.signals || [];
  for (const sig of signals) {
    const s = sig.toLowerCase();
    if (/hiring|who is hiring|job/.test(s)) intent += 20;
    else if (/yc|funded|seed|series|launch hn|show hn/.test(s)) intent += 18;
    else if (/10-k|10-q|sec|filing/.test(s)) intent += 14;
    else if (/active repo|github|stars/.test(s)) intent += 14;
    else if (/audit flaw|http 500|expired ssl|unreachable/.test(s)) intent += 22;
    else intent += 8;
  }
  if (a?.http_status && a.http_status >= 500) intent += 12;
  if (a?.ssl_error) intent += 12;
  if (input.ticket_estimate) intent += 8;
  intent = clamp(intent);

  // Weighted composite score based on category definition
  const composite = clamp(
    fit * cat.weights.fit + gap * cat.weights.gap + intent * cat.weights.intent
  );

  // Priority tiering
  let priority: PriorityTier = "P3";
  const hasCriticalBreakage =
    Boolean(a?.ssl_error) ||
    (typeof a?.http_status === "number" && (a.http_status >= 500 || a.http_status === 0)) ||
    (a?.copyright_year !== null && a?.copyright_year !== undefined && a.copyright_year <= 2019);

  if (hasCriticalBreakage || composite >= 78) priority = "P0";
  else if (composite >= 62 || gap >= 50) priority = "P1";
  else if (composite >= 45) priority = "P2";

  // Confidence reflects evidence depth
  let confidence = 0.42;
  if (input.canonical_domain) confidence += 0.14;
  if (input.email) confidence += 0.12;
  if (input.email_status === "mx_verified") confidence += 0.1;
  if (a) confidence += 0.14;
  if (input.contact_name || input.phone) confidence += 0.08;
  confidence = Number(Math.min(0.98, confidence).toFixed(2));

  // Deduplicate flaws
  const uniqueFlaws = Array.from(new Set(flaws)).slice(0, 6);

  // Plain-language explainable verdict (OpenOutreach style)
  const topFlaw = uniqueFlaws[0];
  let verdictReason: string;
  if (hasCriticalBreakage && topFlaw) {
    verdictReason = `Urgent ${priority} target in ${cat.shortName}: live check confirmed "${topFlaw}", creating immediate revenue/trust risk worth pitching right away.`;
  } else if (topFlaw && fit >= 65) {
    verdictReason = `Strong ${cat.shortName} fit (${fit}/100) with clear digital gap ("${topFlaw}") and ${input.email_status === "mx_verified" ? "MX-verified contact channel" : "reachable public details"}.`;
  } else if (signals.length > 0) {
    verdictReason = `Active ${cat.shortName} intent signal (${signals.slice(0, 2).join(", ")}) paired with ${fit >= 60 ? "solid" : "moderate"} profile completeness.`;
  } else {
    verdictReason = `Baseline ${cat.shortName} prospect (${composite}/100 composite); run live audit or waterfall enrichment to strengthen buying-signal confidence before outreach.`;
  }

  // Framework-specific qualification snapshot
  const frameworkDetails = buildFrameworkSnapshot(cat.framework, input, fit, gap, intent, topFlaw);

  return {
    fit_score: fit,
    gap_score: gap,
    intent_score: intent,
    composite_score: composite,
    confidence,
    priority,
    verdict_reason: verdictReason,
    framework_name: cat.framework,
    framework_details: frameworkDetails,
    detected_flaws: uniqueFlaws,
  };
}

function buildFrameworkSnapshot(
  framework: string,
  input: ScoringInput,
  fit: number,
  gap: number,
  intent: number,
  topFlaw?: string
): Record<string, string> {
  if (framework === "MEDDIC") {
    return {
      Metrics: input.ticket_estimate ? `Est. ticket ${input.ticket_estimate}` : "Estimate pending",
      "Economic Buyer": input.contact_role || "Identify Owner / Director",
      "Identify Pain": topFlaw || (gap >= 40 ? "Digital maturity gap detected" : "Audit recommended"),
      Champion: input.contact_name || "Unassigned",
      "Decision Signal": intent >= 55 ? "High urgency" : "Discovery stage",
    };
  }
  if (framework === "CHAMP") {
    return {
      Challenges: topFlaw || "Confirm workflow/growth bottleneck",
      Authority: input.contact_role || "Verify decision maker",
      Money: input.ticket_estimate || (fit >= 65 ? "Likely funded / active" : "Unconfirmed"),
      Prioritization: intent >= 60 ? "Active timing window" : "Nurture / educate",
    };
  }
  return {
    Budget: input.ticket_estimate || (fit >= 65 ? "Qualified tier" : "Needs validation"),
    Authority: input.contact_role || (input.contact_name ? "Named contact" : "General inbox"),
    Need: topFlaw || (gap >= 35 ? "Website/channel upgrade need" : "To be verified"),
    Timeline: intent >= 60 ? "Immediate (P0/P1)" : "30-90 days",
  };
}
