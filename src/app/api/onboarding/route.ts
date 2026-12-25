import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db/client";
import { hasNeonDb, neonExecute, neonQueryOne } from "@/lib/db/neon";
import { createId } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";

const OnboardingSchema = z.object({
  offering: z.string().trim().min(2, "Describe what you offer").max(300),
  offering_type: z.string().trim().min(1).max(80),
  target_category: z.string().trim().min(1).max(60),
  ideal_customer: z.string().trim().min(2, "Describe who you want to find").max(300),
  target_location: z.string().trim().min(1, "Enter a target city, country, or Global").max(120),
  ticket_size: z.string().trim().max(80).default(""),
  preferred_sources: z.array(z.string()).min(1, "Select at least one lead source").max(6),
  priority_signals: z.array(z.string()).min(1, "Select at least one buying signal").max(8),
  operating_mode: z.enum(["manual", "semi_auto", "auto"]),
});

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const profile = hasNeonDb()
    ? await neonQueryOne("SELECT * FROM user_profiles WHERE user_id = ?", [user.id])
    : queryOne("SELECT * FROM user_profiles WHERE user_id = ?", [user.id]);
  return NextResponse.json({ profile: profile || null, completed: user.onboarding_completed });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const parsed = OnboardingSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Please answer all required questions." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const now = new Date().toISOString();

  const upsertProfileSql = `INSERT INTO user_profiles (
       user_id, offering, offering_type, target_category, ideal_customer, target_location,
       ticket_size, preferred_sources_json, priority_signals_json, operating_mode, completed_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       offering = excluded.offering,
       offering_type = excluded.offering_type,
       target_category = excluded.target_category,
       ideal_customer = excluded.ideal_customer,
       target_location = excluded.target_location,
       ticket_size = excluded.ticket_size,
       preferred_sources_json = excluded.preferred_sources_json,
       priority_signals_json = excluded.priority_signals_json,
       operating_mode = excluded.operating_mode,
       completed_at = excluded.completed_at,
       updated_at = excluded.updated_at`;
  const profileParams = [
    user.id,
    d.offering,
    d.offering_type,
    d.target_category,
    d.ideal_customer,
    d.target_location,
    d.ticket_size,
    JSON.stringify(d.preferred_sources),
    JSON.stringify(d.priority_signals),
    d.operating_mode,
    now,
    now,
  ];

  if (hasNeonDb()) {
    await neonExecute(upsertProfileSql, profileParams);
    await neonExecute("UPDATE users SET onboarding_completed = 1, updated_at = ? WHERE id = ?", [
      now,
      user.id,
    ]);
  } else {
    execute(upsertProfileSql, profileParams);
    execute("UPDATE users SET onboarding_completed = 1, updated_at = ? WHERE id = ?", [
      now,
      user.id,
    ]);
  }

  // Create the user's first real campaign from their clarity brief if running local SQLite
  let campaignId: string | null = null;
  if (!hasNeonDb()) {
    const existingCamp = queryOne("SELECT id FROM campaigns WHERE user_id = ? LIMIT 1", [user.id]);
    if (!existingCamp) {
      campaignId = createId("cmp");
      execute(
        `INSERT INTO campaigns (
           id, user_id, name, category, mode, product_brief, target_brief, icp_refinements_json,
           confidence_threshold, credit_budget_cap, daily_send_cap, send_window_start,
           send_window_end, timezone, schedule_minutes, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 0.72, 100, 25, 9, 18, 'Asia/Kolkata', 60, 'active', ?, ?)`,
        [
          campaignId,
          user.id,
          `${d.offering_type} — ${d.target_location}`,
          d.target_category,
          d.operating_mode,
          d.offering,
          `${d.ideal_customer} (${d.target_location}) | Signals: ${d.priority_signals.join(", ")}`,
          now,
          now,
        ]
      );
    }
  }

  return NextResponse.json({ saved: true, completed: true, campaignId });
}
