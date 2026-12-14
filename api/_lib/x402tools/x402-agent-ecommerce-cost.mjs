// x402-agent-ecommerce-cost: Shopify GMV-fee analog for agentic economy - what
// does the storefront really take per sale? GMV x payment fee plus app
// subscriptions, returning drop_dead_apps / negotiate_plan / shop_healthy
// verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function ecommerceCost(v) {
  const payment_fees_usd = round2(v.gmv_monthly_usd * (v.payment_fee_pct / 100));
  const platform_fee_usd = round2(v.gmv_monthly_usd * (v.platform_fee_pct / 100));
  const total_monthly_usd = round2(payment_fees_usd + platform_fee_usd + v.apps_monthly_usd);
  const orders = Math.max(1, Math.round(v.gmv_monthly_usd / v.aov_usd));
  const per_order_usd = round2(total_monthly_usd / orders);
  const app_share_usd = round2(v.apps_monthly_usd / total_monthly_usd * 100);
  let verdict;
  if (v.apps_monthly_usd > total_monthly_usd * 0.35) verdict = "drop_dead_apps";
  else if (orders < 100 && per_order_usd > 2) verdict = "negotiate_plan";
  else verdict = "shop_healthy";
  const copy = {
    drop_dead_apps: {
      money_note: "ecommerce: over a third of the store bill is app subscriptions - most fire on pages nobody visits",
      action: "audit the installed apps by last-fired date and delete every one that has not triggered in 30 days",
    },
    negotiate_plan: {
      money_note: "ecommerce: the flat platform fee dominates on a small order count - per-order costs beat volume pricing",
      action: "move to the cheaper plan tier and revisit when monthly orders pass one hundred",
    },
    shop_healthy: {
      money_note: "ecommerce: fee stack and app share are in a sane band",
      action: "no action needed; re-check after the next sales season",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${orders} orders (${per_order_usd.toFixed(2)} fees per order, apps are ${app_share_usd.toFixed(0)} percent of the bill)`;
  return {
    payment_fees_usd,
    platform_fee_usd,
    orders,
    per_order_usd,
    app_share_pct: app_share_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const ecommerceCostTool = {
  slug: "x402-agent-ecommerce-cost",
  path: "/api/x402/x402-agent-ecommerce-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Ecommerce Cost",
  tags: ["agent-tools", "commerce", "cost"],
  description:
    "x402-agent-ecommerce-cost: what does the storefront really take per sale? GMV x payment and platform fees plus app subscriptions, returning fee per order and drop_dead_apps / negotiate_plan / shop_healthy. Params: gmv_monthly_usd= (required), aov_usd=, payment_fee_pct=, platform_fee_pct=, apps_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    gmv_monthly_usd: { description: "gross merchandise volume per month, required" },
    aov_usd: { description: "average order value, default 60" },
    payment_fee_pct: { description: "payment processor percent 0-100, default 2.9" },
    platform_fee_pct: { description: "store platform percent 0-100, default 0.5" },
    apps_monthly_usd: { description: "app subscriptions per month, default 150" },
  },
  required: ["gmv_monthly_usd"],
  exampleQuery: {
    gmv_monthly_usd: "12000",
    aov_usd: "60",
    payment_fee_pct: "2.9",
    platform_fee_pct: "0.5",
    apps_monthly_usd: "350",
  },
  outputSchema: { type: "object", properties: { payment_fees_usd: { type: "number" }, platform_fee_usd: { type: "number" }, orders: { type: "number" }, per_order_usd: { type: "number" }, app_share_pct: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_order_usd"] },
  outputExample: {
    payment_fees_usd: 348,
    platform_fee_usd: 60,
    orders: 200,
    per_order_usd: 3.79,
    app_share_pct: 46.17,
    total_monthly_usd: 758,
    verdict: "drop_dead_apps",
    money_note: "ecommerce: over a third of the store bill is app subscriptions - most fire on pages nobody visits",
    headline: "drop_dead_apps: 758.00 USD/month across 200 orders (3.79 fees per order, apps are 46 percent of the bill)",
    action: "audit the installed apps by last-fired date and delete every one that has not triggered in 30 days",
  },
  validate(q) {
    const gmv_monthly_usd = Number(q?.gmv_monthly_usd);
    if (!Number.isFinite(gmv_monthly_usd) || gmv_monthly_usd <= 0) return { ok: false, error: "GMV_MONTHLY_USD_INVALID (positive number)" };
    const aov_usd = q.aov_usd !== undefined && q.aov_usd !== "" ? Number(q.aov_usd) : 60;
    if (!Number.isFinite(aov_usd) || aov_usd <= 0) return { ok: false, error: "AOV_USD_INVALID (positive number)" };
    const payment_fee_pct = q.payment_fee_pct !== undefined && q.payment_fee_pct !== "" ? Number(q.payment_fee_pct) : 2.9;
    if (!Number.isFinite(payment_fee_pct) || payment_fee_pct < 0 || payment_fee_pct > 100) return { ok: false, error: "PAYMENT_FEE_PCT_INVALID (number 0-100)" };
    const platform_fee_pct = q.platform_fee_pct !== undefined && q.platform_fee_pct !== "" ? Number(q.platform_fee_pct) : 0.5;
    if (!Number.isFinite(platform_fee_pct) || platform_fee_pct < 0 || platform_fee_pct > 100) return { ok: false, error: "PLATFORM_FEE_PCT_INVALID (number 0-100)" };
    const apps_monthly_usd = q.apps_monthly_usd !== undefined && q.apps_monthly_usd !== "" ? Number(q.apps_monthly_usd) : 150;
    if (!Number.isFinite(apps_monthly_usd) || apps_monthly_usd < 0) return { ok: false, error: "APPS_MONTHLY_USD_INVALID (number >= 0)" };
    return { ok: true, value: { gmv_monthly_usd, aov_usd, payment_fee_pct, platform_fee_pct, apps_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return ecommerceCost(w.value);
  },
};

export default ecommerceCostTool;
