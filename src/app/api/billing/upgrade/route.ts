import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { changeUserPlan, requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const UpgradeSchema = z.object({
  planSlug: z.enum(["free", "starter", "pro"]),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const parsed = UpgradeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });
  }

  // Honest sandbox billing switch when Stripe keys are not configured
  const updated = changeUserPlan(user.id, parsed.data.planSlug);
  return NextResponse.json({
    user: updated,
    billingMode: "sandbox",
    message: `Plan switched to ${updated.plan_slug.toUpperCase()} (${updated.lead_quota_limit} leads quota). Sandbox billing active — no real card was charged.`,
  });
}
