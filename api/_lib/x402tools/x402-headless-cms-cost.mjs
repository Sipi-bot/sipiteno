// x402-headless-cms-cost: is your headless CMS bill (Contentful/Sanity style)
// sane for what you actually publish? Seat + API overage + asset storage math
// with a verdict, returning downgrade_tier / cache_deliver / healthy.
// Thresholds (documented): stale content = publish_frequency_per_week <= 3
// (paying an agency-grade plan for brochure content); API overage >= 30% of
// the total bill => caching/delivery tier should carry the traffic instead.

const round2 = (n) => Math.round(n * 100) / 100;

function headlessCmsCost(v) {
  const seat_cost_usd = round2(v.content_editors * v.editor_seat_price_usd);
  const api_overage_usd = round2((Math.max(0, v.api_calls_month - v.included_api_calls) / 100000) * v.api_overage_per_100k_usd);
  const asset_cost_usd = round2(v.assets_gb * v.asset_overage_per_gb_usd);
  const total_monthly_usd = round2(v.plan_price_usd + seat_cost_usd + api_overage_usd + asset_cost_usd);
  const api_overage_share = total_monthly_usd > 0 ? api_overage_usd / total_monthly_usd : 0;

  let verdict;
  if (v.publish_frequency_per_week <= 3) verdict = "downgrade_tier";
  else if (api_overage_usd > 0 && api_overage_share >= 0.3) verdict = "cache_deliver";
  else verdict = "healthy";

  const copy = {
    downgrade_tier: {
      money_note: "cms: publishing " + v.publish_frequency_per_week + "x/week means you are paying an agency-grade plan for brochure content - seats and plan price dominate " + round2(((v.plan_price_usd + seat_cost_usd) / total_monthly_usd) * 100) + "% of the bill",
      action: "downgrade to the entry tier and re-check quarterly; move the difference into distribution, not tooling",
    },
    cache_deliver: {
      money_note: "cms: API overage is " + round2(api_overage_share * 100) + "% of your bill - delivery traffic is burning metered calls a CDN cache would absorb for free",
      action: "put a CDN or ISR-style cache in front of the content API and re-run this check after a month of cached traffic",
    },
    healthy: {
      money_note: "cms: seats, API and asset costs are proportionate to a " + v.publish_frequency_per_week + "x/week publishing cadence",
      action: "no action needed; re-run when headcount or traffic changes",
    },
  };
  const headline = `${verdict}: ${round2(v.plan_price_usd + seat_cost_usd)} USD plan+seats, ${api_overage_usd} USD API overage, ${asset_cost_usd} USD assets, ${total_monthly_usd} USD total monthly, ${v.publish_frequency_per_week} publishes/week`;
  return {
    seat_cost_usd,
    api_overage_usd,
    asset_cost_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const headlessCmsCostTool = {
  slug: "x402-headless-cms-cost",
  path: "/api/x402/x402-headless-cms-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Headless CMS Cost",
  tags: ["agent-tools", "saas-spend", "cms"],
  description:
    "x402-headless-cms-cost: is your Contentful/Sanity-style headless CMS bill sane for what you publish? Seat cost, API overage and asset storage with a verdict, returning downgrade_tier / cache_deliver / healthy. Params: content_editors=, editor_seat_price_usd=, api_calls_month=, included_api_calls=, api_overage_per_100k_usd=, assets_gb=, asset_overage_per_gb_usd=, plan_price_usd=, publish_frequency_per_week= (all required). Deterministic math, no account, $0.002 on Base.",
  params: {
    content_editors: { description: "number of editor seats you pay for, required" },
    editor_seat_price_usd: { description: "price per editor seat USD per month, required" },
    api_calls_month: { description: "content API calls delivered per month, required" },
    included_api_calls: { description: "API calls included in the plan per month, required" },
    api_overage_per_100k_usd: { description: "price per 100k API calls over the included quota USD, required" },
    assets_gb: { description: "asset storage used GB, required" },
    asset_overage_per_gb_usd: { description: "asset storage price per GB USD, required" },
    plan_price_usd: { description: "base plan price USD per month, required" },
    publish_frequency_per_week: { description: "publishes per week, required; 3 or less flags stale brochure content" },
  },
  required: ["content_editors", "editor_seat_price_usd", "api_calls_month", "included_api_calls", "api_overage_per_100k_usd", "assets_gb", "asset_overage_per_gb_usd", "plan_price_usd", "publish_frequency_per_week"],
  exampleQuery: {
    content_editors: "6",
    editor_seat_price_usd: "45",
    api_calls_month: "250000",
    included_api_calls: "100000",
    api_overage_per_100k_usd: "15",
    assets_gb: "80",
    asset_overage_per_gb_usd: "0.5",
    plan_price_usd: "499",
    publish_frequency_per_week: "2",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, api_overage_usd: { type: "number" }, asset_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    seat_cost_usd: 270,
    api_overage_usd: 22.5,
    asset_cost_usd: 40,
    total_monthly_usd: 831.5,
    verdict: "downgrade_tier",
    money_note: "cms: publishing 2x/week means you are paying an agency-grade plan for brochure content - seats and plan price dominate 92.48% of the bill",
    headline: "downgrade_tier: 769 USD plan+seats, 22.5 USD API overage, 40 USD assets, 831.5 USD total monthly, 2 publishes/week",
    action: "downgrade to the entry tier and re-check quarterly; move the difference into distribution, not tooling",
  },
  validate(q) {
    const num = (key, min) => {
      const n = Number(q?.[key]);
      if (!Number.isFinite(n) || n < min) return { ok: false, error: key.toUpperCase() + "_INVALID (number >= " + min + ")" };
      return { ok: true, n };
    };
    const checks = [
      num("content_editors", 1),
      num("editor_seat_price_usd", 0),
      num("api_calls_month", 0),
      num("included_api_calls", 0),
      num("api_overage_per_100k_usd", 0),
      num("assets_gb", 0),
      num("asset_overage_per_gb_usd", 0),
      num("plan_price_usd", 0),
      num("publish_frequency_per_week", 0),
    ];
    for (const c of checks) if (!c.ok) return c;
    const [content_editors, editor_seat_price_usd, api_calls_month, included_api_calls, api_overage_per_100k_usd, assets_gb, asset_overage_per_gb_usd, plan_price_usd, publish_frequency_per_week] = checks.map((c) => c.n);
    if (!Number.isInteger(content_editors)) return { ok: false, error: "CONTENT_EDITORS_INVALID (integer >= 1)" };
    if (!Number.isInteger(publish_frequency_per_week)) return { ok: false, error: "PUBLISH_FREQUENCY_PER_WEEK_INVALID (integer >= 0)" };
    return { ok: true, value: { content_editors, editor_seat_price_usd, api_calls_month, included_api_calls, api_overage_per_100k_usd, assets_gb, asset_overage_per_gb_usd, plan_price_usd, publish_frequency_per_week } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return headlessCmsCost(w.value);
  },
};

export default headlessCmsCostTool;
