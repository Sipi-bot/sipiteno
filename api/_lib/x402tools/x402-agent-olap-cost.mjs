// x402-agent-olap-cost: Snowflake/BigQuery-credits-bill-shock analog for
// agentic economy - what does the agent's analytics warehouse cost per query?
// Queries x credits x credit price plus idle-warehouse burn, returning
// kill_idle_warehouse / cluster_downsize / warehouse_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function olapCost(v) {
  const compute_cost_usd = round2(v.queries_per_month * v.credits_per_query * v.credit_price_usd);
  const idle_waste_usd = round2(compute_cost_usd * (v.idle_pct / 100));
  const total_monthly_usd = round2(compute_cost_usd + idle_waste_usd);
  const per_query_usd = round2(total_monthly_usd / v.queries_per_month);
  let verdict;
  if (v.idle_pct >= 30) verdict = "kill_idle_warehouse";
  else if (per_query_usd > 0.5) verdict = "cluster_downsize";
  else verdict = "warehouse_healthy";
  const copy = {
    kill_idle_warehouse: {
      money_note: "olap: a third or more of compute burns while the warehouse sits idle between queries",
      action: "set auto-suspend to 60 seconds and enable result caching so idle hours stop billing",
    },
    cluster_downsize: {
      money_note: "olap: each query costs more than 50 cents - the warehouse runs bigger than the workload needs",
      action: "downsize the warehouse one tier and set auto-suspend to 60 seconds before re-baselining costs",
    },
    warehouse_healthy: {
      money_note: "olap: cost per query and idle burn are under control",
      action: "no action needed; re-check when query volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.queries_per_month} queries (${per_query_usd.toFixed(2)} USD/query, ${idle_waste_usd.toFixed(2)} burned while idle)`;
  return {
    compute_cost_usd,
    idle_waste_usd,
    total_monthly_usd,
    per_query_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const olapCostTool = {
  slug: "x402-agent-olap-cost",
  path: "/api/x402/x402-agent-olap-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent OLAP Cost",
  tags: ["agent-tools", "analytics", "cost"],
  description:
    "x402-agent-olap-cost: what does the analytics warehouse cost per query? Queries x credits x credit price plus idle-warehouse burn, returning cost per query and kill_idle_warehouse / cluster_downsize / warehouse_healthy. Params: queries_per_month= (required), credits_per_query=, credit_price_usd=, idle_pct=. Deterministic math, no warehouse account, $0.002 on Base.",
  params: {
    queries_per_month: { description: "queries per month, required" },
    credits_per_query: { description: "warehouse credits per query, default 0.5" },
    credit_price_usd: { description: "price per credit, default 2.3" },
    idle_pct: { description: "percent of compute burned while idle 0-100, default 20" },
  },
  required: ["queries_per_month"],
  exampleQuery: {
    queries_per_month: "100000",
    credits_per_query: "0.5",
    credit_price_usd: "2.3",
    idle_pct: "20",
  },
  outputSchema: { type: "object", properties: { compute_cost_usd: { type: "number" }, idle_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_query_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_query_usd"] },
  outputExample: {
    compute_cost_usd: 115000,
    idle_waste_usd: 23000,
    total_monthly_usd: 138000,
    per_query_usd: 1.38,
    verdict: "cluster_downsize",
    money_note: "olap: each query costs more than 50 cents - the warehouse runs bigger than the workload needs",
    headline: "cluster_downsize: 138000.00 USD/month across 100000 queries (1.38 USD/query, 23000.00 burned while idle)",
    action: "downsize the warehouse one tier and set auto-suspend to 60 seconds before re-baselining costs",
  },
  validate(q) {
    const queries_per_month = Number(q?.queries_per_month);
    if (!Number.isInteger(queries_per_month) || queries_per_month < 1) return { ok: false, error: "QUERIES_PER_MONTH_INVALID (integer >= 1)" };
    const credits_per_query = q.credits_per_query !== undefined && q.credits_per_query !== "" ? Number(q.credits_per_query) : 0.5;
    if (!Number.isFinite(credits_per_query) || credits_per_query <= 0) return { ok: false, error: "CREDITS_PER_QUERY_INVALID (positive number)" };
    const credit_price_usd = q.credit_price_usd !== undefined && q.credit_price_usd !== "" ? Number(q.credit_price_usd) : 2.3;
    if (!Number.isFinite(credit_price_usd) || credit_price_usd <= 0) return { ok: false, error: "CREDIT_PRICE_USD_INVALID (positive number)" };
    const idle_pct = q.idle_pct !== undefined && q.idle_pct !== "" ? Number(q.idle_pct) : 20;
    if (!Number.isFinite(idle_pct) || idle_pct < 0 || idle_pct > 100) return { ok: false, error: "IDLE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { queries_per_month, credits_per_query, credit_price_usd, idle_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return olapCost(w.value);
  },
};

export default olapCostTool;
