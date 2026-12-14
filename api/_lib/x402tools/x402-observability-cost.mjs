// x402-observability-cost: Datadog-bill-shock analog for agentic economy - is
// the observability bill sane? Host plan cost + log ingest + custom metrics
// cardinality into one monthly number, with a trim_cardinality /
// negotiate_plan / bill_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

export function observabilityCost(v = {}) {
  const hosts_cost_usd = round2(v.hosts * v.host_plan_cost_usd);
  const logs_cost_usd = round2(v.log_gb * v.log_price_per_gb_usd);
  const metrics_cost_usd = round2((v.custom_metrics_count / 100) * v.metric_price_per_100_usd);
  const total_monthly_usd = round2(hosts_cost_usd + logs_cost_usd + metrics_cost_usd);
  const idle_waste_usd = round2(hosts_cost_usd * (v.idle_hosts_pct / 100));
  const cardinality_flags = (v.custom_metrics_count > 50000 ? 1 : 0) + (v.log_gb > 500 ? 1 : 0);
  let verdict;
  if (total_monthly_usd > 2000 && cardinality_flags >= 1) verdict = "trim_cardinality";
  else if (total_monthly_usd > 500) verdict = "negotiate_plan";
  else verdict = "bill_healthy";
  const copy = {
    trim_cardinality: {
      money_note: "observability bill: past 2,000 USD/month with cardinality flags on - most of that bill is custom metrics nobody queries, not insights",
      headline: `trim_cardinality: ${total_monthly_usd.toFixed(2)} USD/month with ${cardinality_flags} cardinality flag(s) - cut what nobody reads before you pay it again`,
      action: "drop or aggregate unused custom metrics and sample high-volume logs first; that is the fastest cut on the bill",
    },
    negotiate_plan: {
      money_note: "observability bill: over 500 USD/month without a cardinality blowup - you are paying list price for scale, not waste",
      headline: `negotiate_plan: ${total_monthly_usd.toFixed(2)} USD/month across ${v.hosts} hosts - volume pricing is on the table`,
      action: "take the exact monthly number to your vendor and negotiate committed-use or reserved pricing on the host plan",
    },
    bill_healthy: {
      money_note: "observability bill: under 500 USD/month and clean cardinality - the bill is not the problem, ignore it and ship",
      headline: `bill_healthy: ${total_monthly_usd.toFixed(2)} USD/month, no cardinality flags - observability is cheap at this scale`,
      action: "no action needed; re-check after any host count or log volume jump",
    },
  };
  return {
    hosts_cost_usd,
    logs_cost_usd,
    metrics_cost_usd,
    total_monthly_usd,
    idle_waste_usd,
    cardinality_flags,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const observabilityCostTool = {
  slug: "x402-observability-cost",
  path: "/api/x402/x402-observability-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Observability Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-observability-cost: is the observability bill sane? Sums host plan cost + log ingest + custom-metrics cardinality into one monthly USD number, flags cardinality blowups and idle host waste, returning trim_cardinality / negotiate_plan / bill_healthy. Params: hosts=, host_plan_cost_usd=, log_gb=, log_price_per_gb_usd= (all required), custom_metrics_count=, metric_price_per_100_usd=, idle_hosts_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    hosts: { description: "number of monitored hosts, required" },
    host_plan_cost_usd: { description: "per-host plan cost per month, required" },
    log_gb: { description: "log ingest per month in GB, required" },
    log_price_per_gb_usd: { description: "log ingest price per GB, required" },
    custom_metrics_count: { description: "active custom metrics count, default 0" },
    metric_price_per_100_usd: { description: "price per 100 custom metrics per month, default 0.45" },
    idle_hosts_pct: { description: "percent of hosts idle 0-90, default 0" },
  },
  required: ["hosts", "host_plan_cost_usd", "log_gb", "log_price_per_gb_usd"],
  exampleQuery: {
    hosts: "40",
    host_plan_cost_usd: "15",
    log_gb: "320",
    log_price_per_gb_usd: "0.10",
    custom_metrics_count: "65000",
    idle_hosts_pct: "25",
  },
  outputSchema: { type: "object", properties: { hosts_cost_usd: { type: "number" }, logs_cost_usd: { type: "number" }, metrics_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, idle_waste_usd: { type: "number" }, cardinality_flags: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "idle_waste_usd", "cardinality_flags"] },
  outputExample: {
    hosts_cost_usd: 600,
    logs_cost_usd: 32,
    metrics_cost_usd: 292.5,
    total_monthly_usd: 924.5,
    idle_waste_usd: 150,
    cardinality_flags: 1,
    verdict: "negotiate_plan",
    money_note: "observability bill: over 500 USD/month without a cardinality blowup - you are paying list price for scale, not waste",
    headline: "negotiate_plan: 924.50 USD/month across 40 hosts - volume pricing is on the table",
    action: "take the exact monthly number to your vendor and negotiate committed-use or reserved pricing on the host plan",
  },
  validate(q) {
    const hosts = Number(q?.hosts);
    if (!Number.isInteger(hosts) || hosts < 1) return { ok: false, error: "HOSTS_INVALID (integer >= 1)" };
    const host_plan_cost_usd = Number(q.host_plan_cost_usd);
    if (!Number.isFinite(host_plan_cost_usd) || host_plan_cost_usd <= 0) return { ok: false, error: "HOST_PLAN_COST_USD_INVALID (positive number)" };
    const log_gb = Number(q.log_gb);
    if (!Number.isFinite(log_gb) || log_gb < 0) return { ok: false, error: "LOG_GB_INVALID (number >= 0)" };
    const log_price_per_gb_usd = Number(q.log_price_per_gb_usd);
    if (!Number.isFinite(log_price_per_gb_usd) || log_price_per_gb_usd <= 0) return { ok: false, error: "LOG_PRICE_PER_GB_USD_INVALID (positive number)" };
    const custom_metrics_count = q.custom_metrics_count !== undefined && q.custom_metrics_count !== "" ? Number(q.custom_metrics_count) : 0;
    if (!Number.isInteger(custom_metrics_count) || custom_metrics_count < 0) return { ok: false, error: "CUSTOM_METRICS_COUNT_INVALID (integer >= 0)" };
    const metric_price_per_100_usd = q.metric_price_per_100_usd !== undefined && q.metric_price_per_100_usd !== "" ? Number(q.metric_price_per_100_usd) : 0.45;
    if (!Number.isFinite(metric_price_per_100_usd) || metric_price_per_100_usd <= 0) return { ok: false, error: "METRIC_PRICE_PER_100_USD_INVALID (positive number)" };
    const idle_hosts_pct = q.idle_hosts_pct !== undefined && q.idle_hosts_pct !== "" ? Number(q.idle_hosts_pct) : 0;
    if (!Number.isFinite(idle_hosts_pct) || idle_hosts_pct < 0 || idle_hosts_pct > 90) return { ok: false, error: "IDLE_HOSTS_PCT_INVALID (number 0-90)" };
    return { ok: true, value: { hosts, host_plan_cost_usd, log_gb, log_price_per_gb_usd, custom_metrics_count, metric_price_per_100_usd, idle_hosts_pct } };
  },
  async run(v) {
    return observabilityCost(v);
  },
};

export default observabilityCostTool;
