// x402-warehouse-scan-cost: Snowflake/BigQuery-bill-shock analog for agentic
// economy - what do agent queries cost to scan? Queries x avg GB scanned per
// month against per-TB pricing, with cache effects, returning
// restructure_queries / tune_cache / scan_healthy verdict.

const round = (n, p) => Math.round(n * 10 ** p) / 10 ** p;

function warehouseScanCost(v) {
  const gb_per_month = v.queries_per_day * v.avg_gb_per_query * v.days_per_month;
  const billed_gb = gb_per_month * (1 - v.cache_hit_pct / 100);
  const monthly_usd = round((billed_gb / 1000) * v.price_per_tb_usd, 2);
  const cost_per_query_usd = round((billed_gb / (v.queries_per_day * v.days_per_month)) * (v.price_per_tb_usd / 1000), 4);
  let verdict;
  if (monthly_usd > 1000) verdict = "restructure_queries";
  else if (monthly_usd > 100) verdict = "tune_cache";
  else verdict = "scan_healthy";
  const copy = {
    restructure_queries: {
      money_note: "warehouse: the scan bill passed four figures - agents are re-reading the same tables instead of narrowing columns and partitions",
      action: "add column projection and partition filters to the top queries; that is where most of the scanned GB hides",
    },
    tune_cache: {
      money_note: "warehouse: scan bill in the hundreds - real money, but cache misses are the cheap fix before any query surgery",
      action: "raise result-cache reuse and dedupe repeated agent lookups before touching query structure",
    },
    scan_healthy: {
      money_note: "warehouse: scan bill is pocket change at this volume - not worth engineering time",
      action: "no action needed; re-check after any agent rollout that multiplies query volume",
    },
  };
  const headline = `${verdict}: ${monthly_usd.toFixed(2)} USD/month scanning ${round(billed_gb, 0)} GB (${cost_per_query_usd.toFixed(4)} USD/query)`;
  return {
    gb_per_month: round(gb_per_month, 0),
    billed_gb: round(billed_gb, 0),
    monthly_usd,
    cost_per_query_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const warehouseScanCostTool = {
  slug: "x402-warehouse-scan-cost",
  path: "/api/x402/x402-warehouse-scan-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Warehouse Scan Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-warehouse-scan-cost: what do agent queries cost to scan? Multiplies queries x avg GB scanned x days against per-TB pricing, applies cache-hit discount, and returns monthly USD plus per-query cost with restructure_queries / tune_cache / scan_healthy. Params: queries_per_day=, avg_gb_per_query=, price_per_tb_usd= (required), days_per_month=, cache_hit_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    queries_per_day: { description: "agent queries per day, required" },
    avg_gb_per_query: { description: "average GB scanned per query, required" },
    price_per_tb_usd: { description: "price per TB scanned, required" },
    days_per_month: { description: "billing days per month, default 30" },
    cache_hit_pct: { description: "percent served from cache 0-100, default 0" },
  },
  required: ["queries_per_day", "avg_gb_per_query", "price_per_tb_usd"],
  exampleQuery: {
    queries_per_day: "1500",
    avg_gb_per_query: "2.4",
    price_per_tb_usd: "6.25",
    days_per_month: "30",
    cache_hit_pct: "20",
  },
  outputSchema: { type: "object", properties: { gb_per_month: { type: "number" }, billed_gb: { type: "number" }, monthly_usd: { type: "number" }, cost_per_query_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "monthly_usd", "billed_gb"] },
  outputExample: {
    gb_per_month: 108000,
    billed_gb: 86400,
    monthly_usd: 540,
    cost_per_query_usd: 0.012,
    verdict: "tune_cache",
    money_note: "warehouse: scan bill in the hundreds - real money, but cache misses are the cheap fix before any query surgery",
    headline: "tune_cache: 540.00 USD/month scanning 86400 GB (0.0120 USD/query)",
    action: "raise result-cache reuse and dedupe repeated agent lookups before touching query structure",
  },
  validate(q) {
    const queries_per_day = Number(q?.queries_per_day);
    if (!Number.isInteger(queries_per_day) || queries_per_day < 1) return { ok: false, error: "QUERIES_PER_DAY_INVALID (integer >= 1)" };
    const avg_gb_per_query = Number(q.avg_gb_per_query);
    if (!Number.isFinite(avg_gb_per_query) || avg_gb_per_query <= 0) return { ok: false, error: "AVG_GB_PER_QUERY_INVALID (positive number)" };
    const price_per_tb_usd = Number(q.price_per_tb_usd);
    if (!Number.isFinite(price_per_tb_usd) || price_per_tb_usd <= 0) return { ok: false, error: "PRICE_PER_TB_USD_INVALID (positive number)" };
    const days_per_month = q.days_per_month !== undefined && q.days_per_month !== "" ? Number(q.days_per_month) : 30;
    if (!Number.isInteger(days_per_month) || days_per_month < 1 || days_per_month > 31) return { ok: false, error: "DAYS_PER_MONTH_INVALID (integer 1-31)" };
    const cache_hit_pct = q.cache_hit_pct !== undefined && q.cache_hit_pct !== "" ? Number(q.cache_hit_pct) : 0;
    if (!Number.isFinite(cache_hit_pct) || cache_hit_pct < 0 || cache_hit_pct > 100) return { ok: false, error: "CACHE_HIT_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { queries_per_day, avg_gb_per_query, price_per_tb_usd, days_per_month, cache_hit_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return warehouseScanCost(w.value);
  },
};

export default warehouseScanCostTool;
