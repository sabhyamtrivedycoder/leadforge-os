import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { queryAll } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { neutralizeCsvCell } from "@/lib/security/sanitize";
import type { LeadRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  ensureSeeded();
  const { user, error } = await requireApiUser();
  if (error) return error;

  const format = req.nextUrl.searchParams.get("format") || "csv";
  const mode = req.nextUrl.searchParams.get("mode") || "";
  const category = req.nextUrl.searchParams.get("category") || "";

  const where: string[] = ["user_id = ?", "suppressed = 0", "duplicate_of IS NULL"];
  const params: string[] = [user.id];
  if (mode) {
    where.push("mode = ?");
    params.push(mode);
  }
  if (category) {
    where.push("category = ?");
    params.push(category);
  }

  const leads = queryAll<LeadRecord>(
    `SELECT * FROM leads WHERE ${where.join(" AND ")} ORDER BY composite_score DESC`,
    params
  );

  if (format === "jsonl") {
    const jsonl = leads.map((l) => JSON.stringify(l)).join("\n");
    return new NextResponse(jsonl, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": 'attachment; filename="leadforge-leads.jsonl"',
      },
    });
  }

  const headers = [
    "id",
    "company_name",
    "canonical_domain",
    "website_url",
    "contact_name",
    "contact_role",
    "email",
    "email_status",
    "phone",
    "category",
    "sub_niche",
    "location",
    "mode",
    "stage",
    "priority",
    "fit_score",
    "gap_score",
    "intent_score",
    "composite_score",
    "confidence",
    "verdict_reason",
    "provenance",
    "compliance_region",
  ];

  const rows = [
    headers.join(","),
    ...leads.map((l) =>
      headers.map((h) => neutralizeCsvCell(l[h as keyof LeadRecord])).join(",")
    ),
  ];

  return new NextResponse(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leadforge-leads.csv"',
    },
  });
}
