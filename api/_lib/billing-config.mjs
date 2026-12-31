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
  credits_49: {
    id: "credits_49",
    name: "All-Tools Credits Pack (5,000 calls)",
    price_usd: 49,
    credits: 5000,
    calls: 5000,
    billing_mode: "calls",
    millicents: null,
    months_valid: 12,
    price_env: "STRIPE_PRICE_CREDITS_49",
    price_fallback: "price_1Uss2lCwGoUDklRe89f1Hi3U",
    payment_link: "https://buy.stripe.com/00w9ASax5cRGfQW3jG0x22z",
    payment_link_id: "plink_1Uss2oCwGoUDklReIHW00bUa",
  },
};

export const KEY_PREFIX = "sipi_";
export const PUBLIC_ORIGIN = "https://sipiteno.com";
export const ALL_ACCESS_PRICE_FALLBACK = "price_1UqSAPCwGoUDklRe2uoA5JUH";
export const ALL_ACCESS_PAYMENT_LINK = "https://buy.stripe.com/3cI8wOeNlg3SfQW07u0x222";
export const CREDITS_49_PRICE_FALLBACK = "price_1Uss2lCwGoUDklRe89f1Hi3U";
export const CREDITS_49_PAYMENT_LINK = "https://buy.stripe.com/00w9ASax5cRGfQW3jG0x22z";
export const CREDITS_49_PAYMENT_LINK_ID = "plink_1Uss2oCwGoUDklReIHW00bUa";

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
    credits_49: String(env.STRIPE_PRICE_CREDITS_49 || "").trim() || CREDITS_49_PRICE_FALLBACK,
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
  if (id === "credits_49" || id === "credits-49" || id === "credits_5000" || id === "credits-5000" || id === "49" || id === "5000") return PREPAID_PACKS.credits_49;
  return null;
}

export function prepaidPackFromStripeSession(session, env = process.env) {
  if (!session || typeof session !== "object") return null;
  const fromMeta = prepaidPackById(session.metadata && session.metadata.plan);
  if (fromMeta) return fromMeta;
  const fromRef = prepaidPackById(session.client_reference_id);
  if (fromRef) return fromRef;
  const plink = typeof session.payment_link === "string"
    ? session.payment_link
    : (session.payment_link && session.payment_link.id) || "";
  if (plink && plink === CREDITS_49_PAYMENT_LINK_ID) return PREPAID_PACKS.credits_49;
  const s = stripeEnv(env);
  const priceId =
    (session.metadata && session.metadata.price_id) ||
    (session.line_items && session.line_items.data && session.line_items.data[0] && session.line_items.data[0].price && session.line_items.data[0].price.id) ||
    "";
  if (priceId) {
    if (priceId === s.credits_49 || priceId === CREDITS_49_PRICE_FALLBACK) return PREPAID_PACKS.credits_49;
    if (s.prepaid_29 && priceId === s.prepaid_29) return PREPAID_PACKS.prepaid_29;
    if (s.prepaid_10 && priceId === s.prepaid_10) return PREPAID_PACKS.prepaid_10;
  }
  return null;
}

export function prepaidPriceId(pack, env = process.env) {
  const s = stripeEnv(env);
  if (!pack) return "";
  if (pack.id === "credits_49") return s.credits_49;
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

export function isCallBalancePrepaidRecord(rec) {
  if (!rec) return false;
  return rec.plan_type === "prepaid_calls" || rec.plan === "credits_49";
}

export function isPrepaidRecord(rec) {
  if (!rec) return false;
  if (rec.plan_type === "prepaid" || rec.plan_type === "prepaid_calls") return true;
  return rec.plan === "prepaid_10" || rec.plan === "prepaid_29" || rec.plan === "credits_49";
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
