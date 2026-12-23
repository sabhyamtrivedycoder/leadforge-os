import { getCategory } from "@/lib/categories";
import { getSetting } from "@/lib/db/client";
import {
  type ConnectorResult,
  type DiscoveryQuery,
  discoverFromGitHub,
  discoverFromHackerNews,
  discoverFromOverpass,
  discoverFromSecEdgar,
  discoverFromYcOss,
} from "@/lib/connectors/providers";
import type { CategorySlug } from "@/lib/types";

export const AVAILABLE_CONNECTORS = [
  { id: "overpass", name: "OpenStreetMap Overpass", keyRequired: false, bestFor: "Local SMB, Real Estate, Luxury" },
  { id: "hackernews", name: "Hacker News Algolia", keyRequired: false, bestFor: "B2B SaaS, Startups, Hiring" },
  { id: "yc_oss", name: "YC OSS Startup Index", keyRequired: false, bestFor: "Startups & Funded Ventures" },
  { id: "github", name: "GitHub Public REST API", keyRequired: false, bestFor: "Agencies, SaaS, Technical Talent" },
  { id: "sec_edgar", name: "SEC EDGAR Public Filings", keyRequired: false, bestFor: "Enterprise & Public ABM" },
] as const;

export type ConnectorId = (typeof AVAILABLE_CONNECTORS)[number]["id"];

export async function runConnectorDiscovery(
  connector: ConnectorId,
  input: DiscoveryQuery
): Promise<ConnectorResult> {
  switch (connector) {
    case "overpass":
      return discoverFromOverpass(input);
    case "hackernews":
      return discoverFromHackerNews(input);
    case "yc_oss":
      return discoverFromYcOss(input);
    case "github":
      return discoverFromGitHub(input, getSetting("github_api_key"));
    case "sec_edgar":
      return discoverFromSecEdgar(input);
    default:
      return {
        connector,
        candidates: [],
        error: `Unknown connector: ${connector}`,
        latencyMs: 0,
      };
  }
}

export function buildDorkQueries(options: {
  category: CategorySlug;
  city?: string;
  niche?: string;
}) {
  const cat = getCategory(options.category);
  const city = (options.city || "New Delhi").trim();
  const niche = (options.niche || cat.shortName).trim();

  return cat.dorkTemplates.map((tpl) => {
    const query = tpl.query.replace(/\{city\}/g, city).replace(/\{niche\}/g, niche);
    return {
      label: tpl.label,
      platform: tpl.platform,
      query,
      searchUrl: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    };
  });
}
