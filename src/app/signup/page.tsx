"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Unable to create account.");
        return;
      }
      window.location.href = "/onboarding";
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-[420px] mx-auto px-6 py-16 lg:py-24">
      <div className="bg-white border border-[#E6E5E1] rounded-xl p-7 space-y-6">
        <div className="space-y-2">
          <BrandMark size={28} />
          <h1 className="text-[20px] font-semibold tracking-tight">Create your account</h1>
          <p className="text-[13px] text-[#71717A]">
            Includes <strong>10 free leads</strong> immediately, followed by a 6-question brief so we find the right targets.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[#3F3F46]">Full name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sabhyam Trivedy"
              className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px] focus:outline-none focus:border-[#18181B]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[#3F3F46]">Work email</label>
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
            <label className="block text-[12px] font-medium text-[#3F3F46]">Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="w-full px-3 py-2 rounded-md border border-[#E6E5E1] bg-[#FAFAF9] text-[13px] focus:outline-none focus:border-[#18181B]"
            />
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
            {loading ? "Creating account..." : "Create account & get 10 free leads"}
          </button>
        </form>

        <div className="text-[12px] text-[#71717A] text-center border-t border-[#ECECE9] pt-4">
          Already have an account?{" "}
          <Link href="/login" className="text-[#1D4ED8] font-medium hover:underline">
            Log in
          </Link>
        </div>
      </div>
    </div>
  );
}
