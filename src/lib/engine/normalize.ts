import type { ComplianceRegion, EmailStatus, LeadRecord } from "@/lib/types";

const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "aol.com",
  "rediffmail.com",
  "proton.me",
  "protonmail.com",
  "mail.com",
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "tempmail.com",
  "10minutemail.com",
  "throwawaymail.com",
  "yopmail.com",
  "sharklasers.com",
  "trashmail.com",
]);

const ROLE_PREFIXES = new Set([
  "info",
  "contact",
  "sales",
  "hello",
  "admin",
  "support",
  "careers",
  "hr",
  "jobs",
  "billing",
  "marketing",
  "enquiry",
  "enquiries",
  "office",
  "team",
]);

const COMPANY_NOISE_WORDS = new Set([
  "inc",
  "incorporated",
  "llc",
  "ltd",
  "limited",
  "pvt",
  "private",
  "corp",
  "corporation",
  "co",
  "company",
  "group",
  "the",
  "and",
  "pte",
]);

export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed.toLowerCase() === "n/a") return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

export function normalizeDomain(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === "-" || cleaned === "n/a") return null;

  // Strip email prefix if passed an email address
  if (cleaned.includes("@") && !cleaned.includes("://")) {
    cleaned = cleaned.split("@").pop() || "";
  }

  cleaned = cleaned.replace(/^https?:\/\//, "");
  cleaned = cleaned.split("/")[0].split("?")[0].split("#")[0];
  cleaned = cleaned.replace(/:\d+$/, "");
  cleaned = cleaned.replace(/\.+$/, "");
  cleaned = cleaned.replace(/^www\./, "");

  if (!cleaned || !cleaned.includes(".") || /\s/.test(cleaned)) return null;
  return cleaned;
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase().replace(/^mailto:/, "").split("?")[0];
  if (!trimmed || trimmed === "-" || trimmed === "n/a") return null;
  return trimmed;
}

export function classifyEmailSyntax(raw: string | null | undefined): {
  email: string | null;
  status: EmailStatus;
  domain: string | null;
  isRole: boolean;
  isFree: boolean;
} {
  const email = normalizeEmail(raw);
  if (!email) {
    return { email: null, status: "unknown", domain: null, isRole: false, isFree: false };
  }

  const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (!emailRegex.test(email)) {
    return { email, status: "syntax_invalid", domain: null, isRole: false, isFree: false };
  }

  const [localPart, domain] = email.split("@");
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { email, status: "disposable", domain, isRole: false, isFree: false };
  }

  const isFree = FREE_WEBMAIL_DOMAINS.has(domain);
  const isRole = ROLE_PREFIXES.has(localPart);

  if (isFree) {
    return { email, status: "free_webmail", domain, isRole, isFree: true };
  }
  if (isRole) {
    return { email, status: "role_based", domain, isRole: true, isFree: false };
  }
  return { email, status: "unknown", domain, isRole: false, isFree: false };
}

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const decoded = raw.replace(/%20/g, " ").trim();
  if (!decoded || decoded === "-" || decoded.toLowerCase() === "n/a") return null;
  const hasPlus = decoded.startsWith("+");
  const digits = decoded.replace(/[^\d]/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : decoded.replace(/\s+/g, " ");
}

export function inferComplianceRegion(country: string | null | undefined): ComplianceRegion {
  if (!country) return "GLOBAL";
  const c = country.toLowerCase();
  if (/india|delhi|mumbai|jaipur|surat|bengaluru|noida|gurugram|goa|panipat|udaipur/.test(c)) {
    return "IN_DPDP";
  }
  if (/usa|united states|miami|new york|san francisco|california|texas|chicago|us\b/.test(c)) {
    return "US_CAN_SPAM";
  }
  if (
    /germany|france|spain|italy|netherlands|poland|sweden|ireland|portugal|eu\b|europe|berlin|paris|uk\b|london|united kingdom/.test(
      c
    )
  ) {
    return "EU_GDPR";
  }
  return "GLOBAL";
}

export function cleanCompanyTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !COMPANY_NOISE_WORDS.has(token))
    .sort();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

export function similarityRatio(a: string, b: string): number {
  const s1 = a.trim().toLowerCase();
  const s2 = b.trim().toLowerCase();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  const maxLen = Math.max(s1.length, s2.length);
  return (maxLen - levenshteinDistance(s1, s2)) / maxLen;
}

export function tokenSortRatio(a: string, b: string): number {
  const ta = cleanCompanyTokens(a).join(" ");
  const tb = cleanCompanyTokens(b).join(" ");
  if (!ta || !tb) return similarityRatio(a, b);
  return similarityRatio(ta, tb);
}

export interface DuplicateMatch {
  matchedLeadId: string;
  matchedCompany: string;
  reason: "exact_domain" | "exact_email" | "fuzzy_company_name";
  confidence: number;
}

export function findDuplicateLead(
  candidate: {
    company_name: string;
    canonical_domain?: string | null;
    email?: string | null;
  },
  existingLeads: Array<Pick<LeadRecord, "id" | "company_name" | "canonical_domain" | "email">>
): DuplicateMatch | null {
  const candDomain = normalizeDomain(candidate.canonical_domain);
  const candEmail = normalizeEmail(candidate.email);

  // 1. Exact apex domain match (ignore free webmail domains)
  if (candDomain && !FREE_WEBMAIL_DOMAINS.has(candDomain)) {
    const exactDomain = existingLeads.find(
      (lead) => lead.canonical_domain && normalizeDomain(lead.canonical_domain) === candDomain
    );
    if (exactDomain) {
      return {
        matchedLeadId: exactDomain.id,
        matchedCompany: exactDomain.company_name,
        reason: "exact_domain",
        confidence: 0.99,
      };
    }
  }

  // 2. Exact email match
  if (candEmail) {
    const exactEmail = existingLeads.find(
      (lead) => lead.email && normalizeEmail(lead.email) === candEmail
    );
    if (exactEmail) {
      return {
        matchedLeadId: exactEmail.id,
        matchedCompany: exactEmail.company_name,
        reason: "exact_email",
        confidence: 0.97,
      };
    }
  }

  // 3. Fuzzy company name match (token-sort + Levenshtein)
  let best: DuplicateMatch | null = null;
  for (const lead of existingLeads) {
    const ratio = tokenSortRatio(candidate.company_name, lead.company_name);
    if (ratio >= 0.88 && (!best || ratio > best.confidence)) {
      best = {
        matchedLeadId: lead.id,
        matchedCompany: lead.company_name,
        reason: "fuzzy_company_name",
        confidence: Number(ratio.toFixed(2)),
      };
    }
  }

  return best;
}
