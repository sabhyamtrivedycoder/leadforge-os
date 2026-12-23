import { NextResponse } from "next/server";
import { ensurePlansCatalog } from "@/lib/db/seed";
import { PLANS } from "@/lib/pricing";
import { getCurrentUser } from "@/lib/auth";
import { queryAll } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  ensurePlansCatalog();
  const user = await getCurrentUser();
  const usage = user
    ? queryAll("SELECT * FROM usage_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 15", [user.id])
    : [];
  return NextResponse.json({
    plans: PLANS,
    billingMode: process.env.STRIPE_SECRET_KEY ? "stripe_live" : "sandbox",
    user,
    usage,
  });
}
