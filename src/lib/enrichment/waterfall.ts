import { execute, getSetting, queryOne } from "@/lib/db/client";
import { classifyEmailSyntax, normalizeDomain, normalizeEmail, normalizePhone } from "@/lib/engine/normalize";
import { scoreLead } from "@/lib/engine/scorer";
import { auditWebsiteLive } from "@/lib/enrichment/auditor";
import { checkDomainDnsHygiene } from "@/lib/enrichment/dns-check";
import { createId } from "@/lib/security/crypto";
import type { EmailStatus, LeadRecord, WaterfallTraceRecord } from "@/lib/types";

export interface WaterfallOptions {
  dryRun?: boolean;
  includeLiveAudit?: boolean;
  includeDnsCheck?: boolean;
}

export interface WaterfallSummary {
  runId: string;
  dryRun: boolean;
  estimatedCredits: number;
  creditsSpent: number;
  creditsSaved: number;
  actionsSpent: number;
  traces: WaterfallTraceRecord[];
  updatedLead?: LeadRecord;
}

function recordLedger(params: {
  meterType: "action" | "data_credit";
  amount: number;
  saved: number;
  provider: string;
  leadId: string;
  note: string;
}) {
  execute(
    `INSERT INTO credit_ledger (id, meter_type, amount, saved_by_shortcircuit, provider, lead_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      createId("crd"),
      params.meterType,
      params.amount,
      params.saved,
      params.provider,
      params.leadId,
      params.note,
      new Date().toISOString(),
    ]
  );
}

function insertTrace(trace: Omit<WaterfallTraceRecord, "id" | "created_at">): WaterfallTraceRecord {
  const id = createId("trc");
  const created_at = new Date().toISOString();
  execute(
    `INSERT INTO waterfall_traces
     (id, lead_id, run_id, step_order, provider, status, latency_ms, credits_spent, credits_saved, field_found, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      trace.lead_id,
      trace.run_id,
      trace.step_order,
      trace.provider,
      trace.status,
      trace.latency_ms,
      trace.credits_spent,
      trace.credits_saved,
      trace.field_found,
      trace.summary,
      created_at,
    ]
  );
  return { id, created_at, ...trace };
}

export async function runWaterfallEnrichment(
  leadId: string,
  options: WaterfallOptions = {}
): Promise<WaterfallSummary> {
  const lead = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [leadId]);
  if (!lead) {
    throw new Error(`Lead not found: ${leadId}`);
  }

  const runId = createId("run");
  const dryRun = Boolean(options.dryRun);
  const includeLiveAudit = options.includeLiveAudit ?? true;
  const includeDnsCheck = options.includeDnsCheck ?? true;

  const hunterKey = getSetting("hunter_api_key");
  const apolloKey = getSetting("apollo_api_key");

  if (dryRun) {
    const needEmail = !lead.email;
    const estCredits = (needEmail && hunterKey ? 1 : 0) + (needEmail && apolloKey ? 2 : 0);
    return {
      runId,
      dryRun: true,
      estimatedCredits: estCredits,
      creditsSpent: 0,
      creditsSaved: needEmail ? 0 : 3,
      actionsSpent: (includeLiveAudit && lead.website_url ? 1 : 0) + (includeDnsCheck && lead.canonical_domain ? 1 : 0),
      traces: [],
    };
  }

  const traces: WaterfallTraceRecord[] = [];
  let creditsSpent = 0;
  let creditsSaved = 0;
  let actionsSpent = 0;

  let resolvedEmail = normalizeEmail(lead.email);
  let resolvedPhone = normalizePhone(lead.phone);
  const resolvedDomain = normalizeDomain(lead.canonical_domain || lead.website_url);
  let emailStatus: EmailStatus = lead.email_status;
  let existingSocials: Record<string, string> = {};
  try {
    existingSocials = JSON.parse(lead.social_links_json || "{}");
  } catch {
    existingSocials = {};
  }

  // Step 1: Existing record check (short-circuit base)
  const t1Start = Date.now();
  if (resolvedEmail) {
    const syntax = classifyEmailSyntax(resolvedEmail);
    emailStatus = syntax.status === "unknown" ? "unknown" : syntax.status;
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 1,
        provider: "local_record",
        status: "hit",
        latency_ms: Date.now() - t1Start,
        credits_spent: 0,
        credits_saved: 0,
        field_found: "email",
        summary: `Existing email found (${resolvedEmail}); syntax=${emailStatus}.`,
      })
    );
  } else {
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 1,
        provider: "local_record",
        status: "miss",
        latency_ms: Date.now() - t1Start,
        credits_spent: 0,
        credits_saved: 0,
        field_found: null,
        summary: "No email present in source record; continuing waterfall.",
      })
    );
  }

  // Step 2: Live SSRF-safe website audit & contact extraction
  let latestAudit: Awaited<ReturnType<typeof auditWebsiteLive>> | null = null;
  if (includeLiveAudit && lead.website_url) {
    actionsSpent += 1;
    latestAudit = await auditWebsiteLive(lead.website_url);
    recordLedger({
      meterType: "action",
      amount: 1,
      saved: 0,
      provider: "live_site_auditor",
      leadId,
      note: `HTTP/stack/contact audit for ${lead.canonical_domain || lead.website_url}`,
    });

    if (!resolvedEmail && latestAudit.extracted_emails.length > 0) {
      resolvedEmail = latestAudit.extracted_emails[0];
    }
    if (!resolvedPhone && latestAudit.extracted_phones.length > 0) {
      resolvedPhone = latestAudit.extracted_phones[0];
    }
    existingSocials = { ...latestAudit.extracted_socials, ...existingSocials };

    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 2,
        provider: "live_site_auditor",
        status: latestAudit.fetch_error ? "error" : latestAudit.extracted_emails.length > 0 ? "hit" : "miss",
        latency_ms: latestAudit.ttfb_ms,
        credits_spent: 0,
        credits_saved: latestAudit.extracted_emails.length > 0 ? 1 : 0,
        field_found:
          latestAudit.extracted_emails.length > 0
            ? "email,audit"
            : latestAudit.extracted_phones.length > 0
              ? "phone,audit"
              : "audit",
        summary: latestAudit.fetch_error
          ? `Audit failed/blocked: ${latestAudit.fetch_error}`
          : `HTTP ${latestAudit.http_status} | ${latestAudit.ttfb_ms}ms | ${latestAudit.tech_stack} | ${latestAudit.flaws.length} flaw(s)`,
      })
    );
  } else {
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 2,
        provider: "live_site_auditor",
        status: "skipped_shortcircuit",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 0,
        field_found: null,
        summary: lead.website_url ? "Live audit disabled for this run." : "No website URL available.",
      })
    );
  }

  // Step 3: BYOK Hunter.io fallback (short-circuits immediately if email already resolved!)
  if (resolvedEmail) {
    creditsSaved += 1;
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 3,
        provider: "hunter_byok",
        status: "skipped_shortcircuit",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 1,
        field_found: null,
        summary: "Short-circuited: email already resolved upstream (1 data credit saved).",
      })
    );
  } else if (!hunterKey || !resolvedDomain) {
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 3,
        provider: "hunter_byok",
        status: "blocked",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 0,
        field_found: null,
        summary: !hunterKey ? "Skipped: Hunter API key not configured (BYOK)." : "Skipped: missing apex domain.",
      })
    );
  } else {
    const startH = Date.now();
    try {
      const resp = await fetch(
        `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(resolvedDomain)}&limit=1&api_key=${encodeURIComponent(hunterKey)}`,
        { signal: AbortSignal.timeout(7000) }
      );
      const data = (await resp.json()) as { data?: { emails?: Array<{ value?: string }> } };
      const found = data?.data?.emails?.[0]?.value;
      creditsSpent += 1;
      recordLedger({
        meterType: "data_credit",
        amount: 1,
        saved: 0,
        provider: "hunter_byok",
        leadId,
        note: `Domain search for ${resolvedDomain}`,
      });
      if (found) {
        resolvedEmail = normalizeEmail(found);
      }
      traces.push(
        insertTrace({
          lead_id: leadId,
          run_id: runId,
          step_order: 3,
          provider: "hunter_byok",
          status: found ? "hit" : "miss",
          latency_ms: Date.now() - startH,
          credits_spent: 1,
          credits_saved: 0,
          field_found: found ? "email" : null,
          summary: found ? `Hunter resolved ${found}` : "Hunter returned no contacts.",
        })
      );
    } catch {
      traces.push(
        insertTrace({
          lead_id: leadId,
          run_id: runId,
          step_order: 3,
          provider: "hunter_byok",
          status: "error",
          latency_ms: Date.now() - startH,
          credits_spent: 0,
          credits_saved: 0,
          field_found: null,
          summary: "Hunter API request failed or timed out.",
        })
      );
    }
  }

  // Step 4: BYOK Apollo fallback (short-circuits if resolved!)
  if (resolvedEmail) {
    creditsSaved += 2;
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 4,
        provider: "apollo_byok",
        status: "skipped_shortcircuit",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 2,
        field_found: null,
        summary: "Short-circuited: email already resolved upstream (2 data credits saved).",
      })
    );
  } else {
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 4,
        provider: "apollo_byok",
        status: "blocked",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 0,
        field_found: null,
        summary: apolloKey ? "No exact person match parameters." : "Skipped: Apollo API key not configured (BYOK).",
      })
    );
  }

  if (creditsSaved > 0) {
    recordLedger({
      meterType: "data_credit",
      amount: 0,
      saved: creditsSaved,
      provider: "waterfall_shortcircuit",
      leadId,
      note: `Saved ${creditsSaved} credit(s) via early waterfall match`,
    });
  }

  // Step 5: Real DNS MX / SPF / DMARC verification gate
  let dnsResult: Awaited<ReturnType<typeof checkDomainDnsHygiene>> | null = null;
  const verifyDomain = resolvedEmail ? classifyEmailSyntax(resolvedEmail).domain || resolvedDomain : resolvedDomain;
  if (includeDnsCheck && verifyDomain) {
    actionsSpent += 1;
    dnsResult = await checkDomainDnsHygiene(verifyDomain);
    recordLedger({
      meterType: "action",
      amount: 1,
      saved: 0,
      provider: "dns_mx_spf_dmarc",
      leadId,
      note: `DNS hygiene verification for ${verifyDomain}`,
    });

    if (resolvedEmail) {
      const syn = classifyEmailSyntax(resolvedEmail);
      if (syn.status === "syntax_invalid" || syn.status === "disposable") {
        emailStatus = syn.status;
      } else if (!dnsResult.mxValid) {
        emailStatus = "no_mx";
      } else if (syn.status === "free_webmail") {
        emailStatus = "free_webmail";
      } else if (syn.status === "role_based") {
        emailStatus = "role_based";
      } else {
        emailStatus = "mx_verified";
      }
    }

    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 5,
        provider: "dns_mx_spf_dmarc",
        status: dnsResult.mxValid ? "hit" : "miss",
        latency_ms: dnsResult.latencyMs,
        credits_spent: 0,
        credits_saved: 0,
        field_found: dnsResult.mxValid ? "mx,spf,dmarc" : null,
        summary: `MX=${dnsResult.mxValid ? "valid" : "none"} | SPF=${dnsResult.spfPresent ? `yes (${dnsResult.spfLookupCount} lookups)` : "missing"} | DMARC=${dnsResult.dmarcPolicy}`,
      })
    );
  } else {
    traces.push(
      insertTrace({
        lead_id: leadId,
        run_id: runId,
        step_order: 5,
        provider: "dns_mx_spf_dmarc",
        status: "skipped_shortcircuit",
        latency_ms: 0,
        credits_spent: 0,
        credits_saved: 0,
        field_found: null,
        summary: verifyDomain ? "DNS verification disabled." : "No domain available for MX check.",
      })
    );
  }

  // Persist audit record if site audit or DNS check ran
  if (latestAudit || dnsResult) {
    const flaws = [...(latestAudit?.flaws || [])];
    if (dnsResult && !dnsResult.spfPresent) flaws.push("Missing SPF email auth record");
    if (dnsResult && dnsResult.spfLookupCount > 10) {
      flaws.push(`SPF exceeds RFC 7208 10-lookup limit (${dnsResult.spfLookupCount})`);
    }
    if (dnsResult && dnsResult.dmarcPolicy === "missing") flaws.push("Missing DMARC policy");

    execute(
      `INSERT INTO lead_audits (
         id, lead_id, http_status, ttfb_ms, html_kb, tech_stack, has_viewport, has_meta_desc, has_og_tags,
         copyright_year, ssl_error, mx_valid, mx_records_json, spf_present, spf_lookup_count, dmarc_policy,
         flaws_json, extracted_emails_json, extracted_phones_json, extracted_socials_json, raw_title, audited_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        createId("aud"),
        leadId,
        latestAudit?.http_status ?? null,
        latestAudit?.ttfb_ms ?? null,
        latestAudit?.html_kb ?? null,
        latestAudit?.tech_stack ?? "DNS Only",
        latestAudit ? (latestAudit.has_viewport ? 1 : 0) : 1,
        latestAudit ? (latestAudit.has_meta_desc ? 1 : 0) : 1,
        latestAudit ? (latestAudit.has_og_tags ? 1 : 0) : 1,
        latestAudit?.copyright_year ?? null,
        latestAudit?.ssl_error ?? null,
        dnsResult ? (dnsResult.mxValid ? 1 : 0) : null,
        JSON.stringify(dnsResult?.mxRecords || []),
        dnsResult ? (dnsResult.spfPresent ? 1 : 0) : null,
        dnsResult?.spfLookupCount ?? null,
        dnsResult?.dmarcPolicy ?? null,
        JSON.stringify(Array.from(new Set(flaws))),
        JSON.stringify(latestAudit?.extracted_emails || []),
        JSON.stringify(latestAudit?.extracted_phones || []),
        JSON.stringify(latestAudit?.extracted_socials || {}),
        latestAudit?.raw_title ?? null,
        new Date().toISOString(),
      ]
    );
  }

  // Re-score lead with fresh audit/DNS evidence
  const scored = scoreLead({
    company_name: lead.company_name,
    category: lead.category,
    canonical_domain: resolvedDomain,
    email: resolvedEmail,
    email_status: emailStatus,
    phone: resolvedPhone,
    contact_name: lead.contact_name,
    contact_role: lead.contact_role,
    location: lead.location,
    ticket_estimate: lead.ticket_estimate,
    social_links: existingSocials,
    audit: latestAudit || dnsResult
      ? {
          http_status: latestAudit?.http_status,
          ttfb_ms: latestAudit?.ttfb_ms,
          html_kb: latestAudit?.html_kb,
          tech_stack: latestAudit?.tech_stack,
          has_viewport: latestAudit?.has_viewport,
          has_meta_desc: latestAudit?.has_meta_desc,
          has_og_tags: latestAudit?.has_og_tags,
          copyright_year: latestAudit?.copyright_year,
          ssl_error: latestAudit?.ssl_error,
          mx_valid: dnsResult?.mxValid,
          spf_present: dnsResult?.spfPresent,
          spf_lookup_count: dnsResult?.spfLookupCount,
          dmarc_policy: dnsResult?.dmarcPolicy,
          flaws: latestAudit?.flaws || [],
        }
      : null,
  });

  const nextStage = lead.stage === "discovered" ? "audited" : lead.stage;
  const now = new Date().toISOString();
  execute(
    `UPDATE leads SET
       canonical_domain = ?, email = ?, email_status = ?, phone = ?, social_links_json = ?,
       stage = ?, priority = ?, fit_score = ?, gap_score = ?, intent_score = ?, composite_score = ?,
       confidence = ?, verdict_reason = ?, framework_json = ?, updated_at = ?
     WHERE id = ?`,
    [
      resolvedDomain,
      resolvedEmail,
      emailStatus,
      resolvedPhone,
      JSON.stringify(existingSocials),
      nextStage,
      scored.priority,
      scored.fit_score,
      scored.gap_score,
      scored.intent_score,
      scored.composite_score,
      scored.confidence,
      scored.verdict_reason,
      JSON.stringify({ framework: scored.framework_name, fields: scored.framework_details }),
      now,
      leadId,
    ]
  );

  const updatedLead = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [leadId]);
  return {
    runId,
    dryRun: false,
    estimatedCredits: creditsSpent + creditsSaved,
    creditsSpent,
    creditsSaved,
    actionsSpent,
    traces,
    updatedLead,
  };
}
