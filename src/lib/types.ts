export type AutomationMode = "manual" | "semi_auto" | "auto";

export type LeadStage =
  | "discovered"
  | "audited"
  | "qualified"
  | "pending_approval"
  | "approved"
  | "sequenced"
  | "replied"
  | "won"
  | "suppressed";

export type PriorityTier = "P0" | "P1" | "P2" | "P3";

export type ProvenanceType = "demo_seed" | "live_api" | "csv_import" | "manual";

export type EmailStatus =
  | "unknown"
  | "syntax_invalid"
  | "disposable"
  | "role_based"
  | "free_webmail"
  | "mx_verified"
  | "catch_all_risk"
  | "no_mx";

export type ComplianceRegion = "US_CAN_SPAM" | "EU_GDPR" | "IN_DPDP" | "GLOBAL";

export type QualificationFramework = "BANT" | "CHAMP" | "MEDDIC";

export type CategorySlug =
  | "local_smb"
  | "b2b_saas"
  | "ecommerce_d2c"
  | "agencies"
  | "real_estate"
  | "startups_funded"
  | "enterprise_public"
  | "recruiting_tech"
  | "creators_influencers"
  | "hospitality_luxury";

export interface CategoryDefinition {
  slug: CategorySlug;
  name: string;
  shortName: string;
  description: string;
  icon: string;
  accentHex: string;
  connectors: string[];
  framework: QualificationFramework;
  weights: {
    fit: number;
    gap: number;
    intent: number;
  };
  auditFocus: string[];
  dorkTemplates: Array<{
    label: string;
    query: string;
    platform: string;
  }>;
  outreachTemplates: {
    email: { subject: string; body: string };
    whatsapp: string;
    linkedin: string;
  };
}

export interface LeadRecord {
  id: string;
  company_name: string;
  canonical_domain: string | null;
  website_url: string | null;
  contact_name: string | null;
  contact_role: string | null;
  email: string | null;
  phone: string | null;
  social_links_json: string;
  category: CategorySlug;
  sub_niche: string | null;
  location: string | null;
  country: string | null;
  ticket_estimate: string | null;
  source_type: string;
  provenance: ProvenanceType;
  mode: AutomationMode;
  stage: LeadStage;
  priority: PriorityTier;
  fit_score: number;
  gap_score: number;
  intent_score: number;
  composite_score: number;
  confidence: number;
  verdict_reason: string;
  framework_json: string;
  email_status: EmailStatus;
  compliance_region: ComplianceRegion;
  consent_basis: string;
  suppressed: number;
  duplicate_of: string | null;
  campaign_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadAuditRecord {
  id: string;
  lead_id: string;
  http_status: number | null;
  ttfb_ms: number | null;
  html_kb: number | null;
  tech_stack: string;
  has_viewport: number;
  has_meta_desc: number;
  has_og_tags: number;
  copyright_year: number | null;
  ssl_error: string | null;
  mx_valid: number | null;
  mx_records_json: string;
  spf_present: number | null;
  spf_lookup_count: number | null;
  dmarc_policy: string | null;
  flaws_json: string;
  extracted_emails_json: string;
  extracted_phones_json: string;
  extracted_socials_json: string;
  raw_title: string | null;
  audited_at: string;
}

export interface WaterfallTraceRecord {
  id: string;
  lead_id: string;
  run_id: string;
  step_order: number;
  provider: string;
  status: "hit" | "miss" | "skipped_shortcircuit" | "error" | "blocked";
  latency_ms: number;
  credits_spent: number;
  credits_saved: number;
  field_found: string | null;
  summary: string;
  created_at: string;
}

export interface CampaignRecord {
  id: string;
  name: string;
  category: CategorySlug;
  mode: AutomationMode;
  product_brief: string;
  target_brief: string;
  icp_refinements_json: string;
  confidence_threshold: number;
  credit_budget_cap: number;
  daily_send_cap: number;
  send_window_start: number;
  send_window_end: number;
  timezone: string;
  schedule_minutes: number;
  status: "active" | "paused" | "stopped";
  created_at: string;
  updated_at: string;
}

export interface ApprovalQueueRecord {
  id: string;
  lead_id: string;
  campaign_id: string | null;
  draft_channel: "email" | "whatsapp" | "linkedin";
  draft_subject: string | null;
  draft_body: string;
  verdict_reason: string;
  estimated_credits: number;
  confidence: number;
  status: "pending" | "approved" | "rejected" | "edited";
  reviewer_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export type JobState =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "dead_letter"
  | "awaiting_human";

export interface JobRecord {
  id: string;
  campaign_id: string | null;
  lead_id: string | null;
  job_type:
    | "discover"
    | "normalize_dedup"
    | "enrich_waterfall"
    | "qualify_gate"
    | "personalize"
    | "guarded_dispatch";
  idempotency_key: string;
  state: JobState;
  attempts: number;
  max_attempts: number;
  next_run_at: string;
  payload_json: string;
  result_json: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface OutboxMessageRecord {
  id: string;
  idempotency_key: string;
  lead_id: string;
  campaign_id: string | null;
  channel: "email" | "whatsapp" | "linkedin";
  to_address: string;
  subject: string | null;
  body: string;
  compliance_footer: string;
  unsubscribe_token: string;
  status:
    | "simulated_sent"
    | "blocked_suppressed"
    | "blocked_window"
    | "blocked_cap"
    | "sent_smtp";
  created_at: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  event_type: string;
  event_id: string;
  target_url: string;
  payload_json: string;
  signature_sha256: string;
  status: "simulated_delivered" | "delivered" | "failed" | "blocked_ssrf";
  http_status: number | null;
  created_at: string;
}

export interface SuppressionRecord {
  id: string;
  email: string | null;
  canonical_domain: string | null;
  reason: string;
  created_at: string;
}

export interface DiscoveryCandidate {
  company_name: string;
  website_url: string | null;
  contact_name: string | null;
  contact_role: string | null;
  email: string | null;
  phone: string | null;
  social_links: Record<string, string>;
  category: CategorySlug;
  sub_niche: string | null;
  location: string | null;
  country: string | null;
  ticket_estimate: string | null;
  source_type: string;
  signals: string[];
  raw_meta?: Record<string, unknown>;
}
