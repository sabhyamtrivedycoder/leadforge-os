# LeadForge

**Live Website (GitHub Pages):** https://sabhyamtrivedycoder.github.io/leadforge-os/  
**Repository:** https://github.com/sabhyamtrivedycoder/leadforge-os

A multi-category, full-stack **Lead Generation & Intelligence Operating System** built across **Manual**, **Semi-Automatic (Human-in-the-Loop)**, and **Fully Automatic (Autopilot)** operational workflows.

> **Hosting Note:** GitHub Pages hosts the static public website & live browser-side Hacker News pull (`docs/index.html`). Full `scrypt` login, SQLite sessions, 10-free-lead quota enforcement, 6-question onboarding persistence, CSRF/CORS middleware, and `/admin` RBAC run inside the Next.js server locally (`npm run dev`) or on any Node.js host (Vercel / Render / Railway).

Designed with **zero paid API keys required out of the box** while remaining BYOK-ready (`Hunter.io`, `Apollo.io`, `GitHub Token`, `LLM APIs`, optional `Supabase` & `Stripe`).

---

## Architecture

```mermaid
flowchart LR
    A[Manual / CSV / Dorks / 5 Zero-Key APIs] --> B[Normalize & Fuzzy Dedup]
    B --> C[SSRF-Safe Live Audit + DNS MX/SPF/DMARC]
    C --> D[Waterfall Enrichment Cascade & Receipt]
    D --> E[Multi-Axis Scorer + Explainable Verdict]
    E --> F{Mode Switch}
    F -->|Manual| G[Workbench Copy / Launch]
    F -->|Semi-Auto / Low Conf| H[HITL Approval Queue]
    F -->|Autopilot| I[Guarded State Machine]
    H -->|Approve| I
    I --> J[Safe Local Outbox + HMAC Webhooks + CSV/JSONL]
```

## Three-Tier Operational Modes

| Stage | Manual (`Workbench`) | Semi-Auto (`HITL Co-Pilot`) | Fully Automatic (`Autopilot`) |
| :--- | :--- | :--- | :--- |
| Discovery | Form entry, CSV import, Boolean Dork builder | Live zero-key public API batches | Scheduled guarded campaign profiles |
| Qualification | Manual priority & notes | Fit + Gap + Intent + plain-language `reason` | Confidence-gated auto-qualification |
| Enrichment | One-click live site/DNS audit | Dry-run credit estimate + waterfall receipt | Automated short-circuiting waterfall |
| Outreach | Copy script / `mailto:` launch | Keyboard-driven HITL Approval Queue (`J/K/A/R`) | Idempotent Safe Outbox + send window + caps |

## Ten Industry Categories

1. Local Businesses & SMBs (`OpenStreetMap Overpass`)
2. B2B SaaS & Software (`Hacker News Algolia`, `YC OSS`)
3. E-commerce & D2C Brands (`Storefront Audit`, `Dorks`, `CSV`)
4. Agencies & Consultancies (`GitHub Public API`, `Dorks`)
5. Real Estate & Luxury Property (`Overpass`, `SSL/OG Audit`)
6. Startups & Funded Ventures (`YC OSS`, `HN Launches`)
7. Enterprise & Public Companies (`SEC EDGAR 10-K API`)
8. Recruiting & Technical Talent (`GitHub`, `HN Who is Hiring`)
9. Creators & Influencers (`Dorks`, `CSV`)
10. Hospitality, Luxury & Exports (`Overpass`, `48-Lead Sample Dossier CSV`)

## Key Engineering Highlights

- **Waterfall Trace Receipts:** Step-by-step provenance per lead (`hit`, `miss`, `skipped_shortcircuit`, `blocked`) with dual-meter `Actions` vs `Data Credits` tracking and short-circuit savings.
- **SSRF-Safe Auditor:** Blocks loopback, RFC1918 private subnets, link-local/cloud metadata IPs, IPv6 local addresses, and non-HTTP schemes before fetching live domains.
- **DNS Email Hygiene:** Real `MX`, `SPF` (RFC 7208 10-lookup counter), and `DMARC` policy verification via `node:dns/promises`.
- **Durable State Machine:** Persisted SQLite (`node:sqlite`, WAL mode) job queue with idempotency keys, token-bucket rate limiters, jittered exponential backoff, circuit breakers, dead-letter retries, and a global kill switch.
- **Compliance by Default:** GDPR, CAN-SPAM, and DPDP India tags, RFC 8058 unsubscribe tokens, suppression/DNC enforcement, GDPR erasure, CSV formula-injection neutralization, HMAC-SHA256 webhook signatures, and Safe Local Outbox Simulator (zero accidental live spam).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The SQLite database (`data/leadforge.db`) initializes and seeds automatically on first request with clearly tagged `demo_seed` records across all 10 categories and all 3 modes.

## Verification Commands

```bash
npm test          # Vitest unit & integration tests
npm run typecheck # TypeScript strict mode check
npm run lint      # ESLint check
npm run build     # Production Next.js build
```

## 5-Minute Internship Demo Script

1. **Command Center (`/`):** Highlight the 3-mode cards, 10-category chart, dual-meter credit tracker, waterfall savings, and circuit breaker health.
2. **Discovery Lab (`/discover`):** Switch between Manual (generate Boolean Dorks or click *Import 48-Lead Sample Dossier*), Semi-Auto (run a live `Hacker News` or `YC OSS` pull), and Autopilot Campaign Builder.
3. **Leads & Inspector (`/leads`):** Filter by Category/Mode/Priority, open any lead, inspect the **Explainable Verdict**, **Waterfall Receipt** (short-circuit savings), **Live Audit & DNS**, and **Outreach Studio**.
4. **HITL Queue (`/queue`):** Use keyboard shortcuts (`J`/`K`/`A`/`R`) to edit and approve a draft or reject with ICP feedback.
5. **Autopilot Engine (`/orchestrator`):** Click **Run Orchestrator Tick** to advance queued durable jobs and demonstrate the Global Kill Switch in the sidebar.
6. **Compliance & Outbox (`/compliance`):** Show the Safe Local Outbox messages, RFC 8058 unsubscribe tokens, HMAC-SHA256 webhook signature log, DNC suppression list, and masked BYOK API keys.
