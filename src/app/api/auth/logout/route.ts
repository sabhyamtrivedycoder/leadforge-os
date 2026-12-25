import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { clearSessionCookie, deleteSessionByTokenAsync, SESSION_COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const store = await cookies();
  await deleteSessionByTokenAsync(store.get(SESSION_COOKIE_NAME)?.value);
  const res = NextResponse.json({ loggedOut: true });
  clearSessionCookie(res);
  return res;
}
