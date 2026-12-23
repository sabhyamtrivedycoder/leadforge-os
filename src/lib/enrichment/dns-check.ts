import dns from "node:dns/promises";
import { normalizeDomain } from "@/lib/engine/normalize";

export interface DnsHygieneResult {
  domain: string;
  mxValid: boolean;
  mxRecords: string[];
  spfPresent: boolean;
  spfRecord: string | null;
  spfLookupCount: number;
  dmarcPolicy: "reject" | "quarantine" | "none" | "missing";
  dmarcRecord: string | null;
  catchAllRisk: boolean;
  latencyMs: number;
  error?: string;
}

function countSpfLookups(spf: string): number {
  const tokens = spf.toLowerCase().split(/\s+/);
  let count = 0;
  for (const t of tokens) {
    if (
      t.startsWith("include:") ||
      t === "a" ||
      t.startsWith("a:") ||
      t.startsWith("a/") ||
      t === "mx" ||
      t.startsWith("mx:") ||
      t.startsWith("mx/") ||
      t === "ptr" ||
      t.startsWith("ptr:") ||
      t.startsWith("exists:") ||
      t.startsWith("redirect=")
    ) {
      count++;
    }
  }
  return count;
}

export async function checkDomainDnsHygiene(rawDomainOrUrl: string): Promise<DnsHygieneResult> {
  const start = Date.now();
  const domain = normalizeDomain(rawDomainOrUrl);
  if (!domain) {
    return {
      domain: "",
      mxValid: false,
      mxRecords: [],
      spfPresent: false,
      spfRecord: null,
      spfLookupCount: 0,
      dmarcPolicy: "missing",
      dmarcRecord: null,
      catchAllRisk: false,
      latencyMs: Date.now() - start,
      error: "Invalid domain",
    };
  }

  let mxRecords: string[] = [];
  let mxValid = false;
  let spfRecord: string | null = null;
  let dmarcRecord: string | null = null;
  let dmarcPolicy: DnsHygieneResult["dmarcPolicy"] = "missing";

  await Promise.all([
    dns
      .resolveMx(domain)
      .then((records) => {
        mxRecords = records
          .sort((a, b) => a.priority - b.priority)
          .map((r) => `${r.exchange} (p${r.priority})`);
        mxValid = mxRecords.length > 0 && !records.every((r) => r.exchange === "." || r.exchange === "");
      })
      .catch(() => {
        mxValid = false;
      }),
    dns
      .resolveTxt(domain)
      .then((rows) => {
        const joined = rows.map((r) => r.join(""));
        const spf = joined.find((txt) => /^v=spf1\b/i.test(txt.trim()));
        if (spf) spfRecord = spf.trim();
      })
      .catch(() => {
        spfRecord = null;
      }),
    dns
      .resolveTxt(`_dmarc.${domain}`)
      .then((rows) => {
        const joined = rows.map((r) => r.join(""));
        const dmarc = joined.find((txt) => /^v=dmarc1\b/i.test(txt.trim()));
        if (dmarc) {
          dmarcRecord = dmarc.trim();
          const match = dmarc.match(/\bp=(reject|quarantine|none)\b/i);
          if (match) {
            dmarcPolicy = match[1].toLowerCase() as DnsHygieneResult["dmarcPolicy"];
          }
        }
      })
      .catch(() => {
        dmarcPolicy = "missing";
      }),
  ]);

  const spfLookupCount = spfRecord ? countSpfLookups(spfRecord) : 0;
  // Heuristic catch-all warning note: consumer ISPs block port 25 so raw SMTP RCPT cannot safely run.
  const catchAllRisk = mxValid && mxRecords.some((m) => /google|outlook|protection\.outlook|pphosted/i.test(m));

  return {
    domain,
    mxValid,
    mxRecords,
    spfPresent: Boolean(spfRecord),
    spfRecord,
    spfLookupCount,
    dmarcPolicy,
    dmarcRecord,
    catchAllRisk,
    latencyMs: Date.now() - start,
  };
}
