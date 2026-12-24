// Card-rail config for compliance APIs. Add a slug here to accept sipi_ API keys
// on that paid route. x402 / MPP behaviour is unchanged for every tool.
export const CARD_COMPLIANCE_SLUGS = [
  "sanctions-screen",
  "vat-check",
  "vendor-legal-audit",
  "iban-check",
  "injection-screen",
  "package-guard",
  "eori-check",
  "fatca-giin-check",
  "security-txt-audit",
  "domain-trust",
];

export const CARD_PLANS = {
  starter: {
    id: "starter",
    name: "Starter",
    price_usd: 29,
    interval: "month",
    quota: 2500,
    audit_log_export: false,
    price_env: "STRIPE_PRICE_STARTER",
  },
  pro: {
    id: "pro",
    name: "Pro",
    price_usd: 99,
    interval: "month",
    quota: 15000,
    audit_log_export: true,
    price_env: "STRIPE_PRICE_PRO",
  },
  partner: {
    id: "partner",
    name: "Partner",
    price_usd: 0,
    interval: "month",
    quota: 1_000_000_000,
    audit_log_export: false,
    price_env: null,
  },
};

export const KEY_PREFIX = "sipi_";
export const PUBLIC_ORIGIN = "https://sipiteno.com";

const CARD_SLUG_SET = new Set(CARD_COMPLIANCE_SLUGS);

export function isCardComplianceSlug(slug) {
  return CARD_SLUG_SET.has(String(slug || ""));
}

export function stripeEnv(env = process.env) {
  return {
    secret: String(env.STRIPE_SECRET_KEY || "").trim(),
    webhook: String(env.STRIPE_WEBHOOK_SECRET || "").trim(),
    starter: String(env.STRIPE_PRICE_STARTER || "").trim(),
    pro: String(env.STRIPE_PRICE_PRO || "").trim(),
  };
}

export function missingStripeVars(env = process.env, { webhook = false } = {}) {
  const s = stripeEnv(env);
  const missing = [];
  if (!s.secret) missing.push("STRIPE_SECRET_KEY");
  if (!s.starter) missing.push("STRIPE_PRICE_STARTER");
  if (!s.pro) missing.push("STRIPE_PRICE_PRO");
  if (webhook && !s.webhook) missing.push("STRIPE_WEBHOOK_SECRET");
  return missing;
}

export function stripeCheckoutConfigured(env = process.env) {
  return missingStripeVars(env).length === 0;
}

export function stripeWebhookConfigured(env = process.env) {
  return missingStripeVars(env, { webhook: true }).length === 0;
}

export function planById(plan) {
  const id = String(plan || "").toLowerCase();
  if (id === "starter" || id === "pro" || id === "partner") return CARD_PLANS[id];
  return null;
}

export function planFromPriceId(priceId, env = process.env) {
  const s = stripeEnv(env);
  const id = String(priceId || "");
  if (id && id === s.starter) return CARD_PLANS.starter;
  if (id && id === s.pro) return CARD_PLANS.pro;
  return null;
}

export function cardHint(env = process.env) {
  return {
    checkout_url: PUBLIC_ORIGIN + "/api/billing/checkout",
    plans: [
      {
        id: "starter",
        price_usd: CARD_PLANS.starter.price_usd,
        interval: "month",
        quota: CARD_PLANS.starter.quota,
        checkout_url: PUBLIC_ORIGIN + "/api/billing/checkout?plan=starter",
      },
      {
        id: "pro",
        price_usd: CARD_PLANS.pro.price_usd,
        interval: "month",
        quota: CARD_PLANS.pro.quota,
        audit_log_export: true,
        checkout_url: PUBLIC_ORIGIN + "/api/billing/checkout?plan=pro",
      },
    ],
    auth: "Authorization: Bearer sipi_...",
    note: "Optional card subscription for this compliance endpoint. Pay-per-call x402 and MPP stay available.",
  };
}

export function billingUnavailable(missing) {
  return {
    error: "billing_not_configured",
    missing: missing || [],
    note: "Card billing is off until Stripe env vars are set. Paid routes keep the existing x402/MPP 402 flow.",
  };
}
