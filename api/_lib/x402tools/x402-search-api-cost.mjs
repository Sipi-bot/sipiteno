// x402-search-api-cost: hosted search API spend analyzer (Algolia-style bill
// shock). Caching cuts billable search ops, overage pricing punishes the rest:
// verdict with the next move, returning add_cache / upgrade_plan / healthy.

const round0 = (n) => Math.round(n);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function searchApiCost(v) {
  const billable_ops = round0(v.search_ops_month * (1 - v.cacheable_pct / 100));
  const overage_ops = Math.max(0, billable_ops - v.included_ops);
  const overage_cost_usd = round2((overage_ops / 1000) * v.overage_per_1k_usd);
  const total_monthly_usd = round2(v.plan_price_usd + overage_cost_usd);
  const uncached_total_usd = round2(v.plan_price_usd + (v.search_ops_month / 1000) * v.overage_per_1k_usd);
  const cache_savings_usd = round2(uncached_total_usd - total_monthly_usd);
  const savings_pct = uncached_total_usd > 0 ? round1((cache_savings_usd / uncached_total_usd) * 100) : 0;
  let verdict;
  if (v.cacheable_pct < 30 && cache_savings_usd >= v.plan_price_usd * 0.1) verdict = "add_cache";
  else if (overage_cost_usd > v.plan_price_usd * 0.5) verdict = "upgrade_plan";
  else verdict = "healthy";
  const copy = {
    add_cache: {
      money_note: "search: most queries are repeat lookups your edge cache could serve - caching cuts billable ops before you pay another overage dollar",
      action: "add an edge/CDN cache for top queries and identical inputs, then re-run this tool with the realistic cacheable_pct to confirm the new bill",
    },
    upgrade_plan: {
      money_note: "search: overage costs more than half the plan itself - the tier includes too few ops for your traffic",
      action: "price the next tier up with more included ops, re-run this tool with that plan_price_usd and included_ops, and switch if total_monthly_usd drops",
    },
    healthy: {
      money_note: "search: plan headroom covers traffic and caching already pays for itself",
      action: "no action needed; re-run monthly or when traffic shifts",
    },
  };
  const headline = `${verdict}: ${billable_ops} billable of ${v.search_ops_month} ops, ${overage_ops} overage ops at ${total_monthly_usd} USD total, caching saves ${cache_savings_usd} USD (${savings_pct}%)`;
  return {
    billable_ops,
    overage_ops,
    overage_cost_usd,
    total_monthly_usd,
    cache_savings_usd,
    savings_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const searchApiCostTool = {
  slug: "x402-search-api-cost",
  path: "/api/x402/x402-search-api-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Search API Cost",
  tags: ["agent-tools", "saas-spend", "search"],
  description:
    "x402-search-api-cost: hosted search API spend analyzer (Algolia-style). Billable ops after caching, overage cost, total monthly bill and cache savings with a verdict, returning add_cache / upgrade_plan / healthy. Params: search_ops_month=, records_indexed=, plan_price_usd=, included_ops=, overage_per_1k_usd=, cacheable_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    search_ops_month: { description: "search operations per month, required" },
    records_indexed: { description: "records currently indexed, required" },
    plan_price_usd: { description: "base plan price USD per month, required" },
    included_ops: { description: "search ops included in the plan per month, required" },
    overage_per_1k_usd: { description: "overage price USD per 1,000 ops beyond included, required" },
    cacheable_pct: { description: "percent of queries servable from cache, 0-100, required" },
  },
  required: ["search_ops_month", "records_indexed", "plan_price_usd", "included_ops", "overage_per_1k_usd", "cacheable_pct"],
  exampleQuery: {
    search_ops_month: "500000",
    records_indexed: "200000",
    plan_price_usd: "49",
    included_ops: "100000",
    overage_per_1k_usd: "0.9",
    cacheable_pct: "15",
  },
  outputSchema: { type: "object", properties: { billable_ops: { type: "number" }, overage_ops: { type: "number" }, overage_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, cache_savings_usd: { type: "number" }, savings_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    billable_ops: 425000,
    overage_ops: 325000,
    overage_cost_usd: 292.5,
    total_monthly_usd: 341.5,
    cache_savings_usd: 157.5,
    savings_pct: 31.6,
    verdict: "add_cache",
    money_note: "search: most queries are repeat lookups your edge cache could serve - caching cuts billable ops before you pay another overage dollar",
    headline: "add_cache: 425000 billable of 500000 ops, 325000 overage ops at 341.5 USD total, caching saves 157.5 USD (31.6%)",
    action: "add an edge/CDN cache for top queries and identical inputs, then re-run this tool with the realistic cacheable_pct to confirm the new bill",
  },
  validate(q) {
    const search_ops_month = Number(q?.search_ops_month);
    if (!Number.isFinite(search_ops_month) || search_ops_month < 1) return { ok: false, error: "SEARCH_OPS_MONTH_INVALID (number >= 1)" };
    const records_indexed = Number(q?.records_indexed);
    if (!Number.isFinite(records_indexed) || records_indexed < 0) return { ok: false, error: "RECORDS_INDEXED_INVALID (number >= 0)" };
    const plan_price_usd = Number(q?.plan_price_usd);
    if (!Number.isFinite(plan_price_usd) || plan_price_usd < 0) return { ok: false, error: "PLAN_PRICE_USD_INVALID (number >= 0)" };
    const included_ops = Number(q?.included_ops);
    if (!Number.isFinite(included_ops) || included_ops < 0) return { ok: false, error: "INCLUDED_OPS_INVALID (number >= 0)" };
    const overage_per_1k_usd = Number(q?.overage_per_1k_usd);
    if (!Number.isFinite(overage_per_1k_usd) || overage_per_1k_usd < 0) return { ok: false, error: "OVERAGE_PER_1K_USD_INVALID (number >= 0)" };
    const cacheable_pct = Number(q?.cacheable_pct);
    if (!Number.isFinite(cacheable_pct) || cacheable_pct < 0 || cacheable_pct > 100) return { ok: false, error: "CACHEABLE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { search_ops_month, records_indexed, plan_price_usd, included_ops, overage_per_1k_usd, cacheable_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return searchApiCost(w.value);
  },
};

export default searchApiCostTool;
