import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { NextRequest, NextResponse } from "next/server";
import { inferCategoryFromNiche } from "@/lib/categories";
import { ensureSeeded } from "@/lib/db/seed";
import { insertCandidateLead } from "@/lib/engine/orchestrator";
import type { AutomationMode, CategorySlug } from "@/lib/types";

export const dynamic = "force-dynamic";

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
      const resolved = path.resolve(SAMPLE_DOSSIER_PATH);
      if (!fs.existsSync(resolved)) {
        return NextResponse.json({ error: "Sample dossier CSV not found on disk." }, { status: 404 });
      }
      csvText = fs.readFileSync(resolved, "utf8");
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

    for (const row of parsed.data.slice(0, 120)) {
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
          source_type: body.useSampleDossier ? "Sample Dossier CSV" : "CSV Import",
          signals: flaws ? flaws.split(";").map((s) => s.trim()).filter(Boolean).slice(0, 3) : [],
        },
        {
          mode,
          provenance: "csv_import",
          skipDuplicates,
        }
      );

      if (res.lead) inserted.push(res.lead.id);
      else duplicates.push({ company, reason: res.duplicateReason });
    }

    return NextResponse.json({
      parsedRows: parsed.data.length,
      insertedCount: inserted.length,
      duplicateCount: duplicates.length,
      duplicates: duplicates.slice(0, 15),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
