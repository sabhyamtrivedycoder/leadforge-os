export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS plans (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  monthly_price_usd INTEGER NOT NULL,
  lead_limit INTEGER NOT NULL,
  tagline TEXT NOT NULL,
  features_json TEXT NOT NULL,
  allows_autopilot INTEGER NOT NULL DEFAULT 0,
  allows_webhooks INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  plan_slug TEXT NOT NULL DEFAULT 'free' REFERENCES plans(slug),
  lead_quota_limit INTEGER NOT NULL DEFAULT 10,
  leads_used INTEGER NOT NULL DEFAULT 0,
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  billing_mode TEXT NOT NULL DEFAULT 'sandbox',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  offering TEXT NOT NULL DEFAULT '',
  offering_type TEXT NOT NULL DEFAULT '',
  target_category TEXT NOT NULL DEFAULT 'local_smb',
  ideal_customer TEXT NOT NULL DEFAULT '',
  target_location TEXT NOT NULL DEFAULT '',
  ticket_size TEXT NOT NULL DEFAULT '',
  preferred_sources_json TEXT NOT NULL DEFAULT '[]',
  priority_signals_json TEXT NOT NULL DEFAULT '[]',
  operating_mode TEXT NOT NULL DEFAULT 'semi_auto' CHECK (operating_mode IN ('manual', 'semi_auto', 'auto')),
  completed_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('free_grant', 'lead_consumed', 'plan_upgrade', 'refund')),
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  note TEXT NOT NULL,
  lead_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_slug TEXT NOT NULL REFERENCES plans(slug),
  billing_interval TEXT NOT NULL CHECK (billing_interval IN ('monthly', 'annual')),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'INR')),
  amount_cents INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  billing_name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  company_tax_id TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL UNIQUE,
  gateway_mode TEXT NOT NULL CHECK (gateway_mode IN ('sandbox', 'stripe', 'razorpay')),
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('paid_sandbox', 'pending_gateway', 'paid_live', 'failed')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_gateway_order ON invoices(gateway_order_id);

CREATE TABLE IF NOT EXISTS processed_webhooks (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('manual', 'semi_auto', 'auto')),
  product_brief TEXT NOT NULL DEFAULT '',
  target_brief TEXT NOT NULL DEFAULT '',
  icp_refinements_json TEXT NOT NULL DEFAULT '[]',
  confidence_threshold REAL NOT NULL DEFAULT 0.72,
  credit_budget_cap INTEGER NOT NULL DEFAULT 250,
  daily_send_cap INTEGER NOT NULL DEFAULT 40,
  send_window_start INTEGER NOT NULL DEFAULT 9,
  send_window_end INTEGER NOT NULL DEFAULT 18,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  schedule_minutes INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'stopped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  canonical_domain TEXT,
  website_url TEXT,
  contact_name TEXT,
  contact_role TEXT,
  email TEXT,
  phone TEXT,
  social_links_json TEXT NOT NULL DEFAULT '{}',
  category TEXT NOT NULL,
  sub_niche TEXT,
  location TEXT,
  country TEXT,
  ticket_estimate TEXT,
  source_type TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('demo_seed', 'live_api', 'csv_import', 'manual')),
  mode TEXT NOT NULL CHECK (mode IN ('manual', 'semi_auto', 'auto')),
  stage TEXT NOT NULL DEFAULT 'discovered' CHECK (stage IN ('discovered', 'audited', 'qualified', 'pending_approval', 'approved', 'sequenced', 'replied', 'won', 'suppressed')),
  priority TEXT NOT NULL DEFAULT 'P2' CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
  fit_score INTEGER NOT NULL DEFAULT 50,
  gap_score INTEGER NOT NULL DEFAULT 0,
  intent_score INTEGER NOT NULL DEFAULT 30,
  composite_score INTEGER NOT NULL DEFAULT 40,
  confidence REAL NOT NULL DEFAULT 0.65,
  verdict_reason TEXT NOT NULL DEFAULT '',
  framework_json TEXT NOT NULL DEFAULT '{}',
  email_status TEXT NOT NULL DEFAULT 'unknown',
  compliance_region TEXT NOT NULL DEFAULT 'GLOBAL',
  consent_basis TEXT NOT NULL DEFAULT 'Public business listing',
  suppressed INTEGER NOT NULL DEFAULT 0,
  duplicate_of TEXT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leads_user ON leads(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_domain ON leads(canonical_domain);
CREATE INDEX IF NOT EXISTS idx_leads_category ON leads(category);
CREATE INDEX IF NOT EXISTS idx_leads_mode ON leads(mode);
CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage);
CREATE INDEX IF NOT EXISTS idx_leads_score ON leads(composite_score DESC);

CREATE TABLE IF NOT EXISTS lead_audits (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  http_status INTEGER,
  ttfb_ms INTEGER,
  html_kb REAL,
  tech_stack TEXT NOT NULL DEFAULT 'Unknown',
  has_viewport INTEGER NOT NULL DEFAULT 1,
  has_meta_desc INTEGER NOT NULL DEFAULT 1,
  has_og_tags INTEGER NOT NULL DEFAULT 1,
  copyright_year INTEGER,
  ssl_error TEXT,
  mx_valid INTEGER,
  mx_records_json TEXT NOT NULL DEFAULT '[]',
  spf_present INTEGER,
  spf_lookup_count INTEGER,
  dmarc_policy TEXT,
  flaws_json TEXT NOT NULL DEFAULT '[]',
  extracted_emails_json TEXT NOT NULL DEFAULT '[]',
  extracted_phones_json TEXT NOT NULL DEFAULT '[]',
  extracted_socials_json TEXT NOT NULL DEFAULT '{}',
  raw_title TEXT,
  audited_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audits_lead ON lead_audits(lead_id, audited_at DESC);

CREATE TABLE IF NOT EXISTS waterfall_traces (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('hit', 'miss', 'skipped_shortcircuit', 'error', 'blocked')),
  latency_ms INTEGER NOT NULL DEFAULT 0,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  credits_saved INTEGER NOT NULL DEFAULT 0,
  field_found TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_traces_lead ON waterfall_traces(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS approval_queue (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  draft_channel TEXT NOT NULL CHECK (draft_channel IN ('email', 'whatsapp', 'linkedin')),
  draft_subject TEXT,
  draft_body TEXT NOT NULL,
  verdict_reason TEXT NOT NULL,
  estimated_credits INTEGER NOT NULL DEFAULT 0,
  confidence REAL NOT NULL DEFAULT 0.7,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'edited')),
  reviewer_note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_queue_status ON approval_queue(status, created_at DESC);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  lead_id TEXT REFERENCES leads(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('discover', 'normalize_dedup', 'enrich_waterfall', 'qualify_gate', 'personalize', 'guarded_dispatch')),
  idempotency_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'completed', 'failed', 'dead_letter', 'awaiting_human')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state, next_run_at);

CREATE TABLE IF NOT EXISTS outbox_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'linkedin')),
  to_address TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  compliance_footer TEXT NOT NULL,
  unsubscribe_token TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('simulated_sent', 'blocked_suppressed', 'blocked_window', 'blocked_cap', 'sent_smtp')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  target_url TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  signature_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('simulated_delivered', 'delivered', 'failed', 'blocked_ssrf')),
  http_status INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppression_list (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  email TEXT UNIQUE,
  canonical_domain TEXT UNIQUE,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  meter_type TEXT NOT NULL CHECK (meter_type IN ('action', 'data_credit')),
  amount INTEGER NOT NULL DEFAULT 0,
  saved_by_shortcircuit INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL,
  lead_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;
