import { getCircuitBreaker, getRateLimiter } from "@/lib/engine/rate-limit";
import { sanitizeUntrustedText } from "@/lib/security/sanitize";
import type { CategorySlug, DiscoveryCandidate } from "@/lib/types";

export interface DiscoveryQuery {
  category: CategorySlug;
  query: string;
  location?: string;
  limit?: number;
}

export interface ConnectorResult {
  connector: string;
  candidates: DiscoveryCandidate[];
  warning?: string;
  error?: string;
  latencyMs: number;
}

export async function discoverFromOverpass(input: DiscoveryQuery): Promise<ConnectorResult> {
  const start = Date.now();
  const cb = getCircuitBreaker("overpass");
  const limiter = getRateLimiter("overpass", 2, 0.25);

  if (!cb.canExecute()) {
    return { connector: "overpass", candidates: [], error: "Circuit breaker open for Overpass API.", latencyMs: 0 };
  }
  if (!limiter.tryAcquire()) {
    return { connector: "overpass", candidates: [], error: "Rate limit reached for Overpass API; retry shortly.", latencyMs: 0 };
  }

  const city = sanitizeUntrustedText(input.location || "New Delhi", 60);
  const keyword = sanitizeUntrustedText(input.query || "clinic", 40).toLowerCase();
  const limit = Math.min(20, Math.max(3, input.limit ?? 10));

  const osmFilter = /dental|dentist/.test(keyword)
    ? `["amenity"="dentist"]`
    : /clinic|hospital|medspa|doctor/.test(keyword)
      ? `["amenity"~"clinic|doctors"]`
      : /hotel|villa|resort/.test(keyword)
        ? `["tourism"~"hotel|guest_house|resort"]`
        : /restaurant|cafe|bakery/.test(keyword)
          ? `["amenity"~"restaurant|cafe"]`
          : /real estate|property|broker/.test(keyword)
            ? `["office"="estate_agent"]`
            : /architect|interior/.test(keyword)
              ? `["office"="architect"]`
              : `["shop"]`;

  const ql = `[out:json][timeout:12];area["name"="${city}"]->.a;(node${osmFilter}(area.a);way${osmFilter}(area.a););out center tags ${limit * 2};`;

  try {
    const resp = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "LeadForgeOS/1.0 (internship-research-project)",
      },
      body: `data=${encodeURIComponent(ql)}`,
      signal: AbortSignal.timeout(14_000),
    });

    if (!resp.ok) {
      cb.recordFailure();
      return {
        connector: "overpass",
        candidates: [],
        error: `Overpass API returned HTTP ${resp.status}`,
        latencyMs: Date.now() - start,
      };
    }

    const data = (await resp.json()) as {
      elements?: Array<{
        tags?: Record<string, string>;
      }>;
    };
    cb.recordSuccess();

    const candidates: DiscoveryCandidate[] = [];
    for (const el of data.elements || []) {
      const tags = el.tags || {};
      const name = tags.name ? sanitizeUntrustedText(tags.name, 100) : "";
      if (!name) continue;
      const website = tags.website || tags["contact:website"] || null;
      const email = tags.email || tags["contact:email"] || null;
      const phone = tags.phone || tags["contact:phone"] || null;
      const ig = tags["contact:instagram"] || null;
      const socials: Record<string, string> = {};
      if (ig) socials.instagram = ig;

      const signals: string[] = ["OSM verified listing"];
      if (!website) signals.push("No website listed on map");

      candidates.push({
        company_name: name,
        website_url: website,
        contact_name: null,
        contact_role: null,
        email,
        phone,
        social_links: socials,
        category: input.category,
        sub_niche: tags.amenity || tags.tourism || tags.office || tags.shop || input.query || "Local Business",
        location: [tags["addr:suburb"], tags["addr:city"] || city].filter(Boolean).join(", "),
        country: tags["addr:country"] || (/(delhi|mumbai|jaipur|bengaluru|gurugram|noida|goa)/i.test(city) ? "India" : ""),
        ticket_estimate: null,
        source_type: "OpenStreetMap Overpass",
        signals,
      });
      if (candidates.length >= limit) break;
    }

    return {
      connector: "overpass",
      candidates,
      warning: candidates.length === 0 ? `No named OSM listings found for "${city}" / "${keyword}".` : undefined,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    cb.recordFailure();
    return {
      connector: "overpass",
      candidates: [],
      error: `Overpass request failed: ${(err as Error).message}`,
      latencyMs: Date.now() - start,
    };
  }
}

export async function discoverFromHackerNews(input: DiscoveryQuery): Promise<ConnectorResult> {
  const start = Date.now();
  const cb = getCircuitBreaker("hackernews");
  const limiter = getRateLimiter("hackernews", 5, 1);

  if (!cb.canExecute()) {
    return { connector: "hackernews", candidates: [], error: "Circuit breaker open for Hacker News API.", latencyMs: 0 };
  }
  if (!limiter.tryAcquire()) {
    return { connector: "hackernews", candidates: [], error: "Rate limit reached for HN API.", latencyMs: 0 };
  }

  const limit = Math.min(20, Math.max(3, input.limit ?? 10));
  const rawQuery = sanitizeUntrustedText(input.query || "saas", 80);
  const tag = input.category === "recruiting_tech" ? "comment" : "show_hn";
  const endpoint = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(rawQuery)}&tags=${tag}&hitsPerPage=${limit * 2}`;

  try {
    const resp = await fetch(endpoint, {
      headers: { "User-Agent": "LeadForgeOS/1.0" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      cb.recordFailure();
      return { connector: "hackernews", candidates: [], error: `HN Algolia returned HTTP ${resp.status}`, latencyMs: Date.now() - start };
    }

    const data = (await resp.json()) as {
      hits?: Array<{
        title?: string;
        url?: string;
        author?: string;
        comment_text?: string;
        points?: number;
        created_at?: string;
      }>;
    };
    cb.recordSuccess();

    const candidates: DiscoveryCandidate[] = [];
    for (const hit of data.hits || []) {
      if (tag === "show_hn") {
        const cleanTitle = sanitizeUntrustedText((hit.title || "").replace(/^Show HN:\s*/i, ""), 120);
        if (!cleanTitle) continue;
        const companyName = cleanTitle.split(/\s[–—-]\s|:\s/)[0].trim().slice(0, 80);
        candidates.push({
          company_name: companyName || cleanTitle.slice(0, 50),
          website_url: hit.url || null,
          contact_name: hit.author || null,
          contact_role: "Founder / Maker",
          email: null,
          phone: null,
          social_links: (hit.author ? { hackernews: `https://news.ycombinator.com/user?id=${hit.author}` } : {}) as Record<string, string>,
          category: input.category,
          sub_niche: "Show HN Launch",
          location: "Remote / Global",
          country: "Global",
          ticket_estimate: null,
          source_type: "Hacker News Algolia",
          signals: ["Show HN launch", ...(typeof hit.points === "number" && hit.points >= 20 ? [`${hit.points} HN pts`] : [])],
          raw_meta: { title: cleanTitle, created_at: hit.created_at },
        });
      } else {
        const text = sanitizeUntrustedText(hit.comment_text || "", 400);
        if (!text || text.length < 40) continue;
        const firstLine = text.split("|")[0].trim().slice(0, 60);
        const urlMatch = text.match(/https?:\/\/[^\s)>"']+/);
        candidates.push({
          company_name: firstLine || hit.author || "HN Hiring Team",
          website_url: urlMatch ? urlMatch[0] : null,
          contact_name: hit.author || null,
          contact_role: "Hiring Contact",
          email: (text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i) || [])[0] || null,
          phone: null,
          social_links: {},
          category: input.category,
          sub_niche: "Hiring Thread",
          location: input.location || "Remote / Global",
          country: "Global",
          ticket_estimate: null,
          source_type: "Hacker News Algolia",
          signals: ["Active hiring signal"],
        });
      }
      if (candidates.length >= limit) break;
    }

    return { connector: "hackernews", candidates, latencyMs: Date.now() - start };
  } catch (err) {
    cb.recordFailure();
    return { connector: "hackernews", candidates: [], error: `HN Algolia error: ${(err as Error).message}`, latencyMs: Date.now() - start };
  }
}

export async function discoverFromGitHub(
  input: DiscoveryQuery,
  githubToken?: string
): Promise<ConnectorResult> {
  const start = Date.now();
  const cb = getCircuitBreaker("github");
  const limiter = getRateLimiter("github", 4, 0.5);

  if (!cb.canExecute()) {
    return { connector: "github", candidates: [], error: "Circuit breaker open for GitHub API.", latencyMs: 0 };
  }
  if (!limiter.tryAcquire()) {
    return { connector: "github", candidates: [], error: "Rate limit reached for GitHub API.", latencyMs: 0 };
  }

  const limit = Math.min(15, Math.max(3, input.limit ?? 8));
  const query = sanitizeUntrustedText(input.query || "ai agent", 60);
  const endpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${limit}`;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "LeadForgeOS/1.0",
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;

  try {
    const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10_000) });
    if (!resp.ok) {
      cb.recordFailure();
      return {
        connector: "github",
        candidates: [],
        error: `GitHub API returned HTTP ${resp.status}${resp.status === 403 ? " (add optional GITHUB_TOKEN in Settings)" : ""}`,
        latencyMs: Date.now() - start,
      };
    }

    const data = (await resp.json()) as {
      items?: Array<{
        name: string;
        full_name: string;
        homepage?: string | null;
        html_url: string;
        description?: string | null;
        stargazers_count: number;
        language?: string | null;
        owner?: { login: string; type: string; html_url: string };
      }>;
    };
    cb.recordSuccess();

    const candidates: DiscoveryCandidate[] = (data.items || []).slice(0, limit).map((repo) => ({
      company_name: repo.owner?.login || repo.name,
      website_url: repo.homepage && /^https?:\/\//i.test(repo.homepage) ? repo.homepage : repo.html_url,
      contact_name: repo.owner?.type === "User" ? repo.owner.login : null,
      contact_role: repo.owner?.type === "Organization" ? "Engineering Team" : "Maintainer",
      email: null,
      phone: null,
      social_links: { github: repo.html_url },
      category: input.category,
      sub_niche: repo.language ? `${repo.language} OSS` : "Open Source",
      location: input.location || "Global",
      country: "Global",
      ticket_estimate: null,
      source_type: "GitHub Public API",
      signals: ["Active repo", `${repo.stargazers_count} stars`],
    }));

    return { connector: "github", candidates, latencyMs: Date.now() - start };
  } catch (err) {
    cb.recordFailure();
    return { connector: "github", candidates: [], error: `GitHub error: ${(err as Error).message}`, latencyMs: Date.now() - start };
  }
}

export async function discoverFromSecEdgar(input: DiscoveryQuery): Promise<ConnectorResult> {
  const start = Date.now();
  const cb = getCircuitBreaker("sec_edgar");
  const limiter = getRateLimiter("sec_edgar", 3, 0.5);

  if (!cb.canExecute()) {
    return { connector: "sec_edgar", candidates: [], error: "Circuit breaker open for SEC EDGAR.", latencyMs: 0 };
  }
  if (!limiter.tryAcquire()) {
    return { connector: "sec_edgar", candidates: [], error: "Rate limit reached for SEC EDGAR.", latencyMs: 0 };
  }

  const limit = Math.min(15, Math.max(3, input.limit ?? 8));
  const query = sanitizeUntrustedText(input.query || "software", 60);
  const endpoint = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(query)}&forms=10-K&size=${limit}`;

  try {
    const resp = await fetch(endpoint, {
      headers: {
        "User-Agent": "LeadForgeOS InternshipResearch/1.0 (contact@leadforge-demo.local)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!resp.ok) {
      cb.recordFailure();
      return { connector: "sec_edgar", candidates: [], error: `SEC EDGAR returned HTTP ${resp.status}`, latencyMs: Date.now() - start };
    }

    const data = (await resp.json()) as {
      hits?: {
        hits?: Array<{
          _source?: {
            display_names?: string[];
            ciks?: string[];
            form?: string;
            file_date?: string;
            biz_locations?: string[];
          };
        }>;
      };
    };
    cb.recordSuccess();

    const seen = new Set<string>();
    const candidates: DiscoveryCandidate[] = [];
    for (const h of data.hits?.hits || []) {
      const s = h._source || {};
      const rawName = s.display_names?.[0] || "";
      const company = rawName.replace(/\s*\(CIK.*$/i, "").trim();
      if (!company || seen.has(company.toLowerCase())) continue;
      seen.add(company.toLowerCase());
      const cik = s.ciks?.[0] || "";

      candidates.push({
        company_name: company,
        website_url: null,
        contact_name: null,
        contact_role: "Investor Relations / CFO",
        email: null,
        phone: null,
        social_links: (cik ? { sec: `https://www.sec.gov/edgar/browse/?CIK=${cik}` } : {}) as Record<string, string>,
        category: input.category,
        sub_niche: `Public Co (${s.form || "10-K"})`,
        location: s.biz_locations?.[0] || "United States",
        country: "USA",
        ticket_estimate: "Enterprise ABM ($50k+)",
        source_type: "SEC EDGAR API",
        signals: [`SEC ${s.form || "10-K"} filing`, s.file_date ? `Filed ${s.file_date}` : "Public company"],
      });
      if (candidates.length >= limit) break;
    }

    return { connector: "sec_edgar", candidates, latencyMs: Date.now() - start };
  } catch (err) {
    cb.recordFailure();
    return { connector: "sec_edgar", candidates: [], error: `SEC EDGAR error: ${(err as Error).message}`, latencyMs: Date.now() - start };
  }
}

export async function discoverFromYcOss(input: DiscoveryQuery): Promise<ConnectorResult> {
  const start = Date.now();
  const cb = getCircuitBreaker("yc_oss");
  if (!cb.canExecute()) {
    return { connector: "yc_oss", candidates: [], error: "Circuit breaker open for YC OSS API.", latencyMs: 0 };
  }

  const limit = Math.min(20, Math.max(3, input.limit ?? 10));
  const query = sanitizeUntrustedText(input.query || "ai", 60).toLowerCase();

  try {
    const resp = await fetch("https://yc-oss.github.io/api/companies/hiring.json", {
      headers: { "User-Agent": "LeadForgeOS/1.0" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      cb.recordFailure();
      return { connector: "yc_oss", candidates: [], error: `YC OSS returned HTTP ${resp.status}`, latencyMs: Date.now() - start };
    }

    const list = (await resp.json()) as Array<{
      name: string;
      website?: string;
      one_liner?: string;
      all_locations?: string;
      batch?: string;
      industries?: string[];
      isHiring?: boolean;
      slug?: string;
    }>;
    cb.recordSuccess();

    const matches = list.filter((c) => {
      const hay = `${c.name} ${c.one_liner || ""} ${(c.industries || []).join(" ")} ${c.all_locations || ""}`.toLowerCase();
      return !query || hay.includes(query);
    });

    const candidates: DiscoveryCandidate[] = matches.slice(0, limit).map((c) => ({
      company_name: sanitizeUntrustedText(c.name, 90),
      website_url: c.website || null,
      contact_name: null,
      contact_role: "Founder / CEO",
      email: null,
      phone: null,
      social_links: (c.slug ? { yc: `https://www.ycombinator.com/companies/${c.slug}` } : {}) as Record<string, string>,
      category: input.category,
      sub_niche: c.industries?.[0] || "YC Startup",
      location: c.all_locations || "San Francisco, CA",
      country: /india/i.test(c.all_locations || "") ? "India" : /uk|london/i.test(c.all_locations || "") ? "UK" : "USA",
      ticket_estimate: "Funded Startup",
      source_type: "YC OSS Index",
      signals: [c.batch ? `YC ${c.batch}` : "YC backed", ...(c.isHiring ? ["Actively hiring"] : [])],
    }));

    return {
      connector: "yc_oss",
      candidates,
      warning: candidates.length === 0 ? `No YC hiring companies matched "${query}".` : undefined,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    cb.recordFailure();
    return { connector: "yc_oss", candidates: [], error: `YC OSS error: ${(err as Error).message}`, latencyMs: Date.now() - start };
  }
}
