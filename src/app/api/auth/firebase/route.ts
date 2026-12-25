import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachSessionCookie,
  createSessionTokenAsync,
  createUserAccountAsync,
  findUserByEmailAsync,
  normalizeAuthEmail,
} from "@/lib/auth";
import { enforceRouteRateLimit } from "@/lib/security/http-guard";
import type { SafeUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const FirebaseExchangeSchema = z.object({
  idToken: z.string().min(20).max(4096),
});

interface LookupUser {
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
}

/**
 * Verifies a Firebase ID Token with Google Identity Toolkit and issues a local
 * HttpOnly session cookie (strictly keeping all lead quotas server-side).
 */
export async function POST(req: NextRequest) {
  const limited = enforceRouteRateLimit(req, "auth_firebase", 15, 15 * 60_000);
  if (limited) return limited;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Firebase is not configured on this server." },
      { status: 503 }
    );
  }

  const parsed = FirebaseExchangeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid Firebase ID token." }, { status: 400 });
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: parsed.data.idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!resp.ok) {
      return NextResponse.json({ error: "Firebase token verification failed." }, { status: 401 });
    }

    const data = (await resp.json()) as { users?: LookupUser[] };
    const fbUser = data.users?.[0];
    if (!fbUser?.email) {
      return NextResponse.json({ error: "Firebase account has no email." }, { status: 401 });
    }

    // Reject unverified email spoofing (protects against email-claim takeover)
    if (!fbUser.emailVerified) {
      return NextResponse.json(
        { error: "Please verify your email address in Firebase before signing in." },
        { status: 403 }
      );
    }

    const email = normalizeAuthEmail(fbUser.email);
    let user: SafeUser | null = await findUserByEmailAsync(email);
    if (!user) {
      const randomPassword = crypto.randomBytes(24).toString("hex");
      user = await createUserAccountAsync({
        name: fbUser.displayName || email.split("@")[0],
        email,
        password: randomPassword,
      });
    }

    const { token, expiresAt } = await createSessionTokenAsync(user.id);
    const res = NextResponse.json({ user });
    attachSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: `Firebase verification error: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
