import { beforeEach, describe, expect, it } from "vitest";
import { queryAll, resetDbForTests, setSetting } from "@/lib/db/client";
import { insertCandidateLead } from "@/lib/engine/orchestrator";
import { runWaterfallEnrichment } from "@/lib/enrichment/waterfall";

describe("Waterfall Enrichment Cascade & Short-Circuit Ledger", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    setSetting("hunter_api_key", "fake_hunter_key_for_dryrun");
    setSetting("apollo_api_key", "fake_apollo_key_for_dryrun");
  });

  it("estimates zero data credits on dry-run when email already exists", async () => {
    const { lead } = insertCandidateLead(
      {
        company_name: "Already Enriched Co",
        website_url: "https://enriched.example",
        contact_name: "Dana",
        contact_role: "CEO",
        email: "dana@enriched.example",
        phone: null,
        social_links: {},
        category: "b2b_saas",
        sub_niche: "SaaS",
        location: "NYC",
        country: "USA",
        ticket_estimate: "$10k",
        source_type: "Test",
        signals: [],
      },
      { mode: "semi_auto", provenance: "manual" }
    );

    const est = await runWaterfallEnrichment(lead!.id, { dryRun: true });
    expect(est.dryRun).toBe(true);
    expect(est.estimatedCredits).toBe(0);
    expect(est.creditsSaved).toBe(3);
  });

  it("short-circuits paid BYOK adapters and records credits saved when email resolves upstream", async () => {
    const { lead } = insertCandidateLead(
      {
        company_name: "ShortCircuit Inc",
        website_url: "https://shortcircuit.example",
        contact_name: "Leo",
        contact_role: "Founder",
        email: "leo@shortcircuit.example",
        phone: null,
        social_links: {},
        category: "b2b_saas",
        sub_niche: "SaaS",
        location: "SF",
        country: "USA",
        ticket_estimate: "$12k",
        source_type: "Test",
        signals: [],
      },
      { mode: "auto", provenance: "manual" }
    );

    const res = await runWaterfallEnrichment(lead!.id, {
      dryRun: false,
      includeLiveAudit: false,
      includeDnsCheck: false,
    });

    expect(res.creditsSpent).toBe(0);
    expect(res.creditsSaved).toBe(3);
    expect(res.traces.find((t) => t.provider === "hunter_byok")?.status).toBe("skipped_shortcircuit");
    expect(res.traces.find((t) => t.provider === "apollo_byok")?.status).toBe("skipped_shortcircuit");

    const ledger = queryAll<{ saved_by_shortcircuit: number }>(
      "SELECT saved_by_shortcircuit FROM credit_ledger WHERE lead_id = ?",
      [lead!.id]
    );
    expect(ledger.reduce((a, r) => a + Number(r.saved_by_shortcircuit), 0)).toBe(3);
  });
});
