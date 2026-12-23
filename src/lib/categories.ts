import type { CategoryDefinition, CategorySlug } from "@/lib/types";

export const CATEGORIES: CategoryDefinition[] = [
  {
    slug: "local_smb",
    name: "Local Businesses & SMBs",
    shortName: "Local SMB",
    description: "Clinics, dental practices, salons, cafes, gyms, and neighborhood service providers.",
    icon: "MapPin",
    accentHex: "#2563EB",
    connectors: ["overpass", "dorks", "csv"],
    framework: "BANT",
    weights: { fit: 0.35, gap: 0.45, intent: 0.2 },
    auditFocus: ["Missing or broken website", "Slow mobile TTFB", "Missing phone/booking CTA", "Outdated copyright"],
    dorkTemplates: [
      { label: "Clinics missing modern site", query: 'site:.in OR site:.com "{city}" "{niche}" "powered by godaddy" OR "wixsite"', platform: "Google" },
      { label: "Local businesses with Gmail", query: '"{city}" "{niche}" "@gmail.com" "contact"', platform: "Google" },
      { label: "Instagram local directory", query: 'site:instagram.com "{city}" "{niche}" "DM for booking"', platform: "Instagram" },
    ],
    outreachTemplates: {
      email: {
        subject: "Quick idea for {{company}} in {{city}}",
        body: "Hi {{contact}},\n\nI was looking at top {{niche}} businesses in {{city}} and noticed {{flaw}}. When local customers search on their phone, that quietly leaks booked inquiries every week.\n\n{{reason}}\n\nWould you be open to a 60-second teardown showing how to fix it?",
      },
      whatsapp: "Hi {{contact}}, saw {{company}} while researching {{niche}} in {{city}}. Noticed {{flaw}} which can cost mobile bookings. Can I send a quick 60-second fix preview?",
      linkedin: "Hi {{contact}}, came across {{company}} in {{city}} — noticed {{flaw}}. Happy to share a quick breakdown if useful.",
    },
  },
  {
    slug: "b2b_saas",
    name: "B2B SaaS & Software",
    shortName: "B2B SaaS",
    description: "Early-stage through growth-stage software products, dev tools, and vertical SaaS.",
    icon: "Layers",
    accentHex: "#4F46E5",
    connectors: ["hackernews", "yc_oss", "github", "csv"],
    framework: "CHAMP",
    weights: { fit: 0.4, gap: 0.25, intent: 0.35 },
    auditFocus: ["Launch recency", "SPF/DMARC email auth", "OpenGraph share cards", "SEO meta & TTFB"],
    dorkTemplates: [
      { label: "Show HN recent launches", query: 'site:news.ycombinator.com "Show HN" "{niche}" 2026', platform: "Hacker News" },
      { label: "Pricing pages without Intercom", query: 'inurl:/pricing "{niche}" "book a demo" "SaaS"', platform: "Google" },
      { label: "LinkedIn SaaS founders", query: 'site:linkedin.com/in "Founder" "{niche}" "SaaS" "{city}"', platform: "LinkedIn" },
    ],
    outreachTemplates: {
      email: {
        subject: "Saw {{company}}'s launch — quick technical note",
        body: "Hi {{contact}},\n\nCame across {{company}} and checked your public storefront/domain posture. {{reason}}\n\nSpecifically noticed: {{flaw}}. Teams scaling outbound or PLG trials usually see immediate lift after tightening this.\n\nWant me to send the concise checklist I ran?",
      },
      whatsapp: "Hi {{contact}}, congrats on the momentum at {{company}}. Noticed {{flaw}} during a quick audit — happy to share the notes.",
      linkedin: "Hey {{contact}}, saw {{company}} on our SaaS radar. {{reason}} Open to a quick technical note on {{flaw}}?",
    },
  },
  {
    slug: "ecommerce_d2c",
    name: "E-commerce & D2C Brands",
    shortName: "E-commerce",
    description: "Shopify, WooCommerce, and custom direct-to-consumer consumer brands.",
    icon: "ShoppingBag",
    accentHex: "#0D9488",
    connectors: ["dorks", "csv", "overpass"],
    framework: "BANT",
    weights: { fit: 0.35, gap: 0.4, intent: 0.25 },
    auditFocus: ["Storefront platform", "HTML payload bloat >300KB", "Mobile viewport", "WhatsApp/OG product cards"],
    dorkTemplates: [
      { label: "Shopify D2C stores", query: 'site:myshopify.com OR "cdn.shopify.com" "{niche}" "{city}"', platform: "Google" },
      { label: "WooCommerce stores", query: '"wp-content/plugins/woocommerce" "{niche}" "{city}"', platform: "Google" },
      { label: "Instagram D2C labels", query: 'site:instagram.com "{niche}" "shop now" "{city}"', platform: "Instagram" },
    ],
    outreachTemplates: {
      email: {
        subject: "Storefront speed note for {{company}}",
        body: "Hi {{contact}},\n\nRan a lightweight speed and conversion check on {{company}}'s storefront. {{flaw}} — on paid social traffic, heavy pages drag down ROAS directly.\n\n{{reason}}\n\nHappy to share the exact audit snapshot if helpful.",
      },
      whatsapp: "Hi {{contact}}, checked {{company}}'s store on mobile and noticed {{flaw}}. Tightening that usually improves checkout conversion fast — want the 3-bullet teardown?",
      linkedin: "Hi {{contact}}, love what {{company}} is building. Spotted {{flaw}} on your storefront that may be costing mobile checkouts — glad to share notes.",
    },
  },
  {
    slug: "agencies",
    name: "Agencies & Consultancies",
    shortName: "Agencies",
    description: "Creative studios, performance marketing agencies, dev shops, and B2B consultancies.",
    icon: "Briefcase",
    accentHex: "#7C3AED",
    connectors: ["github", "dorks", "csv"],
    framework: "CHAMP",
    weights: { fit: 0.4, gap: 0.3, intent: 0.3 },
    auditFocus: ["Tech stack modernization", "Portfolio TTFB", "DMARC/SPF posture", "GitHub/OSS presence"],
    dorkTemplates: [
      { label: "Boutique digital agencies", query: 'site:linkedin.com/company "{niche} agency" "{city}" "11-50 employees"', platform: "LinkedIn" },
      { label: "Agency sites on Elementor", query: '"{niche} agency" "elementor" "{city}"', platform: "Google" },
      { label: "Clutch / directory firms", query: 'site:clutch.co "{niche}" "{city}"', platform: "Clutch" },
    ],
    outreachTemplates: {
      email: {
        subject: "Partner / pipeline idea for {{company}}",
        body: "Hi {{contact}},\n\nNoticed {{company}} while mapping {{niche}} agencies in {{city}}. {{reason}}\n\nOne quick thing stood out: {{flaw}}. Thought I would flag it alongside a lightweight automation/delivery idea for your client pipeline.",
      },
      whatsapp: "Hi {{contact}}, saw {{company}}'s work in {{city}}. Flagging one quick site detail ({{flaw}}) plus an idea that can help your team ship faster.",
      linkedin: "Hi {{contact}}, great portfolio at {{company}}. Noticed {{flaw}} during a quick look — open to connecting?",
    },
  },
  {
    slug: "real_estate",
    name: "Real Estate & Luxury Property",
    shortName: "Real Estate",
    description: "Ultra-prime brokerages, villa developers, turnkey builders, and commercial advisors.",
    icon: "Building2",
    accentHex: "#B45309",
    connectors: ["overpass", "dorks", "csv"],
    framework: "MEDDIC",
    weights: { fit: 0.35, gap: 0.45, intent: 0.2 },
    auditFocus: ["Legacy WordPress/Wix", "Missing WhatsApp OG previews", "SSL/DNS errors", "High-ticket positioning gap"],
    dorkTemplates: [
      { label: "Luxury builders & villas", query: '"{city}" "luxury villas" OR "turnkey builder" "contact"', platform: "Google" },
      { label: "Brokerages on WordPress", query: '"{city}" "real estate" "wp-content" "enquiry"', platform: "Google" },
      { label: "LinkedIn real estate heads", query: 'site:linkedin.com/in "Director" "Real Estate" "{city}"', platform: "LinkedIn" },
    ],
    outreachTemplates: {
      email: {
        subject: "Digital presentation note for {{company}}",
        body: "Hi {{contact}},\n\nHigh-ticket buyers judge project credibility before ever booking a site visit. While auditing {{niche}} leaders in {{city}}, we noticed {{flaw}} on {{company}}'s domain.\n\n{{reason}}\n\nCan I send over a brief visual concept tailored to your listings?",
      },
      whatsapp: "Hi {{contact}}, researched luxury property firms in {{city}} and spotted {{flaw}} on {{company}}'s website. Sharing links on WhatsApp loses impact without rich previews — happy to share a quick fix.",
      linkedin: "Hi {{contact}}, impressive portfolio at {{company}}. Spotted {{flaw}} on your site — would a concise upgrade brief be useful?",
    },
  },
  {
    slug: "startups_funded",
    name: "Startups & Funded Ventures",
    shortName: "Startups",
    description: "YC-backed startups, freshly launched products, and high-growth venture teams.",
    icon: "Rocket",
    accentHex: "#DC2626",
    connectors: ["yc_oss", "hackernews", "csv"],
    framework: "CHAMP",
    weights: { fit: 0.35, gap: 0.2, intent: 0.45 },
    auditFocus: ["YC batch / funding signal", "Active hiring status", "Domain email hygiene", "Launch momentum"],
    dorkTemplates: [
      { label: "YC batch startups", query: 'site:ycombinator.com/companies "{niche}" "Hiring"', platform: "YC" },
      { label: "Launch HN threads", query: 'site:news.ycombinator.com "Launch HN" "{niche}"', platform: "Hacker News" },
      { label: "Seed announcements", query: '"raises seed" OR "pre-seed" "{niche}" "{city}" 2026', platform: "Google" },
    ],
    outreachTemplates: {
      email: {
        subject: "Congrats on {{company}} — quick note",
        body: "Hi {{contact}},\n\nSaw {{company}} moving fast in the {{niche}} space. {{reason}}\n\nWhile looking over your public setup, I also flagged {{flaw}}. Happy to share a 2-minute breakdown if you are tightening GTM or infra this quarter.",
      },
      whatsapp: "Hi {{contact}}, great momentum on {{company}}. Quick technical flag: {{flaw}}. Let me know if you want the short notes.",
      linkedin: "Congrats on the traction at {{company}}, {{contact}}. {{reason}} Would love to connect.",
    },
  },
  {
    slug: "enterprise_public",
    name: "Enterprise & Public Companies",
    shortName: "Enterprise",
    description: "Publicly traded accounts and high-ACV ABM targets sourced via SEC EDGAR filings.",
    icon: "Landmark",
    accentHex: "#0F172A",
    connectors: ["sec_edgar", "csv", "dorks"],
    framework: "MEDDIC",
    weights: { fit: 0.45, gap: 0.2, intent: 0.35 },
    auditFocus: ["Verified CIK & filing recency", "SPF 10-lookup limit", "DMARC enforcement", "Site reliability"],
    dorkTemplates: [
      { label: "SEC 10-K executive mentions", query: 'site:sec.gov/Archives "{niche}" "10-K" 2026', platform: "SEC EDGAR" },
      { label: "Enterprise VP ops/engineering", query: 'site:linkedin.com/in "VP" "{niche}" "{city}"', platform: "LinkedIn" },
    ],
    outreachTemplates: {
      email: {
        subject: "Public-domain posture check for {{company}}",
        body: "Hi {{contact}},\n\nWe monitor public corporate filings and domain readiness across {{niche}} organizations. {{reason}}\n\nOur passive check surfaced: {{flaw}}. Happy to forward the executive summary if your team reviews vendor/domain hygiene this quarter.",
      },
      whatsapp: "Hi {{contact}}, reaching out with a brief executive domain-hygiene note for {{company}} ({{flaw}}). Best email to send the summary?",
      linkedin: "Hi {{contact}}, following {{company}}'s recent public filings. {{reason}} Open to exchanging a brief note?",
    },
  },
  {
    slug: "recruiting_tech",
    name: "Recruiting & Technical Talent",
    shortName: "Recruiting",
    description: "Engineering organizations actively hiring and notable open-source maintainers.",
    icon: "Users",
    accentHex: "#059669",
    connectors: ["github", "hackernews", "csv"],
    framework: "BANT",
    weights: { fit: 0.45, gap: 0.15, intent: 0.4 },
    auditFocus: ["Active GitHub repos & stars", "Public profile email", "HN Who is Hiring recency", "Tech stack match"],
    dorkTemplates: [
      { label: "HN Who is Hiring", query: 'site:news.ycombinator.com "Who is hiring" "{niche}" "remote"', platform: "Hacker News" },
      { label: "GitHub maintainers", query: 'site:github.com "{niche}" "location:{city}"', platform: "GitHub" },
      { label: "Greenhouse/Lever boards", query: 'site:boards.greenhouse.io OR site:jobs.lever.co "{niche}" "{city}"', platform: "ATS" },
    ],
    outreachTemplates: {
      email: {
        subject: "Re: {{company}} engineering / talent",
        body: "Hi {{contact}},\n\nSaw your technical footprint around {{niche}}. {{reason}}\n\nIf you are sourcing specialized builders or automating outreach to active OSS engineers, I put together a targeted shortlist worth glancing at.",
      },
      whatsapp: "Hi {{contact}}, saw {{company}} active in {{niche}}. Built a quick filtered shortlist if you are hiring or partnering right now.",
      linkedin: "Hi {{contact}}, impressive engineering signal at {{company}}. {{reason}} Happy to connect.",
    },
  },
  {
    slug: "creators_influencers",
    name: "Creators & Influencers",
    shortName: "Creators",
    description: "YouTube channels, newsletter authors, and social creators for brand partnerships.",
    icon: "Radio",
    accentHex: "#DB2777",
    connectors: ["dorks", "csv"],
    framework: "BANT",
    weights: { fit: 0.4, gap: 0.25, intent: 0.35 },
    auditFocus: ["Media kit / contact email", "Website link quality", "Brand-fit & audience niche", "Cross-platform presence"],
    dorkTemplates: [
      { label: "YouTube business emails", query: 'site:youtube.com "{niche}" "for business inquiries" "@gmail.com"', platform: "YouTube" },
      { label: "Substack niche authors", query: 'site:substack.com "{niche}" "sponsorship"', platform: "Substack" },
      { label: "Instagram creator bios", query: 'site:instagram.com "{niche}" "collab" OR "partnerships" "{city}"', platform: "Instagram" },
    ],
    outreachTemplates: {
      email: {
        subject: "Partnership idea with {{company}}",
        body: "Hi {{contact}},\n\nReally enjoy your coverage of {{niche}}. {{reason}}\n\nWe are planning a targeted creator campaign and would love to check your current media kit, audience breakdown, and availability.",
      },
      whatsapp: "Hi {{contact}}, loved your recent {{niche}} content. Reaching out about a potential paid partnership — can you share your media kit?",
      linkedin: "Hi {{contact}}, following your {{niche}} content closely. Would love to explore a partnership collaboration.",
    },
  },
  {
    slug: "hospitality_luxury",
    name: "Hospitality, Luxury & Exports",
    shortName: "Luxury / Export",
    description: "Heritage villas, haute jewelers, bespoke tailors, medspas, and global B2B exporters.",
    icon: "Gem",
    accentHex: "#9333EA",
    connectors: ["overpass", "csv", "dorks"],
    framework: "MEDDIC",
    weights: { fit: 0.3, gap: 0.5, intent: 0.2 },
    auditFocus: ["HTTP 500 / SSL expiry", "Free webmail on luxury brand", "Heavy Elementor/Wix bloat", "Missing WhatsApp OG preview"],
    dorkTemplates: [
      { label: "Luxury heritage villas", query: '"{city}" "heritage villa" OR "luxury resort" "wp-content"', platform: "Google" },
      { label: "B2B handicraft/rug exporters", query: '"{city}" "exporter" "rugs" OR "jewelry" "info@"', platform: "Google" },
      { label: "Bespoke tailors using webmail", query: '"{city}" "bespoke tailor" "@gmail.com" OR "@hotmail.com"', platform: "Google" },
    ],
    outreachTemplates: {
      email: {
        subject: "Flagship web audit for {{company}}",
        body: "Hi {{contact}},\n\nYour brand at {{company}} clearly serves a high-ticket clientele, but a live check of your domain flagged: {{flaw}}.\n\n{{reason}}\n\nFor luxury buyers comparing options on mobile or WhatsApp, fixing this protects conversion immediately. Would a 60-second walkthrough be useful?",
      },
      whatsapp: "Hi {{contact}}, researched leading {{niche}} brands in {{city}} and noticed {{flaw}} on {{company}}'s website. Happy to send a quick 60-second fix preview.",
      linkedin: "Hi {{contact}}, admire {{company}}'s craftsmanship. Spotted {{flaw}} on your live site — glad to share a concise audit brief.",
    },
  },
];

export const CATEGORY_MAP: Record<CategorySlug, CategoryDefinition> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c])
) as Record<CategorySlug, CategoryDefinition>;

export function getCategory(slug: string | null | undefined): CategoryDefinition {
  if (slug && slug in CATEGORY_MAP) {
    return CATEGORY_MAP[slug as CategorySlug];
  }
  return CATEGORY_MAP.local_smb;
}

export function inferCategoryFromNiche(niche: string | null | undefined): CategorySlug {
  const n = (niche || "").toLowerCase();
  if (/wedding|villa|resort|tailor|jewel|diamond|export|carpet|rug|handicraft|brass|couture|bridal|medspa|cosmetic|dermat|plastic|veneers|yacht/.test(n)) {
    return "hospitality_luxury";
  }
  if (/real estate|property|builder|architect|interior|construction|broker/.test(n)) {
    return "real_estate";
  }
  if (/saas|software|cloud|api|platform|ai\b|devtools|crm|analytics/.test(n)) {
    return "b2b_saas";
  }
  if (/shopify|ecommerce|e-commerce|d2c|store|retail|apparel|fashion/.test(n)) {
    return "ecommerce_d2c";
  }
  if (/agency|studio|consult|marketing|seo|design/.test(n)) {
    return "agencies";
  }
  if (/startup|yc|seed|series|venture/.test(n)) {
    return "startups_funded";
  }
  if (/public|enterprise|corp|sec|edgar/.test(n)) {
    return "enterprise_public";
  }
  if (/hire|hiring|recruit|talent|engineer|developer/.test(n)) {
    return "recruiting_tech";
  }
  if (/creator|influencer|youtube|podcast|newsletter|substack/.test(n)) {
    return "creators_influencers";
  }
  return "local_smb";
}
