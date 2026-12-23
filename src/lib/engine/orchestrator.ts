import {
  execute,
  getSetting,
  isGlobalKillSwitchActive,
  queryAll,
  queryOne,
} from "@/lib/db/client";
import {
  classifyEmailSyntax,
  findDuplicateLead,
  inferComplianceRegion,
  normalizeDomain,
  normalizeEmail,
  normalizePhone,
  normalizeUrl,
} from "@/lib/engine/normalize";
import { generateGroundedDraft } from "@/lib/engine/personalizer";
import { computeJitteredBackoffMs } from "@/lib/engine/rate-limit";
import { scoreLead } from "@/lib/engine/scorer";
import { runWaterfallEnrichment } from "@/lib/enrichment/waterfall";
import { createId, createIdempotencyKey, signWebhookPayload } from "@/lib/security/crypto";
import { sanitizeUntrustedText } from "@/lib/security/sanitize";
import type {
  AutomationMode,
  CampaignRecord,
  DiscoveryCandidate,
  JobRecord,
  LeadAuditRecord,
  LeadRecord,
  ProvenanceType,
} from "@/lib/types";

export function isSuppressed(email: string | null, domain: string | null): boolean {
  if (email) {
    const hit = queryOne("SELECT id FROM suppression_list WHERE lower(email) = ?", [email.toLowerCase()]);
    if (hit) return true;
  }
  if (domain) {
    const hit = queryOne("SELECT id FROM suppression_list WHERE lower(canonical_domain) = ?", [
      domain.toLowerCase(),
    ]);
    if (hit) return true;
  }
  return false;
}

export function insertCandidateLead(
  cand: DiscoveryCandidate,
  options: {
    userId?: string | null;
    mode: AutomationMode;
    provenance: ProvenanceType;
    campaignId?: string | null;
    skipDuplicates?: boolean;
  }
): { lead: LeadRecord | null; duplicateOf: string | null; duplicateReason: string | null } {
  const existing = options.userId
    ? queryAll<Pick<LeadRecord, "id" | "company_name" | "canonical_domain" | "email">>(
        "SELECT id, company_name, canonical_domain, email FROM leads WHERE duplicate_of IS NULL AND user_id = ?",
        [options.userId]
      )
    : queryAll<Pick<LeadRecord, "id" | "company_name" | "canonical_domain" | "email">>(
        "SELECT id, company_name, canonical_domain, email FROM leads WHERE duplicate_of IS NULL"
      );

  const websiteUrl = normalizeUrl(cand.website_url);
  const canonicalDomain = normalizeDomain(cand.website_url || cand.email);
  const emailInfo = classifyEmailSyntax(cand.email);
  const phone = normalizePhone(cand.phone);

  const dup = findDuplicateLead(
    {
      company_name: cand.company_name,
      canonical_domain: canonicalDomain,
      email: emailInfo.email,
    },
    existing
  );

  if (dup && options.skipDuplicates) {
    return { lead: null, duplicateOf: dup.matchedLeadId, duplicateReason: dup.reason };
  }

  const scored = scoreLead({
    company_name: cand.company_name,
    category: cand.category,
    canonical_domain: canonicalDomain,
    email: emailInfo.email,
    email_status: emailInfo.status,
    phone,
    contact_name: cand.contact_name,
    contact_role: cand.contact_role,
    location: cand.location,
    ticket_estimate: cand.ticket_estimate,
    social_links: cand.social_links,
    signals: cand.signals,
  });

  const id = createId("ld");
  const now = new Date().toISOString();
  const suppressedFlag = isSuppressed(emailInfo.email, canonicalDomain) ? 1 : 0;

  execute(
    `INSERT INTO leads (
       id, user_id, company_name, canonical_domain, website_url, contact_name, contact_role, email, phone,
       social_links_json, category, sub_niche, location, country, ticket_estimate, source_type,
       provenance, mode, stage, priority, fit_score, gap_score, intent_score, composite_score,
       confidence, verdict_reason, framework_json, email_status, compliance_region, consent_basis,
       suppressed, duplicate_of, campaign_id, notes, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      options.userId ?? null,
      sanitizeUntrustedText(cand.company_name, 120),
      canonicalDomain,
      websiteUrl,
      cand.contact_name ? sanitizeUntrustedText(cand.contact_name, 80) : null,
      cand.contact_role ? sanitizeUntrustedText(cand.contact_role, 80) : null,
      emailInfo.email,
      phone,
      JSON.stringify(cand.social_links || {}),
      cand.category,
      cand.sub_niche ? sanitizeUntrustedText(cand.sub_niche, 80) : null,
      cand.location ? sanitizeUntrustedText(cand.location, 80) : null,
      cand.country ? sanitizeUntrustedText(cand.country, 60) : null,
      cand.ticket_estimate ? sanitizeUntrustedText(cand.ticket_estimate, 60) : null,
      cand.source_type,
      options.provenance,
      options.mode,
      suppressedFlag ? "suppressed" : "discovered",
      scored.priority,
      scored.fit_score,
      scored.gap_score,
      scored.intent_score,
      scored.composite_score,
      scored.confidence,
      scored.verdict_reason,
      JSON.stringify({ framework: scored.framework_name, fields: scored.framework_details }),
      emailInfo.status,
      inferComplianceRegion(cand.country || cand.location),
      "Public business listing",
      suppressedFlag,
      dup ? dup.matchedLeadId : null,
      options.campaignId ?? null,
      cand.signals?.length ? `Signals: ${cand.signals.join("; ")}` : null,
      now,
      now,
    ]
  );

  const created = queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [id])!;
  return { lead: created, duplicateOf: dup?.matchedLeadId ?? null, duplicateReason: dup?.reason ?? null };
}

export function enqueueJob(params: {
  campaignId?: string | null;
  leadId?: string | null;
  jobType: JobRecord["job_type"];
  payload?: Record<string, unknown>;
  idempotencySeed?: string;
}): JobRecord | null {
  const idemKey = createIdempotencyKey([
    params.campaignId || "none",
    params.leadId || "none",
    params.jobType,
    params.idempotencySeed || "default",
  ]);
  const existing = queryOne<JobRecord>("SELECT * FROM jobs WHERE idempotency_key = ?", [idemKey]);
  if (existing) return existing;

  const id = createId("job");
  const now = new Date().toISOString();
  execute(
    `INSERT INTO jobs (
       id, campaign_id, lead_id, job_type, idempotency_key, state, attempts, max_attempts,
       next_run_at, payload_json, result_json, error_message, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 'queued', 0, 3, ?, ?, NULL, NULL, ?, ?)`,
    [
      id,
      params.campaignId ?? null,
      params.leadId ?? null,
      params.jobType,
      idemKey,
      now,
      JSON.stringify(params.payload || {}),
      now,
      now,
    ]
  );
  return queryOne<JobRecord>("SELECT * FROM jobs WHERE id = ?", [id]) || null;
}

export function isWithinSendingWindow(startHour: number, endHour: number, hourOverride?: number): boolean {
  const hour = hourOverride ?? new Date().getHours();
  if (startHour <= endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

export function getSentCountToday(campaignId?: string | null): number {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  if (campaignId) {
    const row = queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM outbox_messages
       WHERE campaign_id = ? AND status IN ('simulated_sent', 'sent_smtp') AND created_at LIKE ?`,
      [campaignId, `${todayPrefix}%`]
    );
    return Number(row?.cnt ?? 0);
  }
  const row = queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM outbox_messages
     WHERE status IN ('simulated_sent', 'sent_smtp') AND created_at LIKE ?`,
    [`${todayPrefix}%`]
  );
  return Number(row?.cnt ?? 0);
}

export function recordSimulatedWebhook(eventType: string, payload: Record<string, unknown>): void {
  const webhookUrl = getSetting("webhook_url", "https://example.com/webhooks/leadforge");
  const secret = getSetting("webhook_secret", "leadforge-local-dev-secret");
  const eventId = createId("evt");
  const body = JSON.stringify({ event_id: eventId, event_type: eventType, data: payload, sent_at: new Date().toISOString() });
  const sig = signWebhookPayload(body, secret);

  execute(
    `INSERT INTO webhook_deliveries (id, event_type, event_id, target_url, payload_json, signature_sha256, status, http_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'simulated_delivered', 200, ?)`,
    [createId("whk"), eventType, eventId, webhookUrl, body, sig, new Date().toISOString()]
  );
}

export function dispatchGuardedMessage(options: {
  lead: LeadRecord;
  campaign?: CampaignRecord | null;
  channel: "email" | "whatsapp" | "linkedin";
  subject: string;
  body: string;
  complianceFooter: string;
  unsubscribeToken: string;
  hourOverride?: number;
}): { status: string; messageId: string | null; deduped: boolean } {
  const { lead, campaign, channel } = options;
  const toAddress =
    channel === "email"
      ? normalizeEmail(lead.email) || ""
      : channel === "whatsapp"
        ? normalizePhone(lead.phone) || ""
        : lead.canonical_domain || lead.company_name;

  const idemKey = createIdempotencyKey([
    campaign?.id || "direct",
    lead.id,
    channel,
    toAddress,
    "step_1",
  ]);

  const existing = queryOne<{ id: string; status: string }>(
    "SELECT id, status FROM outbox_messages WHERE idempotency_key = ?",
    [idemKey]
  );
  if (existing) {
    return { status: existing.status, messageId: existing.id, deduped: true };
  }

  let status: "simulated_sent" | "blocked_suppressed" | "blocked_window" | "blocked_cap" = "simulated_sent";
  if (lead.suppressed || isSuppressed(lead.email, lead.canonical_domain)) {
    status = "blocked_suppressed";
  } else if (campaign && !isWithinSendingWindow(campaign.send_window_start, campaign.send_window_end, options.hourOverride)) {
    status = "blocked_window";
  } else if (campaign && getSentCountToday(campaign.id) >= campaign.daily_send_cap) {
    status = "blocked_cap";
  }

  const msgId = createId("msg");
  const now = new Date().toISOString();
  execute(
    `INSERT INTO outbox_messages (
       id, idempotency_key, lead_id, campaign_id, channel, to_address, subject, body,
       compliance_footer, unsubscribe_token, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      msgId,
      idemKey,
      lead.id,
      campaign?.id ?? null,
      channel,
      toAddress || "unassigned",
      options.subject || null,
      options.body,
      options.complianceFooter,
      options.unsubscribeToken,
      status,
      now,
    ]
  );

  if (status === "simulated_sent") {
    execute("UPDATE leads SET stage = 'sequenced', updated_at = ? WHERE id = ?", [now, lead.id]);
    recordSimulatedWebhook("outreach.dispatched", {
      lead_id: lead.id,
      company: lead.company_name,
      channel,
      mode: lead.mode,
      outbox_id: msgId,
    });
  }

  return { status, messageId: msgId, deduped: false };
}

export async function runOrchestratorTick(options: {
  maxJobs?: number;
  ignoreSendingWindow?: boolean;
} = {}): Promise<{
  haltedByKillSwitch: boolean;
  processed: number;
  completed: number;
  awaitingHuman: number;
  failed: number;
  details: Array<{ jobId: string; type: string; state: string; note: string }>;
}> {
  if (isGlobalKillSwitchActive()) {
    return {
      haltedByKillSwitch: true,
      processed: 0,
      completed: 0,
      awaitingHuman: 0,
      failed: 0,
      details: [],
    };
  }

  const limit = Math.min(20, Math.max(1, options.maxJobs ?? 6));
  const nowIso = new Date().toISOString();
  const dueJobs = queryAll<JobRecord>(
    `SELECT * FROM jobs
     WHERE state IN ('queued', 'failed') AND next_run_at <= ?
     ORDER BY created_at ASC LIMIT ?`,
    [nowIso, limit]
  );

  let completed = 0;
  let awaitingHuman = 0;
  let failed = 0;
  const details: Array<{ jobId: string; type: string; state: string; note: string }> = [];

  for (const job of dueJobs) {
    execute("UPDATE jobs SET state = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?", [
      new Date().toISOString(),
      job.id,
    ]);

    try {
      const lead = job.lead_id
        ? queryOne<LeadRecord>("SELECT * FROM leads WHERE id = ?", [job.lead_id])
        : undefined;
      const campaign = job.campaign_id
        ? queryOne<CampaignRecord>("SELECT * FROM campaigns WHERE id = ?", [job.campaign_id])
        : undefined;

      if (campaign && campaign.status !== "active") {
        execute("UPDATE jobs SET state = 'queued', error_message = 'Campaign paused', updated_at = ? WHERE id = ?", [
          new Date().toISOString(),
          job.id,
        ]);
        details.push({ jobId: job.id, type: job.job_type, state: "queued", note: "Campaign paused" });
        continue;
      }

      if (!lead) {
        execute(
          "UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?",
          [JSON.stringify({ skipped: "No lead attached" }), new Date().toISOString(), job.id]
        );
        completed++;
        details.push({ jobId: job.id, type: job.job_type, state: "completed", note: "No lead attached" });
        continue;
      }

      if (job.job_type === "enrich_waterfall") {
        const res = await runWaterfallEnrichment(lead.id, { includeLiveAudit: false, includeDnsCheck: true });
        enqueueJob({
          campaignId: job.campaign_id,
          leadId: lead.id,
          jobType: "qualify_gate",
          idempotencySeed: "pipeline_v1",
        });
        execute("UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?", [
          JSON.stringify({ runId: res.runId, creditsSaved: res.creditsSaved }),
          new Date().toISOString(),
          job.id,
        ]);
        completed++;
        details.push({
          jobId: job.id,
          type: job.job_type,
          state: "completed",
          note: `Enriched ${lead.company_name}; saved ${res.creditsSaved} credit(s).`,
        });
      } else if (job.job_type === "qualify_gate") {
        const threshold = campaign?.confidence_threshold ?? 0.72;
        const needsHuman = lead.mode === "semi_auto" || lead.confidence < threshold;
        const nextStage = lead.suppressed ? "suppressed" : needsHuman ? "pending_approval" : "qualified";
        execute("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ?", [
          nextStage,
          new Date().toISOString(),
          lead.id,
        ]);

        if (lead.suppressed) {
          execute("UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?", [
            JSON.stringify({ outcome: "suppressed" }),
            new Date().toISOString(),
            job.id,
          ]);
          completed++;
          details.push({ jobId: job.id, type: job.job_type, state: "completed", note: "Lead suppressed" });
        } else {
          enqueueJob({
            campaignId: job.campaign_id,
            leadId: lead.id,
            jobType: "personalize",
            idempotencySeed: needsHuman ? "hitl_v1" : "auto_v1",
            payload: { needsHuman },
          });
          execute("UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?", [
            JSON.stringify({ nextStage, needsHuman, confidence: lead.confidence, threshold }),
            new Date().toISOString(),
            job.id,
          ]);
          completed++;
          details.push({
            jobId: job.id,
            type: job.job_type,
            state: "completed",
            note: needsHuman ? "Escalated to HITL queue" : "Auto-qualified",
          });
        }
      } else if (job.job_type === "personalize") {
        const audit = queryOne<LeadAuditRecord>(
          "SELECT * FROM lead_audits WHERE lead_id = ? ORDER BY audited_at DESC LIMIT 1",
          [lead.id]
        );
        const draft = generateGroundedDraft({
          lead,
          audit,
          channel: "email",
          senderName: getSetting("sender_name", "Sabhyam Trivedy"),
          senderOrg: getSetting("sender_org", "LeadForge Studio"),
          physicalAddress: getSetting("physical_address", "Sector 50, Gurugram, Haryana, India"),
        });

        const payload = JSON.parse(job.payload_json || "{}") as { needsHuman?: boolean };
        const forceHitl = lead.mode !== "auto" || Boolean(payload.needsHuman);

        if (forceHitl) {
          const existingQ = queryOne("SELECT id FROM approval_queue WHERE lead_id = ? AND status = 'pending'", [lead.id]);
          if (!existingQ) {
            execute(
              `INSERT INTO approval_queue (
                 id, lead_id, campaign_id, draft_channel, draft_subject, draft_body,
                 verdict_reason, estimated_credits, confidence, status, created_at
               ) VALUES (?, ?, ?, 'email', ?, ?, ?, 0, ?, 'pending', ?)`,
              [
                createId("hitl"),
                lead.id,
                job.campaign_id,
                draft.subject,
                draft.body,
                lead.verdict_reason,
                lead.confidence,
                new Date().toISOString(),
              ]
            );
          }
          execute("UPDATE leads SET stage = 'pending_approval', updated_at = ? WHERE id = ?", [
            new Date().toISOString(),
            lead.id,
          ]);
          execute("UPDATE jobs SET state = 'awaiting_human', result_json = ?, updated_at = ? WHERE id = ?", [
            JSON.stringify({ queuedForHuman: true }),
            new Date().toISOString(),
            job.id,
          ]);
          awaitingHuman++;
          details.push({
            jobId: job.id,
            type: job.job_type,
            state: "awaiting_human",
            note: `Draft queued in HITL review for ${lead.company_name}`,
          });
        } else {
          const dispatch = dispatchGuardedMessage({
            lead,
            campaign,
            channel: "email",
            subject: draft.subject,
            body: draft.body,
            complianceFooter: draft.compliance_footer,
            unsubscribeToken: draft.unsubscribe_token,
            hourOverride: options.ignoreSendingWindow ? (campaign?.send_window_start ?? 10) : undefined,
          });
          execute("UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?", [
            JSON.stringify(dispatch),
            new Date().toISOString(),
            job.id,
          ]);
          completed++;
          details.push({
            jobId: job.id,
            type: job.job_type,
            state: "completed",
            note: `Autopilot dispatch status=${dispatch.status}`,
          });
        }
      } else {
        execute("UPDATE jobs SET state = 'completed', result_json = ?, updated_at = ? WHERE id = ?", [
          JSON.stringify({ ok: true }),
          new Date().toISOString(),
          job.id,
        ]);
        completed++;
        details.push({ jobId: job.id, type: job.job_type, state: "completed", note: "Done" });
      }
    } catch (err) {
      const nextAttempts = job.attempts + 1;
      const isDead = nextAttempts >= job.max_attempts;
      const backoffMs = computeJitteredBackoffMs(nextAttempts);
      execute(
        `UPDATE jobs SET state = ?, error_message = ?, next_run_at = ?, updated_at = ? WHERE id = ?`,
        [
          isDead ? "dead_letter" : "failed",
          (err as Error).message,
          new Date(Date.now() + backoffMs).toISOString(),
          new Date().toISOString(),
          job.id,
        ]
      );
      failed++;
      details.push({
        jobId: job.id,
        type: job.job_type,
        state: isDead ? "dead_letter" : "failed",
        note: (err as Error).message,
      });
    }
  }

  return {
    haltedByKillSwitch: false,
    processed: dueJobs.length,
    completed,
    awaitingHuman,
    failed,
    details,
  };
}
