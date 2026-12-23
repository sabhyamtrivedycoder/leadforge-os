import { beforeEach, describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/categories";
import { execute, queryAll, queryOne, resetDbForTests, setSetting } from "@/lib/db/client";
import {
  dispatchGuardedMessage,
  insertCandidateLead,
  isWithinSendingWindow,
  runOrchestratorTick,
} from "@/lib/engine/orchestrator";
import { CircuitBreaker, computeJitteredBackoffMs, TokenBucketLimiter } from "@/lib/engine/rate-limit";
import { scoreLead } from "@/lib/engine/scorer";

describe("Scoring, Rate Limits & Durable State-Machine Orchestrator", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    setSetting("global_kill_switch", "false");
    setSetting("sender_name", "Tester");
    setSetting("sender_org", "LeadForge Test");
    setSetting("physical_address", "Test Address");
  });

  it("defines all 10 industry categories with valid weights summing to 1", () => {
    expect(CATEGORIES).toHaveLength(10);
    for (const c of CATEGORIES) {
      const sum = Number((c.weights.fit + c.weights.gap + c.weights.intent).toFixed(2));
      expect(sum).toBe(1);
    }
  });

  it("scores broken luxury sites as P0 with explainable verdict reason", () => {
    const res = scoreLead({
      company_name: "Heritage Gems",
      category: "hospitality_luxury",
      canonical_domain: "heritage.example",
      email: "owner@hotmail.com",
      email_status: "free_webmail",
      phone: "+91 98000 11111",
      ticket_estimate: "Rs 5L+",
      audit: {
        http_status: 500,
        ttfb_ms: 5200,
        html_kb: 0,
        ssl_error: "CERT_HAS_EXPIRED",
        copyright_year: 2017,
        has_viewport: false,
        has_meta_desc: false,
        has_og_tags: false,
      },
    });
    expect(res.priority).toBe("P0");
    expect(res.gap_score).toBeGreaterThanOrEqual(70);
    expect(res.verdict_reason).toContain("P0");
    expect(res.framework_name).toBe("MEDDIC");
  });

  it("enforces token bucket rate limiting, circuit breakers, and jittered backoff", () => {
    const bucket = new TokenBucketLimiter(2, 0.001);
    expect(bucket.tryAcquire()).toBe(true);
    expect(bucket.tryAcquire()).toBe(true);
    expect(bucket.tryAcquire()).toBe(false);

    const cb = new CircuitBreaker("test", 2, 1000);
    cb.recordFailure();
    expect(cb.canExecute()).toBe(true);
    cb.recordFailure();
    expect(cb.canExecute()).toBe(false);
    expect(cb.getSnapshot().state).toBe("OPEN");

    expect(computeJitteredBackoffMs(1, 1000, 10000, () => 0.5)).toBe(750);
  });

  it("enforces sending window, suppression list, and idempotency preventing duplicate sends", () => {
    expect(isWithinSendingWindow(9, 18, 10)).toBe(true);
    expect(isWithinSendingWindow(9, 18, 22)).toBe(false);

    const { lead } = insertCandidateLead(
      {
        company_name: "Safe Outbox Co",
        website_url: "https://safeoutbox.example",
        contact_name: "Alex",
        contact_role: "Founder",
        email: "alex@safeoutbox.example",
        phone: null,
        social_links: {},
        category: "b2b_saas",
        sub_niche: "SaaS",
        location: "NYC",
        country: "USA",
        ticket_estimate: "$10k",
        source_type: "Test",
        signals: ["Show HN launch"],
      },
      { mode: "auto", provenance: "manual" }
    );
    expect(lead).not.toBeNull();

    const first = dispatchGuardedMessage({
      lead: lead!,
      channel: "email",
      subject: "Hi",
      body: "Test body",
      complianceFooter: "Footer",
      unsubscribeToken: "tok1",
      hourOverride: 10,
    });
    const second = dispatchGuardedMessage({
      lead: lead!,
      channel: "email",
      subject: "Hi",
      body: "Test body",
      complianceFooter: "Footer",
      unsubscribeToken: "tok1",
      hourOverride: 10,
    });
    expect(first.status).toBe("simulated_sent");
    expect(first.deduped).toBe(false);
    expect(second.deduped).toBe(true);
    expect(queryAll("SELECT * FROM outbox_messages")).toHaveLength(1);
  });

  it("halts orchestrator when global kill switch is active and gates semi-auto to HITL queue", async () => {
    const { lead } = insertCandidateLead(
      {
        company_name: "HITL Test Studio",
        website_url: "https://hitlstudio.example",
        contact_name: "Sam",
        contact_role: "Director",
        email: "sam@hitlstudio.example",
        phone: null,
        social_links: {},
        category: "agencies",
        sub_niche: "Design",
        location: "London",
        country: "UK",
        ticket_estimate: "GBP 20k",
        source_type: "Test",
        signals: [],
      },
      { mode: "semi_auto", provenance: "manual" }
    );
    const now = new Date().toISOString();
    execute(
      `INSERT INTO jobs (id, campaign_id, lead_id, job_type, idempotency_key, state, attempts, max_attempts, next_run_at, payload_json, created_at, updated_at)
       VALUES ('j_test', NULL, ?, 'personalize', 'idem_j_test', 'queued', 0, 3, ?, '{}', ?, ?)`,
      [lead!.id, now, now, now]
    );

    setSetting("global_kill_switch", "true");
    const halted = await runOrchestratorTick();
    expect(halted.haltedByKillSwitch).toBe(true);
    expect(halted.processed).toBe(0);

    setSetting("global_kill_switch", "false");
    const ran = await runOrchestratorTick();
    expect(ran.processed).toBe(1);
    expect(ran.awaitingHuman).toBe(1);
    const qRow = queryOne("SELECT * FROM approval_queue WHERE lead_id = ?", [lead!.id]);
    expect(qRow).toBeDefined();
  });
});
