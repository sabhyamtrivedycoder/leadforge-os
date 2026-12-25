import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookie, createSessionTokenAsync, createUserAccountAsync } from "@/lib/auth";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

const SignupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function POST(req: NextRequest) {
  const limited = enforceRouteRateLimit(req, "auth_signup", 5, 60 * 60_000);
  if (limited) return limited;

  try {
    const parsed = SignupSchema.safeParse(await req.json());
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Invalid signup details";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const user = await createUserAccountAsync(parsed.data);
    const { token, expiresAt } = await createSessionTokenAsync(user.id);
    const res = NextResponse.json({ user }, { status: 201 });
    attachSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    const msg = (err as Error).message;
    const status = /already exists/i.test(msg) ? 409 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
