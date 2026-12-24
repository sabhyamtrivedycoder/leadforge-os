export interface PlanDefinition {
  slug: "free" | "starter" | "pro";
  name: string;
  monthlyPriceUsd: number;
  leadLimit: number;
  tagline: string;
  features: string[];
  allowsAutopilot: boolean;
  allowsWebhooks: boolean;
  sortOrder: number;
  highlighted?: boolean;
}

export const PLANS: PlanDefinition[] = [
  {
    slug: "free",
    name: "Free",
    monthlyPriceUsd: 0,
    leadLimit: 10,
    tagline: "10 real leads free after login. No card required.",
    features: [
      "10 verified discovery or imported leads",
      "6-question ICP clarity brief",
      "All 10 industry categories",
      "Manual Workbench & Boolean Dorks",
      "Semi-Auto HITL approval queue",
      "Live website & DNS MX/SPF/DMARC audit",
      "CSV & JSONL export",
    ],
    allowsAutopilot: false,
    allowsWebhooks: false,
    sortOrder: 0,
  },
  {
    slug: "starter",
    name: "Starter",
    monthlyPriceUsd: 29,
    leadLimit: 250,
    tagline: "For solo founders, freelancers, and small agencies.",
    features: [
      "250 leads per month",
      "Everything in Free",
      "Full Autopilot state-machine pipeline",
      "Short-circuit waterfall receipts",
      "Multi-channel outreach drafts",
      "BYOK Hunter, Apollo & LLM adapters",
      "Suppression & compliance guards",
    ],
    allowsAutopilot: true,
    allowsWebhooks: false,
    sortOrder: 1,
    highlighted: true,
  },
  {
    slug: "pro",
    name: "Pro",
    monthlyPriceUsd: 79,
    leadLimit: 1500,
    tagline: "For high-volume outbound teams and agencies.",
    features: [
      "1,500 leads per month",
      "Everything in Starter",
      "HMAC-SHA256 outbound webhooks",
      "Unlimited campaigns & ICP profiles",
      "Priority rate limits & dead-letter retries",
      "Custom sending windows & daily caps",
      "Full GDPR / CAN-SPAM / DPDP audit log",
    ],
    allowsAutopilot: true,
    allowsWebhooks: true,
    sortOrder: 2,
  },
];

export const PLAN_MAP: Record<string, PlanDefinition> = Object.fromEntries(
  PLANS.map((p) => [p.slug, p])
);

export function getPlan(slug: string | null | undefined): PlanDefinition {
  if (slug && slug in PLAN_MAP) return PLAN_MAP[slug];
  return PLAN_MAP.free;
}

export type BillingInterval = "monthly" | "annual";
export type BillingCurrency = "USD" | "INR";

const USD_TO_INR_RATE = 84;

/**
 * Always compute checkout amounts strictly on the server from the plan catalog.
 * NEVER trust a price or leadLimit sent by the client.
 */
export function calculateServerOrderAmount(
  planSlug: string,
  interval: BillingInterval,
  currency: BillingCurrency
): {
  plan: PlanDefinition;
  months: number;
  discountPercent: number;
  amountCents: number;
  displayAmount: string;
} {
  const plan = getPlan(planSlug);
  const months = interval === "annual" ? 12 : 1;
  const discountPercent = interval === "annual" ? 20 : 0;
  const usdTotal = plan.monthlyPriceUsd * months * (1 - discountPercent / 100);
  const roundedUsd = Math.round(usdTotal * 100) / 100;

  if (currency === "INR") {
    const inrTotal = Math.round(roundedUsd * USD_TO_INR_RATE);
    return {
      plan,
      months,
      discountPercent,
      amountCents: inrTotal * 100,
      displayAmount: `INR ${inrTotal.toLocaleString("en-IN")}`,
    };
  }

  return {
    plan,
    months,
    discountPercent,
    amountCents: Math.round(roundedUsd * 100),
    displayAmount: `$${roundedUsd.toFixed(2)}`,
  };
}
