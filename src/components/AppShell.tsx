"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CheckSquare,
  Compass,
  CreditCard,
  Kanban,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
  Sliders,
  Table2,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";

interface AuthUser {
  id: string;
  email: string;
  name: string;
  role?: "user" | "admin";
  plan_slug: "free" | "starter" | "pro";
  lead_quota_limit: number;
  leads_used: number;
  leads_remaining: number;
  onboarding_completed: boolean;
}

const PUBLIC_PATHS = new Set(["/", "/login", "/signup", "/pricing"]);

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Table2 },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/queue", label: "Approval Queue", icon: CheckSquare, badgeKey: "pendingQueue" as const },
  { href: "/orchestrator", label: "Automation", icon: Activity },
  { href: "/pipeline", label: "Pipeline", icon: Kanban },
  { href: "/compliance", label: "Compliance & Keys", icon: ShieldCheck },
  { href: "/onboarding", label: "Target Brief", icon: Sliders },
  { href: "/pricing", label: "Plan & Billing", icon: CreditCard },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [pendingQueue, setPendingQueue] = useState(0);

  const loadAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const d = await res.json();
      setUser(d.user || null);
      if (d.user) {
        const ovRes = await fetch("/api/overview", { cache: "no-store" });
        if (ovRes.ok) {
          const ov = await ovRes.json();
          setPendingQueue(ov.pendingQueue ?? 0);
        }
      }
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    loadAuth();
    const handler = () => loadAuth();
    window.addEventListener("leadforge:refresh-auth", handler);
    return () => window.removeEventListener("leadforge:refresh-auth", handler);
  }, [loadAuth, pathname]);

  // Redirect unauthenticated users away from protected routes
  useEffect(() => {
    if (user === undefined) return;
    const isPublic = PUBLIC_PATHS.has(pathname);
    if (!user && !isPublic) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (
      user &&
      !user.onboarding_completed &&
      pathname !== "/onboarding" &&
      pathname !== "/pricing" &&
      !pathname.startsWith("/login") &&
      !pathname.startsWith("/signup") &&
      pathname !== "/"
    ) {
      router.replace("/onboarding");
    }
  }, [user, pathname, router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/");
    router.refresh();
  }

  // Serene public layout for Landing, Login, Signup, and logged-out Pricing
  const showPublicLayout =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    (pathname === "/pricing" && !user);

  if (showPublicLayout) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8F8F7] text-[#18181B]">
        <header className="border-b border-[#E6E5E1] bg-white/90 backdrop-blur-sm sticky top-0 z-40">
          <div className="max-w-[1160px] mx-auto px-6 h-14 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <BrandMark size={24} />
              <span className="text-[14px] font-semibold tracking-tight">LeadForge</span>
            </Link>
            <nav className="flex items-center gap-5 text-[13px] font-medium text-[#52525B]">
              <Link href="/pricing" className="hover:text-[#18181B] transition-colors">
                Pricing
              </Link>
              {user ? (
                <Link
                  href={user.onboarding_completed ? "/dashboard" : "/onboarding"}
                  className="px-3.5 py-1.5 rounded-md bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
                >
                  Open workspace
                </Link>
              ) : (
                <>
                  <Link href="/login" className="hover:text-[#18181B] transition-colors">
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    className="px-3.5 py-1.5 rounded-md bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
                  >
                    Start free
                  </Link>
                </>
              )}
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#E6E5E1] bg-white py-6">
          <div className="max-w-[1160px] mx-auto px-6 flex items-center justify-between text-[12px] text-[#71717A] flex-wrap gap-2">
            <span>LeadForge — Real public sources, clear quotas, zero fake data.</span>
            <span>10 free leads after login. Sandbox billing mode.</span>
          </div>
        </footer>
      </div>
    );
  }

  // Dedicated focus screen for 6-question onboarding clarity flow
  if (pathname === "/onboarding" && user && !user.onboarding_completed) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8F8F7] text-[#18181B]">
        <header className="border-b border-[#E6E5E1] bg-white">
          <div className="max-w-[820px] mx-auto px-6 h-14 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BrandMark size={24} />
              <span className="text-[14px] font-semibold tracking-tight">LeadForge Setup</span>
            </div>
            <button
              onClick={handleLogout}
              className="text-[12px] text-[#52525B] hover:text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        </header>
        <main className="flex-1 px-6 py-10">{children}</main>
      </div>
    );
  }

  // Loading gate while verifying session cookie
  if (user === undefined || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F8F7] text-[13px] text-[#71717A]">
        Checking session...
      </div>
    );
  }

  const usedPct = Math.min(100, Math.round((user.leads_used / Math.max(1, user.lead_quota_limit)) * 100));

  return (
    <div className="min-h-screen flex bg-[#F8F8F7] text-[#18181B]">
      <aside className="w-[232px] shrink-0 border-r border-[#E6E5E1] bg-white flex flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="px-4 h-14 border-b border-[#E6E5E1] flex items-center gap-2.5">
            <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
              <BrandMark size={24} />
              <div className="min-w-0">
                <div className="text-[14px] font-semibold tracking-tight leading-none">LeadForge</div>
                <div className="text-[11px] text-[#71717A] leading-tight mt-0.5 capitalize">{user.plan_slug} plan</div>
              </div>
            </Link>
          </div>

          <nav className="p-2.5 space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
              const badgeVal = item.badgeKey === "pendingQueue" ? pendingQueue : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-[#F2F2F0] text-[#18181B]"
                      : "text-[#52525B] hover:bg-[#F8F8F7] hover:text-[#18181B]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0 text-current opacity-80" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </span>
                  {badgeVal > 0 && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#E4E4E7] text-[#18181B] font-mono tabular-nums">
                      {badgeVal}
                    </span>
                  )}
                </Link>
              );
            })}
            {user.role === "admin" && (
              <Link
                href="/admin"
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-[#F2F2F0] text-[#18181B]"
                    : "text-[#52525B] hover:bg-[#F8F8F7] hover:text-[#18181B]"
                }`}
              >
                <Lock className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.75} />
                <span>Admin Security</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="p-3 border-t border-[#E6E5E1] space-y-3 bg-[#FAFAF9]">
          <div className="p-2.5 rounded-lg bg-white border border-[#E6E5E1] space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#18181B]">Lead Credits</span>
              <span className="font-mono text-[#52525B] tabular-nums">
                {user.leads_remaining} left
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#ECECE9] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#18181B] transition-all"
                style={{ width: `${usedPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#71717A]">
              <span className="font-mono tabular-nums">{user.leads_used}/{user.lead_quota_limit} used</span>
              <Link href="/pricing" className="text-[#1D4ED8] hover:underline font-medium">
                {user.plan_slug === "free" ? "Upgrade" : "Manage"}
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-[12px] font-medium truncate">{user.name}</div>
              <div className="text-[11px] text-[#71717A] truncate">{user.email}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Log out"
              className="p-1.5 rounded-md text-[#71717A] hover:text-[#18181B] hover:bg-[#ECECE9] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="p-6 lg:p-8 max-w-[1380px] w-full mx-auto">{children}</div>
      </main>
    </div>
  );
}
