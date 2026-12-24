"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signInWithPopup } from "firebase/auth";
import { Eye, EyeOff } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { getFirebaseClient, isFirebaseConfigured } from "@/lib/firebase";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const firebaseReady = isFirebaseConfigured();

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      const fb = getFirebaseClient();
      if (!fb) {
        setError("Firebase is not configured yet.");
        return;
      }
      const cred = await signInWithPopup(fb.auth, fb.googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/auth/firebase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Google sign-in failed.");
        return;
      }
      window.location.href = !d.user?.onboarding_completed ? "/onboarding" : "/dashboard";
    } catch (err) {
      setError((err as Error).message || "Google sign-in canceled.");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to log in.");
        return;
      }
      const next = params.get("next");
      if (!d.user?.onboarding_completed) {
        window.location.href = "/onboarding";
      } else {
        window.location.href = next && next.startsWith("/") ? next : "/dashboard";
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-[400px] mx-auto px-6 py-16 lg:py-24">
      <div className="bg-white border border-[#E6E5E1] rounded-xl p-7 space-y-6">
        <div className="space-y-2">
          <BrandMark size={28} />
          <h1 className="text-[20px] font-semibold tracking-tight">Log in to LeadForge</h1>
          <p className="text-[13px] text-[#71717A]">
            Access your leads, clarity brief, and outreach workspace.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[#3F3F46]">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px] focus:outline-none focus:border-[#18181B]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[#3F3F46]">Password</label>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3 py-2 pr-9 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px] focus:outline-none focus:border-[#18181B]"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[12px]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-md bg-[#18181B] text-white text-[13px] font-medium hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
          >
            {loading ? "Signing in..." : "Log in"}
          </button>
        </form>

        {firebaseReady && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[11px] text-[#71717A]">
              <span className="flex-1 h-px bg-[#E6E5E1]" />
              <span>or</span>
              <span className="flex-1 h-px bg-[#E6E5E1]" />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="w-full py-2.5 rounded-md bg-white border border-[#E6E5E1] text-[#18181B] text-[13px] font-medium hover:bg-[#F2F2F0] cursor-pointer inline-flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>
        )}

        <div className="text-[12px] text-[#71717A] text-center border-t border-[#ECECE9] pt-4">
          New here?{" "}
          <Link href="/signup" className="text-[#1D4ED8] font-medium hover:underline">
            Create an account (10 free leads)
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-[13px] text-[#71717A]">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
