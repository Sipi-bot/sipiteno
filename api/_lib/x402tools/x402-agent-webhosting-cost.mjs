// x402-agent-webhosting-cost: hosting-tier bill analog for agentic economy -
// how much headroom does the hosting plan really use? Monthly bill split by
// sites with CPU utilization, returning downgrade_tier / upgrade_tier /
// hosting_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function webhostingCost(v) {
  const total_monthly_usd = v.plan_monthly_usd;
  const per_site_usd = round2(total_monthly_usd / v.sites);
  const headroom_pct = 100 - v.cpu_used_pct;
  let verdict;
  if (v.cpu_used_pct >= 80) verdict = "upgrade_tier";
  else if (v.cpu_used_pct < 25) verdict = "downgrade_tier";
  else verdict = "hosting_healthy";
  const copy = {
    downgrade_tier: {
      money_note: "hosting: the plan idles under a quarter CPU - tiers of headroom nobody uses",
      action: "downgrade one tier and set an alert at seventy percent CPU so the next bump is measured",
    },
    upgrade_tier: {
      money_note: "hosting: CPU runs past eighty percent - one traffic spike away from paying in downtime",
      action: "upgrade before renewal and move static assets to the CDN to flatten the peak",
    },
    hosting_healthy: {
      money_note: "hosting: utilization and tier fit are in a sane band",
      action: "no action needed; re-check when traffic patterns change",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.sites} sites (${per_site_usd.toFixed(2)} per site, CPU at ${v.cpu_used_pct} percent with ${headroom_pct} percent headroom)`;
  return {
    total_monthly_usd,
    per_site_usd,
    headroom_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const webhostingCostTool = {
  slug: "x402-agent-webhosting-cost",
  path: "/api/x402/x402-agent-webhosting-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Webhosting Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-webhosting-cost: how much headroom does the hosting plan really use? Monthly bill split by sites with CPU utilization, returning cost per site and downgrade_tier / upgrade_tier / hosting_healthy. Params: sites= (required), plan_monthly_usd=, cpu_used_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    sites: { description: "sites hosted on the plan, required" },
    plan_monthly_usd: { description: "monthly hosting bill, default 30" },
    cpu_used_pct: { description: "average CPU utilization 0-100, default 15" },
  },
  required: ["sites"],
  exampleQuery: { sites: "5", plan_monthly_usd: "30", cpu_used_pct: "15" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, per_site_usd: { type: "number" }, headroom_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "per_site_usd", "headroom_pct"] },
  outputExample: {
    total_monthly_usd: 30,
    per_site_usd: 6,
    headroom_pct: 85,
    verdict: "downgrade_tier",
    money_note: "hosting: the plan idles under a quarter CPU - tiers of headroom nobody uses",
    headline: "downgrade_tier: 30.00 USD/month across 5 sites (6.00 per site, CPU at 15 percent with 85 percent headroom)",
    action: "downgrade one tier and set an alert at seventy percent CPU so the next bump is measured",
  },
  validate(q) {
    const sites = Number(q?.sites);
    if (!Number.isInteger(sites) || sites < 1) return { ok: false, error: "SITES_INVALID (integer >= 1)" };
    const plan_monthly_usd = q.plan_monthly_usd !== undefined && q.plan_monthly_usd !== "" ? Number(q.plan_monthly_usd) : 30;
    if (!Number.isFinite(plan_monthly_usd) || plan_monthly_usd <= 0) return { ok: false, error: "PLAN_MONTHLY_USD_INVALID (positive number)" };
    const cpu_used_pct = q.cpu_used_pct !== undefined && q.cpu_used_pct !== "" ? Number(q.cpu_used_pct) : 15;
    if (!Number.isFinite(cpu_used_pct) || cpu_used_pct < 0 || cpu_used_pct > 100) return { ok: false, error: "CPU_USED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { sites, plan_monthly_usd, cpu_used_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return webhostingCost(w.value);
  },
};

export default webhostingCostTool;
