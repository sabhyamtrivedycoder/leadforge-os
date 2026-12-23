import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { NextRequest, NextResponse } from "next/server";
import { consumeLeadQuota, getUserRemainingLeads, requireApiUser } from "@/lib/auth";
import { inferCategoryFromNiche } from "@/lib/categories";
import { ensureSeeded } from "@/lib/db/seed";
import { insertCandidateLead } from "@/lib/engine/orchestrator";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";
import type { AutomationMode, CategorySlug } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_CSV_BYTES = 1_000_000;
const SAMPLE_DOSSIER_PATH = "C:\\Users\\PC\\.gemini\\antigravity\\scratch\\shunya-leads\\leads_48_high_ticket.csv";

function pick(row: Record<string, string>, keys: string[]): string | null {
  const lowerMap = new Map(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), String(v ?? "").trim()]));
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase());
    if (val && val !== "-" && val.toLowerCase() !== "n/a") return val;
  }
  return null;
}

export async function POST(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const limited = enforceRouteRateLimit(req, "csv_import", 15, 60 * 60_000, user.id);
  if (limited) return limited;

  if (getUserRemainingLeads(user.id) <= 0) {
    return NextResponse.json(
      { error: "Lead quota exhausted. Upgrade on /pricing to import more leads.", code: "QUOTA_EXCEEDED" },
      { status: 402 }
    );
  }

  try {
    const body = (await req.json()) as {
      csvText?: string;
      useSampleDossier?: boolean;
      defaultCategory?: CategorySlug | "auto";
      mode?: AutomationMode;
      skipDuplicates?: boolean;
    };

    let csvText = body.csvText || "";
    if (body.useSampleDossier) {
      const localSampleAllowed =
        process.env.ENABLE_LOCAL_SAMPLE_IMPORT === "true" || process.env.NODE_ENV !== "production";
      if (!localSampleAllowed) {
        return NextResponse.json(
          { error: "Local sample file import is disabled in production." },
          { status: 403 }
        );
      }
      const resolved = path.resolve(SAMPLE_DOSSIER_PATH);
      if (!fs.existsSync(resolved)) {
        return NextResponse.json({ error: "Sample dossier CSV not found on disk." }, { status: 404 });
      }
      csvText = fs.readFileSync(resolved, "utf8");
    }

    if (Buffer.byteLength(csvText, "utf8") > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: "CSV payload exceeds 1 MB upload limit." },
        { status: 413 }
      );
    }

    if (!csvText.trim()) {
      return NextResponse.json({ error: "Empty CSV payload" }, { status: 400 });
    }

    const parsed = Papa.parse<Record<string, string>>(csvText, {
      header: true,
      skipEmptyLines: true,
    });

    const mode: AutomationMode = body.mode || "semi_auto";
    const skipDuplicates = body.skipDuplicates ?? true;
    const inserted: string[] = [];
    const duplicates: Array<{ company: string; reason: string | null }> = [];
    let quotaStopped = false;

    for (const row of parsed.data.slice(0, 120)) {
      if (getUserRemainingLeads(user.id) <= 0) {
        quotaStopped = true;
        break;
      }
      const company = pick(row, ["Business", "Company", "Company Name", "Name", "business_name"]);
      if (!company) continue;
      const niche = pick(row, ["Niche", "Category", "Industry", "Sub Niche"]);
      const cat: CategorySlug =
        body.defaultCategory && body.defaultCategory !== "auto"
          ? body.defaultCategory
          : inferCategoryFromNiche(niche);

      const website = pick(row, ["Website", "URL", "Domain", "website_url"]);
      const email = pick(row, ["Email", "Contact Email", "email_address"]);
      const phone = pick(row, ["Phone", "Phone / WhatsApp", "WhatsApp", "Tel"]);
      const ig = pick(row, ["Instagram", "IG"]);
      const market = pick(row, ["Market", "City", "Location"]);
      const ticket = pick(row, ["Ticket Size", "Ticket", "Budget", "ACV"]);
      const flaws = pick(row, ["Verified Flaws", "Flaws", "Issues"]);

      const res = insertCandidateLead(
        {
          company_name: company,
          website_url: website,
          contact_name: pick(row, ["Contact", "Contact Name", "Founder", "Owner"]),
          contact_role: pick(row, ["Role", "Title"]),
          email,
          phone,
          social_links: ig ? { instagram: ig } : {},
          category: cat,
          sub_niche: niche,
          location: market,
          country: market,
          ticket_estimate: ticket,
          source_type: body.useSampleDossier ? "Real Audit CSV" : "CSV Import",
          signals: flaws ? flaws.split(";").map((s) => s.trim()).filter(Boolean).slice(0, 3) : [],
        },
        {
          userId: user.id,
          mode,
          provenance: "csv_import",
          skipDuplicates,
        }
      );

      if (res.lead) {
        consumeLeadQuota(user.id, 1, `CSV import: ${company}`, res.lead.id);
        inserted.push(res.lead.id);
      } else {
        duplicates.push({ company, reason: res.duplicateReason });
      }
    }

    return NextResponse.json({
      parsedRows: parsed.data.length,
      insertedCount: inserted.length,
      duplicateCount: duplicates.length,
      quotaStopped,
      remainingLeads: getUserRemainingLeads(user.id),
      duplicates: duplicates.slice(0, 15),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
