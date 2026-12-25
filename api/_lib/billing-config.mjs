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
  all_access_annual: {
    id: "all_access_annual",
    name: "All-Access",
    price_usd: 490,
    interval: "year",
    quota: 15000,
    audit_log_export: true,
    price_env: "STRIPE_PRICE_ALL_ACCESS_ANNUAL",
    price_fallback: "price_1UqSAPCwGoUDklRe2uoA5JUH",
    payment_link: "https://buy.stripe.com/3cI8wOeNlg3SfQW07u0x222",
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

export const PREPAID_PACKS = {
  prepaid_10: {
    id: "prepaid_10",
    name: "Prepaid $10",
    price_usd: 10,
    credits: 500,
    millicents: 10000,
    months_valid: 12,
    price_env: "STRIPE_PRICE_PREPAID_10",
  },
  prepaid_29: {
    id: "prepaid_29",
    name: "Prepaid $29",
    price_usd: 29,
    credits: 2000,
    millicents: 29000,
    months_valid: 12,
    price_env: "STRIPE_PRICE_PREPAID_29",
  },
};

export const KEY_PREFIX = "sipi_";
export const PUBLIC_ORIGIN = "https://sipiteno.com";
export const ALL_ACCESS_PRICE_FALLBACK = "price_1UqSAPCwGoUDklRe2uoA5JUH";
export const ALL_ACCESS_PAYMENT_LINK = "https://buy.stripe.com/3cI8wOeNlg3SfQW07u0x222";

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
    all_access_annual: String(env.STRIPE_PRICE_ALL_ACCESS_ANNUAL || "").trim() || ALL_ACCESS_PRICE_FALLBACK,
    prepaid_10: String(env.STRIPE_PRICE_PREPAID_10 || "").trim(),
    prepaid_29: String(env.STRIPE_PRICE_PREPAID_29 || "").trim(),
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
  if (id === "starter" || id === "pro" || id === "partner" || id === "all_access_annual") return CARD_PLANS[id];
  return null;
}

export function isProLevelPlan(planId) {
  const id = String(planId || "");
  return id === "pro" || id === "all_access_annual";
}

export function allAccessCheckoutConfigured(env = process.env) {
  const s = stripeEnv(env);
  return Boolean(s.secret && s.all_access_annual);
}

export function prepaidPackById(plan) {
  const id = String(plan || "").toLowerCase();
  if (id === "prepaid_10" || id === "prepaid-10" || id === "10") return PREPAID_PACKS.prepaid_10;
  if (id === "prepaid_29" || id === "prepaid-29" || id === "29") return PREPAID_PACKS.prepaid_29;
  return null;
}

export function prepaidPriceId(pack, env = process.env) {
  const s = stripeEnv(env);
  if (!pack) return "";
  return pack.id === "prepaid_29" ? s.prepaid_29 : s.prepaid_10;
}

export function prepaidCheckoutConfigured(pack, env = process.env) {
  return Boolean(stripeEnv(env).secret && prepaidPriceId(pack, env));
}

export function priceMillicents(tool) {
  const atomic = Number(tool && tool.priceAtomic);
  if (!Number.isFinite(atomic) || atomic <= 0) return 0;
  return Math.max(1, Math.round(atomic / 1000));
}

export function isPrepaidRecord(rec) {
  if (!rec) return false;
  if (rec.plan_type === "prepaid") return true;
  return rec.plan === "prepaid_10" || rec.plan === "prepaid_29";
}

export function planFromPriceId(priceId, env = process.env) {
  const s = stripeEnv(env);
  const id = String(priceId || "");
  if (id && id === s.starter) return CARD_PLANS.starter;
  if (id && id === s.pro) return CARD_PLANS.pro;
  if (id && (id === s.all_access_annual || id === ALL_ACCESS_PRICE_FALLBACK)) return CARD_PLANS.all_access_annual;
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
      {
        id: "all_access_annual",
        price_usd: CARD_PLANS.all_access_annual.price_usd,
        interval: "year",
        quota: CARD_PLANS.all_access_annual.quota,
        audit_log_export: true,
        checkout_url: PUBLIC_ORIGIN + "/api/billing/checkout?plan=all_access_annual",
        payment_link: ALL_ACCESS_PAYMENT_LINK,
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
