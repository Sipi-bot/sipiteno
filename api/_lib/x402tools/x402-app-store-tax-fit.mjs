// x402-app-store-tax-fit: before an agent advising a subscription app ships a
// web-checkout migration to dodge the Apple/Google 30% store cut, price the
// whole month both ways. The store takes 30% (default); web checkout takes a
// payments fee (default 2.9%) but costs a one-time migration and usually a
// churn spike when subscribers must re-enter cards. One call answers "which
// side of the line this app is on": migrate_web / hybrid_checkout /
// stay_on_store. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function appStoreVerdict(payback_months, churn_risk_mrr, monthly_saving) {
  if (!(monthly_saving > 0)) return "stay_on_store";
  const paybackOk = payback_months !== null && payback_months < 9;
  const churnOk = churn_risk_mrr < monthly_saving * 3;
  if (paybackOk && churnOk) return "migrate_web";
  if (paybackOk || churnOk) return "hybrid_checkout";
  return "stay_on_store";
}

export function appStoreTaxFit({ app_subscribers, monthly_price_usd, store_cut_pct, migration_cost_usd, web_checkout_fee_pct, subscription_churn_monthly_pct } = {}) {
  const subs = Number(app_subscribers);
  const price = Number(monthly_price_usd) || 15;
  const storeCut = Number(store_cut_pct) || 30;
  const migration = Number(migration_cost_usd) || 0;
  const webFee = Number(web_checkout_fee_pct) || 0;
  const churnPct = Number(subscription_churn_monthly_pct) || 0;

  const mrr = r2(subs * price);
  const store_take_monthly = r2((mrr * storeCut) / 100);
  const web_take_monthly = r2((mrr * webFee) / 100);
  const monthly_saving = r2(store_take_monthly - web_take_monthly);
  const payback_months = monthly_saving > 0 ? r2(migration / monthly_saving) : null;
  const churn_spike_risk_mrr = r2(((subs * churnPct) / 100) * price);
  const verdict = appStoreVerdict(payback_months, churn_spike_risk_mrr, monthly_saving);

  const copy = {
    migrate_web: {
      money_note: "app store tax fit: web checkout takes a fraction of the store cut - payback lands under 9 months and the one-time churn spike eats under 3 months of savings, so the migration pays for itself",
      headline: `migrate_web: ${subs} subscribers at ${price.toFixed(2)} USD are ${mrr.toFixed(2)} USD MRR - store take ${store_take_monthly.toFixed(2)} USD/mo vs web take ${web_take_monthly.toFixed(2)} USD/mo - saving ${monthly_saving.toFixed(2)} USD/mo, payback ${payback_months} months, churn spike risk ${churn_spike_risk_mrr.toFixed(2)} USD MRR`,
      action: "ship the web checkout migration this quarter; re-run with your real churn cohort number after launch to confirm the spike stayed under the guard",
    },
    hybrid_checkout: {
      money_note: "app store tax fit: one gate holds and one fails - either payback stretches past 9 months or the churn spike rivals the savings - so keep both checkouts while the picture resolves",
      headline: `hybrid_checkout: ${subs} subscribers at ${price.toFixed(2)} USD are ${mrr.toFixed(2)} USD MRR - store take ${store_take_monthly.toFixed(2)} USD/mo vs web take ${web_take_monthly.toFixed(2)} USD/mo - saving ${monthly_saving.toFixed(2)} USD/mo, payback ${payback_months} months, churn spike risk ${churn_spike_risk_mrr.toFixed(2)} USD MRR`,
      action: "run web checkout as an option alongside the store for one cohort first; re-run once you can measure real churn on that cohort",
    },
    stay_on_store: {
      money_note: "app store tax fit: web checkout savings cannot cover the migration inside 9 months or the churn spike dwarfs them - the store cut is the cheaper contract at this scale",
      headline: `stay_on_store: ${subs} subscribers at ${price.toFixed(2)} USD are ${mrr.toFixed(2)} USD MRR - store take ${store_take_monthly.toFixed(2)} USD/mo vs web take ${web_take_monthly.toFixed(2)} USD/mo - saving ${monthly_saving.toFixed(2)} USD/mo, payback ${payback_months === null ? "n/a" : payback_months} months, churn spike risk ${churn_spike_risk_mrr.toFixed(2)} USD MRR`,
      action: "stay on store checkout and revisit if subscriber count, price or the migration quote changes materially; re-run with updated numbers",
    },
  };

  return {
    mrr,
    store_take_monthly,
    web_take_monthly,
    monthly_saving,
    payback_months,
    churn_spike_risk_mrr,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const appStoreTaxFitTool = {
  slug: "x402-app-store-tax-fit",
  path: "/api/x402/x402-app-store-tax-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno App Store Tax Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-app-store-tax-fit prices the Apple/Google 30% store cut vs migrating a subscription app's checkout to the web: store_take_monthly, web_take_monthly, monthly_saving, payback_months, churn_spike_risk_mrr, verdict migrate_web / hybrid_checkout / stay_on_store. Pure math, no network. $0.002 on Base. Params: app_subscribers= (required), monthly_price_usd=, store_cut_pct=, migration_cost_usd=, web_checkout_fee_pct=, subscription_churn_monthly_pct=.",
  params: {
    app_subscribers: { description: "active paying subscribers, required, integer >= 1" },
    monthly_price_usd: { description: "subscription price per month in USD, default 15" },
    store_cut_pct: { description: "app store commission percent, default 30" },
    migration_cost_usd: { description: "one-time cost of building/migrating web checkout in USD, default 6000" },
    web_checkout_fee_pct: { description: "web payments processing fee percent, default 2.9" },
    subscription_churn_monthly_pct: { description: "expected one-time churn spike percent from checkout migration, default 5" },
  },
  required: ["app_subscribers"],
  exampleQuery: {
    app_subscribers: "900",
    monthly_price_usd: "15",
    store_cut_pct: "30",
    migration_cost_usd: "6000",
    web_checkout_fee_pct: "2.9",
    subscription_churn_monthly_pct: "5",
  },
  outputSchema: {
    type: "object",
    properties: {
      mrr: { type: "number" },
      store_take_monthly: { type: "number" },
      web_take_monthly: { type: "number" },
      monthly_saving: { type: "number" },
      payback_months: { type: ["number", "null"] },
      churn_spike_risk_mrr: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["mrr", "store_take_monthly", "web_take_monthly", "monthly_saving", "payback_months", "churn_spike_risk_mrr", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "mrr": 13500,
      "store_take_monthly": 4050,
      "web_take_monthly": 391.5,
      "monthly_saving": 3658.5,
      "payback_months": 1.64,
      "churn_spike_risk_mrr": 675,
      "verdict": "migrate_web",
      "money_note": "app store tax fit: web checkout takes a fraction of the store cut - payback lands under 9 months and the one-time churn spike eats under 3 months of savings, so the migration pays for itself",
      "headline": "migrate_web: 900 subscribers at 15.00 USD are 13500.00 USD MRR - store take 4050.00 USD/mo vs web take 391.50 USD/mo - saving 3658.50 USD/mo, payback 1.64 months, churn spike risk 675.00 USD MRR",
      "action": "ship the web checkout migration this quarter; re-run with your real churn cohort number after launch to confirm the spike stayed under the guard"
    },
  validate(q) {
    if (q?.app_subscribers === undefined || String(q.app_subscribers).trim() === "") return { ok: false, error: "APP_SUBSCRIBERS_REQUIRED" };
    const subs = Number(q.app_subscribers);
    if (!Number.isInteger(subs) || subs < 1) return { ok: false, error: "APP_SUBSCRIBERS_INVALID (INTEGER >= 1)" };
    const priceRaw = q.monthly_price_usd;
    if (priceRaw !== undefined && String(priceRaw).trim() !== "") {
      const price = Number(priceRaw);
      if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    }
    const storeRaw = q.store_cut_pct;
    if (storeRaw !== undefined && String(storeRaw).trim() !== "") {
      const store = Number(storeRaw);
      if (!Number.isFinite(store) || store <= 0 || store >= 100) return { ok: false, error: "STORE_CUT_PCT_INVALID (PERCENT BETWEEN 0 AND 100)" };
    }
    const migrationRaw = q.migration_cost_usd;
    if (migrationRaw !== undefined && String(migrationRaw).trim() !== "") {
      const migration = Number(migrationRaw);
      if (!Number.isFinite(migration) || migration < 0) return { ok: false, error: "MIGRATION_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const webRaw = q.web_checkout_fee_pct;
    if (webRaw !== undefined && String(webRaw).trim() !== "") {
      const web = Number(webRaw);
      if (!Number.isFinite(web) || web < 0 || web >= 100) return { ok: false, error: "WEB_CHECKOUT_FEE_PCT_INVALID (PERCENT BETWEEN 0 AND 100)" };
    }
    const churnRaw = q.subscription_churn_monthly_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn >= 100) return { ok: false, error: "SUBSCRIPTION_CHURN_MONTHLY_PCT_INVALID (PERCENT BETWEEN 0 AND 100)" };
    }
    return { ok: true, value: {
      app_subscribers: subs,
      monthly_price_usd: priceRaw === undefined || String(priceRaw).trim() === "" ? 15 : Number(priceRaw),
      store_cut_pct: storeRaw === undefined || String(storeRaw).trim() === "" ? 30 : Number(storeRaw),
      migration_cost_usd: migrationRaw === undefined || String(migrationRaw).trim() === "" ? 6000 : Number(migrationRaw),
      web_checkout_fee_pct: webRaw === undefined || String(webRaw).trim() === "" ? 2.9 : Number(webRaw),
      subscription_churn_monthly_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 5 : Number(churnRaw),
    } };
  },
  async run(v) {
    return appStoreTaxFit(v);
  },
};

export default appStoreTaxFitTool;
