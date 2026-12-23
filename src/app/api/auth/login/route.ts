import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookie, authenticateUser, createSessionToken } from "@/lib/auth";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export async function POST(req: NextRequest) {
  const limited = enforceRouteRateLimit(req, "auth_login", 10, 15 * 60_000);
  if (limited) return limited;

  const parsed = LoginSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }

  const user = authenticateUser(parsed.data.email, parsed.data.password);
  if (!user) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const { token, expiresAt } = createSessionToken(user.id);
  const res = NextResponse.json({ user });
  attachSessionCookie(res, token, expiresAt);
  return res;
}
