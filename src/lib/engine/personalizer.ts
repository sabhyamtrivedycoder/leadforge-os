import { getCategory } from "@/lib/categories";
import { createUnsubscribeToken } from "@/lib/security/crypto";
import { buildComplianceFooter, sanitizeUntrustedText } from "@/lib/security/sanitize";
import type { LeadAuditRecord, LeadRecord } from "@/lib/types";

export interface DraftOutput {
  channel: "email" | "whatsapp" | "linkedin";
  subject: string;
  body: string;
  compliance_footer: string;
  unsubscribe_token: string;
  generator: "deterministic_local" | "byok_llm";
}

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "");
}

export function generateGroundedDraft(options: {
  lead: LeadRecord;
  audit?: LeadAuditRecord | null;
  channel: "email" | "whatsapp" | "linkedin";
  senderName: string;
  senderOrg: string;
  physicalAddress: string;
}): DraftOutput {
  const { lead, audit, channel } = options;
  const cat = getCategory(lead.category);

  let flaws: string[] = [];
  if (audit?.flaws_json) {
    try {
      const parsed = JSON.parse(audit.flaws_json);
      if (Array.isArray(parsed)) flaws = parsed.map((x) => sanitizeUntrustedText(String(x), 140));
    } catch {
      flaws = [];
    }
  }

  const primaryFlaw = flaws[0] || "opportunities to tighten your digital conversion and domain hygiene";
  const vars: Record<string, string> = {
    company: sanitizeUntrustedText(lead.company_name, 100),
    contact: sanitizeUntrustedText(lead.contact_name || "Team", 60),
    niche: sanitizeUntrustedText(lead.sub_niche || cat.shortName, 80),
    city: sanitizeUntrustedText(lead.location || lead.country || "your market", 60),
    flaw: primaryFlaw,
    reason: sanitizeUntrustedText(lead.verdict_reason, 220),
  };

  const unsubscribeToken = createUnsubscribeToken(lead.id, lead.email || lead.canonical_domain || lead.id);
  const complianceFooter =
    channel === "email"
      ? buildComplianceFooter({
          senderName: options.senderName,
          senderOrg: options.senderOrg,
          physicalAddress: options.physicalAddress,
          region: lead.compliance_region,
          unsubscribeToken,
        })
      : "";

  if (channel === "whatsapp") {
    return {
      channel,
      subject: "",
      body: interpolate(cat.outreachTemplates.whatsapp, vars),
      compliance_footer: "",
      unsubscribe_token: unsubscribeToken,
      generator: "deterministic_local",
    };
  }

  if (channel === "linkedin") {
    return {
      channel,
      subject: "",
      body: interpolate(cat.outreachTemplates.linkedin, vars),
      compliance_footer: "",
      unsubscribe_token: unsubscribeToken,
      generator: "deterministic_local",
    };
  }

  return {
    channel: "email",
    subject: interpolate(cat.outreachTemplates.email.subject, vars),
    body: interpolate(cat.outreachTemplates.email.body, vars),
    compliance_footer: complianceFooter,
    unsubscribe_token: unsubscribeToken,
    generator: "deterministic_local",
  };
}
