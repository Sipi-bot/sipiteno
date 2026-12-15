// x402-agent-database-cost: Neon/PlanetScale analog for agentic economy -
// what does the database bill waste on always-on dev branches? Compute hours
// x price plus storage, returning suspend_branches / downsize_compute /
// db_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function databaseCost(v) {
  const prod_cost_usd = round2(v.prod_compute_hours * v.compute_per_hour_usd);
  const branch_cost_usd = round2(v.branches_always_on * 730 * v.compute_per_hour_usd * 0.3);
  const storage_cost_usd = round2(v.storage_gb * 0.35);
  const total_monthly_usd = round2(prod_cost_usd + branch_cost_usd + storage_cost_usd);
  let verdict;
  if (v.branches_always_on > 5) verdict = "suspend_branches";
  else if (prod_cost_usd > storage_cost_usd * 10) verdict = "downsize_compute";
  else verdict = "db_healthy";
  const copy = {
    suspend_branches: {
      money_note: "database: dev branches left always-on bill 730 hours a month each for work that runs hours a week",
      action: "switch every non-prod branch to scale-to-zero and let CI start it only while a pipeline runs",
    },
    downsize_compute: {
      money_note: "database: compute dwarfs storage ten to one - the instance size was picked for a traffic spike that never came",
      action: "halve the prod compute and watch p95 for a week before sizing back up",
    },
    db_healthy: {
      money_note: "database: branches are pruned and compute matches real load",
      action: "no action needed; re-check after the next migration",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (prod compute ${prod_cost_usd.toFixed(2)}, ${v.branches_always_on} always-on branches ${branch_cost_usd.toFixed(2)})`;
  return {
    prod_cost_usd,
    branch_cost_usd,
    storage_cost_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const databaseCostTool = {
  slug: "x402-agent-database-cost",
  path: "/api/x402/x402-agent-database-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Database Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-database-cost: what does the database bill waste on always-on dev branches? Compute hours x price plus storage, returning suspend_branches / downsize_compute / db_healthy. Params: prod_compute_hours=, branches_always_on= (required), compute_per_hour_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    prod_compute_hours: { description: "prod compute hours per month, required" },
    branches_always_on: { description: "non-prod branches running 24/7, required" },
    compute_per_hour_usd: { description: "compute cost per hour USD, default 0.05" },
    storage_gb: { description: "storage in GB, default 50" },
  },
  required: ["prod_compute_hours", "branches_always_on"],
  exampleQuery: {
    prod_compute_hours: "730",
    branches_always_on: "8",
  },
  outputSchema: { type: "object", properties: { prod_cost_usd: { type: "number" }, branch_cost_usd: { type: "number" }, storage_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    prod_cost_usd: 36.5,
    branch_cost_usd: 87.6,
    storage_cost_usd: 17.5,
    total_monthly_usd: 141.6,
    verdict: "suspend_branches",
    money_note: "database: dev branches left always-on bill 730 hours a month each for work that runs hours a week",
    headline: "suspend_branches: 141.60 USD/month (prod compute 36.50, 8 always-on branches 87.60)",
    action: "switch every non-prod branch to scale-to-zero and let CI start it only while a pipeline runs",
  },
  validate(q) {
    const prod_compute_hours = Number(q?.prod_compute_hours);
    if (!Number.isFinite(prod_compute_hours) || prod_compute_hours < 0) return { ok: false, error: "PROD_COMPUTE_HOURS_INVALID (number >= 0)" };
    const branches_always_on = Number(q?.branches_always_on);
    if (!Number.isInteger(branches_always_on) || branches_always_on < 0) return { ok: false, error: "BRANCHES_ALWAYS_ON_INVALID (integer >= 0)" };
    const compute_per_hour_usd = q.compute_per_hour_usd !== undefined && q.compute_per_hour_usd !== "" ? Number(q.compute_per_hour_usd) : 0.05;
    if (!Number.isFinite(compute_per_hour_usd) || compute_per_hour_usd <= 0) return { ok: false, error: "COMPUTE_PER_HOUR_USD_INVALID (positive number)" };
    const storage_gb = q.storage_gb !== undefined && q.storage_gb !== "" ? Number(q.storage_gb) : 50;
    if (!Number.isFinite(storage_gb) || storage_gb < 0) return { ok: false, error: "STORAGE_GB_INVALID (number >= 0)" };
    return { ok: true, value: { prod_compute_hours, branches_always_on, compute_per_hour_usd, storage_gb } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return databaseCost(w.value);
  },
};

export default databaseCostTool;
