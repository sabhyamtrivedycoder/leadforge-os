import { NextResponse } from "next/server";
import { ensurePlansCatalog } from "@/lib/db/seed";
import { PLANS } from "@/lib/pricing";
import { getCurrentUser } from "@/lib/auth";
import { queryAll } from "@/lib/db/client";
import { hasNeonDb, neonQueryAll } from "@/lib/db/neon";
import { getRazorpayPublicKeyId, isRazorpayConfigured } from "@/lib/razorpay";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasNeonDb()) ensurePlansCatalog();
  const user = await getCurrentUser();
  const usage = user
    ? hasNeonDb()
      ? await neonQueryAll(
          "SELECT * FROM usage_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 15",
          [user.id]
        )
      : queryAll(
          "SELECT * FROM usage_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 15",
          [user.id]
        )
    : [];
  const billingMode = isRazorpayConfigured()
    ? getRazorpayPublicKeyId().startsWith("rzp_live_")
      ? "razorpay_live"
      : "razorpay_test"
    : process.env.STRIPE_SECRET_KEY
      ? "stripe_live"
      : "sandbox";
  return NextResponse.json({
    plans: PLANS,
    billingMode,
    user,
    usage,
  });
}
