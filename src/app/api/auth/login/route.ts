import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookie, authenticateUserAsync, createSessionTokenAsync } from "@/lib/auth";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";

export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export async function POST(req: NextRequest) {
  const ipLimited = enforceRouteRateLimit(req, "auth_login_ip", 10, 15 * 60_000);
  if (ipLimited) return ipLimited;

  const parsed = LoginSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }

  // Secondary per-account throttle defends against spoofed/distributed IP brute-force
  const emailKey = parsed.data.email.normalize("NFKC").trim().toLowerCase();
  const acctLimited = enforceRouteRateLimit(req, "auth_login_acct", 8, 15 * 60_000, emailKey);
  if (acctLimited) return acctLimited;

  const user = await authenticateUserAsync(parsed.data.email, parsed.data.password);
  if (!user) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const { token, expiresAt } = await createSessionTokenAsync(user.id);
  const res = NextResponse.json({ user });
  attachSessionCookie(res, token, expiresAt);
  return res;
}
