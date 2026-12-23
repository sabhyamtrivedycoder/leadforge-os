import { normalizeEmail, normalizePhone } from "@/lib/engine/normalize";
import { sanitizeUntrustedText } from "@/lib/security/sanitize";
import { safeFetchText } from "@/lib/security/ssrf";

export interface SiteAuditOutput {
  http_status: number | null;
  ttfb_ms: number;
  html_kb: number;
  tech_stack: string;
  has_viewport: boolean;
  has_meta_desc: boolean;
  has_og_tags: boolean;
  copyright_year: number | null;
  ssl_error: string | null;
  raw_title: string | null;
  flaws: string[];
  extracted_emails: string[];
  extracted_phones: string[];
  extracted_socials: Record<string, string>;
  fetch_error?: string;
}

function detectTechStack(html: string): string {
  const h = html.toLowerCase();
  const stacks: string[] = [];
  if (/elementor|wp-content\/plugins\/elementor/.test(h)) stacks.push("Elementor");
  if (/wp-content|wp-includes|wordpress/.test(h)) stacks.push("WordPress");
  if (/cdn\.shopify\.com|shopify\.theme/.test(h)) stacks.push("Shopify");
  if (/woocommerce/.test(h)) stacks.push("WooCommerce");
  if (/static\.wixstatic\.com|wix\.com/.test(h)) stacks.push("Wix");
  if (/godaddy|img1\.wsimg\.com|secureserver/.test(h)) stacks.push("GoDaddy Builder");
  if (/webflow\.com|data-wf-site/.test(h)) stacks.push("Webflow");
  if (/__next_data__|_next\/static/.test(h)) stacks.push("Next.js");
  if (/squarespace\.com|static1\.squarespace/.test(h)) stacks.push("Squarespace");
  if (stacks.length === 0) return "Custom/Unknown";
  return stacks.slice(0, 3).join("+");
}

function extractContacts(html: string): {
  emails: string[];
  phones: string[];
  socials: Record<string, string>;
} {
  const emailSet = new Set<string>();
  const mailtoMatches = html.matchAll(/mailto:([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi);
  for (const m of mailtoMatches) {
    const clean = normalizeEmail(m[1]);
    if (clean && !/\.(png|jpg|jpeg|svg|webp)$/i.test(clean)) emailSet.add(clean);
  }
  if (emailSet.size < 3) {
    const textEmails = html.matchAll(/\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,10})\b/gi);
    for (const m of textEmails) {
      const clean = normalizeEmail(m[1]);
      if (
        clean &&
        !/example\.com|sentry\.io|wixpress\.com|schema\.org|\.(png|jpg|jpeg|svg|webp|js|css)$/i.test(clean)
      ) {
        emailSet.add(clean);
      }
      if (emailSet.size >= 5) break;
    }
  }

  const phoneSet = new Set<string>();
  const telMatches = html.matchAll(/tel:([+\d()\s.-]{7,20})/gi);
  for (const m of telMatches) {
    const clean = normalizePhone(m[1]);
    if (clean) phoneSet.add(clean);
    if (phoneSet.size >= 3) break;
  }

  const socials: Record<string, string> = {};
  const ig = html.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9._-]{2,35})/i);
  if (ig && !/p|reel|explore|accounts/i.test(ig[1])) socials.instagram = `@${ig[1].replace(/\/$/, "")}`;
  const li = html.match(/https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/([a-zA-Z0-9._%-]{2,60})/i);
  if (li) socials.linkedin = li[0];
  const tw = html.match(/https?:\/\/(?:www\.)?(?:twitter|x)\.com\/([a-zA-Z0-9_]{2,25})/i);
  if (tw && !/share|intent|home/i.test(tw[1])) socials.x = `@${tw[1]}`;

  return {
    emails: Array.from(emailSet),
    phones: Array.from(phoneSet),
    socials,
  };
}

export async function auditWebsiteLive(rawUrl: string): Promise<SiteAuditOutput> {
  const result = await safeFetchText(rawUrl, { timeoutMs: 8000, maxBytes: 1_500_000 });
  const flaws: string[] = [];

  if (!result.ok && result.status === 0) {
    flaws.push(result.sslError ? `SSL/TLS error (${result.sslError})` : `Unreachable (${result.error || "network error"})`);
    return {
      http_status: 0,
      ttfb_ms: result.ttfbMs,
      html_kb: 0,
      tech_stack: "Unreachable",
      has_viewport: false,
      has_meta_desc: false,
      has_og_tags: false,
      copyright_year: null,
      ssl_error: result.sslError || null,
      raw_title: null,
      flaws,
      extracted_emails: [],
      extracted_phones: [],
      extracted_socials: {},
      fetch_error: result.error,
    };
  }

  const html = result.body;
  const htmlKb = Number((result.byteLength / 1024).toFixed(1));
  const techStack = detectTechStack(html);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? sanitizeUntrustedText(titleMatch[1], 120) : null;
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasMetaDesc = /<meta[^>]+name=["']description["'][^>]*content=["'][^"']+["']/i.test(html);
  const hasOgTags = /<meta[^>]+property=["']og:(title|image|description)["']/i.test(html);

  let copyrightYear: number | null = null;
  const yearMatches = html.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d{2})/gi);
  for (const m of yearMatches) {
    const yr = Number.parseInt(m[1], 10);
    if (yr >= 2005 && yr <= new Date().getFullYear() + 1) {
      if (!copyrightYear || yr > copyrightYear) copyrightYear = yr;
    }
  }

  if (result.status >= 500) flaws.push(`HTTP ${result.status} server error`);
  else if (result.status >= 400) flaws.push(`HTTP ${result.status} client error`);
  if (result.ttfbMs > 2500) flaws.push(`Slow TTFB (${result.ttfbMs}ms)`);
  if (htmlKb > 250) flaws.push(`Heavy HTML payload (${Math.round(htmlKb)}KB)`);
  if (/wix|godaddy/i.test(techStack)) flaws.push(`Template builder detected (${techStack})`);
  if (/elementor/i.test(techStack)) flaws.push("Heavy WordPress+Elementor stack");
  if (!hasViewport) flaws.push("Missing mobile viewport tag");
  if (!hasMetaDesc) flaws.push("Missing SEO meta description");
  if (!hasOgTags) flaws.push("No OpenGraph social preview tags");
  if (copyrightYear && copyrightYear <= new Date().getFullYear() - 4) {
    flaws.push(`Outdated copyright (${copyrightYear})`);
  }

  const contacts = extractContacts(html);

  return {
    http_status: result.status,
    ttfb_ms: result.ttfbMs,
    html_kb: htmlKb,
    tech_stack: techStack,
    has_viewport: hasViewport,
    has_meta_desc: hasMetaDesc,
    has_og_tags: hasOgTags,
    copyright_year: copyrightYear,
    ssl_error: result.sslError || null,
    raw_title: rawTitle,
    flaws,
    extracted_emails: contacts.emails,
    extracted_phones: contacts.phones,
    extracted_socials: contacts.socials,
  };
}
