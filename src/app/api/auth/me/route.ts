import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { queryAll, queryOne } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null, profile: null, usage: [] });
  }

  const profile = queryOne("SELECT * FROM user_profiles WHERE user_id = ?", [user.id]);
  const usage = queryAll(
    "SELECT * FROM usage_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 12",
    [user.id]
  );
  return NextResponse.json({ user, profile: profile || null, usage });
}
