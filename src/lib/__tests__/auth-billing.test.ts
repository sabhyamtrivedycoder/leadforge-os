import { beforeEach, describe, expect, it } from "vitest";
import {
  authenticateUser,
  changeUserPlan,
  consumeLeadQuota,
  createSessionToken,
  createUserAccount,
  deleteSessionByToken,
  getUserBySessionToken,
  getUserRemainingLeads,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import { queryAll, resetDbForTests } from "@/lib/db/client";
import { ensureSeeded } from "@/lib/db/seed";
import { PLANS } from "@/lib/pricing";

describe("Real Auth, 10 Free Leads Quota & Pricing System", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    ensureSeeded();
  });

  it("hashes and verifies passwords safely with random per-user salt", () => {
    const h1 = hashPassword("StrongPass123!");
    const h2 = hashPassword("StrongPass123!");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("StrongPass123!", h1)).toBe(true);
    expect(verifyPassword("WrongPass!", h1)).toBe(false);
  });

  it("starts new accounts with 0 fake leads and exactly 10 free lead credits", () => {
    const user = createUserAccount({
      name: "Test Founder",
      email: "founder@example.com",
      password: "Password123!",
    });
    expect(user.plan_slug).toBe("free");
    expect(user.lead_quota_limit).toBe(10);
    expect(user.leads_used).toBe(0);
    expect(user.leads_remaining).toBe(10);
    expect(user.onboarding_completed).toBe(false);

    // Zero fake leads seeded
    expect(queryAll("SELECT * FROM leads")).toHaveLength(0);
  });

  it("authenticates users and manages hashed DB sessions cleanly", () => {
    const user = createUserAccount({
      name: "Session User",
      email: "session@example.com",
      password: "Password123!",
    });
    expect(authenticateUser("session@example.com", "bad")).toBeNull();
    expect(authenticateUser("session@example.com", "Password123!")?.id).toBe(user.id);

    const { token } = createSessionToken(user.id);
    expect(getUserBySessionToken(token)?.email).toBe("session@example.com");

    deleteSessionByToken(token);
    expect(getUserBySessionToken(token)).toBeNull();
  });

  it("strictly enforces the 10 free lead quota and unlocks capacity on plan upgrade", () => {
    const user = createUserAccount({
      name: "Quota User",
      email: "quota@example.com",
      password: "Password123!",
    });

    const firstBatch = consumeLeadQuota(user.id, 6, "First 6 live leads");
    expect(firstBatch.allowed).toBe(true);
    expect(firstBatch.remaining).toBe(4);

    const tooMany = consumeLeadQuota(user.id, 5, "Exceeds 10 free limit");
    expect(tooMany.allowed).toBe(false);
    expect(getUserRemainingLeads(user.id)).toBe(4);

    const upgraded = changeUserPlan(user.id, "starter");
    expect(upgraded.plan_slug).toBe("starter");
    expect(upgraded.lead_quota_limit).toBe(250);
    expect(upgraded.leads_remaining).toBe(250);
    expect(PLANS).toHaveLength(3);
  });
});
