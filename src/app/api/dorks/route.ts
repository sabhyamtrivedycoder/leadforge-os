import { NextRequest, NextResponse } from "next/server";
import { buildDorkQueries } from "@/lib/connectors";
import type { CategorySlug } from "@/lib/types";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { category?: CategorySlug; city?: string; niche?: string };
  const queries = buildDorkQueries({
    category: body.category || "local_smb",
    city: body.city,
    niche: body.niche,
  });
  return NextResponse.json({ queries });
}
