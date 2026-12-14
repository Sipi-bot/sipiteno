// x402-agent-ci-minutes-cost: GitHub Actions/CircleCI-bill-shock analog for
// agentic economy - what does agent CI actually cost? Minutes x runner
// multiplier with cache savings, per-build view, with self_host_runners /
// trim_matrix / ci_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function ciMinutesCost(v) {
  const billed_minutes = Math.round(v.minutes_per_month * v.runner_multiplier * (1 - v.cache_savings_pct / 100));
  const compute_cost_usd = round2(billed_minutes * v.per_minute_usd);
  const total_monthly_usd = round2(compute_cost_usd + v.platform_monthly_usd);
  const per_build_usd = v.builds_per_month > 0 ? round2(total_monthly_usd / v.builds_per_month) : null;
  let verdict;
  if (total_monthly_usd > 1000) verdict = "self_host_runners";
  else if (total_monthly_usd > 200) verdict = "trim_matrix";
  else verdict = "ci_healthy";
  const copy = {
    self_host_runners: {
      money_note: "CI: the minutes bill passed four figures - hosted runners cost more than the machines they emulate at this volume",
      action: "move the top 5 heaviest pipelines to self-hosted runners and keep hosted for spillover only",
    },
    trim_matrix: {
      money_note: "CI: hundreds per month in minutes - duplicated matrix jobs and skipped caches are the cheap fix",
      action: "collapse duplicate matrix legs, enable dependency caching, and fail fast on the first broken leg",
    },
    ci_healthy: {
      money_note: "CI: the minutes bill is pocket change at this build volume - not worth engineering time",
      action: "no action needed; re-check after any rollout that multiplies builds or runner size",
    },
  };
  const headline = per_build_usd === null
    ? `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${billed_minutes} billed minutes`
    : `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${per_build_usd.toFixed(2)} USD/build, ${billed_minutes} billed minutes)`;
  return {
    billed_minutes,
    compute_cost_usd,
    total_monthly_usd,
    per_build_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const ciMinutesCostTool = {
  slug: "x402-agent-ci-minutes-cost",
  path: "/api/x402/x402-agent-ci-minutes-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent CI Minutes Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-ci-minutes-cost: what does agent CI cost per month and per build? Minutes x runner multiplier x per-minute rate with a cache-savings discount and platform fee, returning per-build USD and self_host_runners / trim_matrix / ci_healthy. Params: minutes_per_month=, per_minute_usd= (required), runner_multiplier=, platform_monthly_usd=, builds_per_month=, cache_savings_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    minutes_per_month: { description: "raw CI minutes per month, required" },
    per_minute_usd: { description: "price per hosted runner minute, required" },
    runner_multiplier: { description: "average runner size multiplier, default 1" },
    platform_monthly_usd: { description: "CI platform monthly fee, default 0" },
    builds_per_month: { description: "pipeline runs per month, default 0" },
    cache_savings_pct: { description: "percent minutes saved by caching 0-100, default 0" },
  },
  required: ["minutes_per_month", "per_minute_usd"],
  exampleQuery: {
    minutes_per_month: "30000",
    per_minute_usd: "0.008",
    runner_multiplier: "2",
    platform_monthly_usd: "0",
    builds_per_month: "400",
    cache_savings_pct: "15",
  },
  outputSchema: { type: "object", properties: { billed_minutes: { type: "number" }, compute_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_build_usd: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    billed_minutes: 51000,
    compute_cost_usd: 408,
    total_monthly_usd: 408,
    per_build_usd: 1.02,
    verdict: "trim_matrix",
    money_note: "CI: hundreds per month in minutes - duplicated matrix jobs and skipped caches are the cheap fix",
    headline: "trim_matrix: 408.00 USD/month (1.02 USD/build, 51000 billed minutes)",
    action: "collapse duplicate matrix legs, enable dependency caching, and fail fast on the first broken leg",
  },
  validate(q) {
    const minutes_per_month = Number(q?.minutes_per_month);
    if (!Number.isFinite(minutes_per_month) || minutes_per_month < 1) return { ok: false, error: "MINUTES_PER_MONTH_INVALID (number >= 1)" };
    const per_minute_usd = Number(q.per_minute_usd);
    if (!Number.isFinite(per_minute_usd) || per_minute_usd <= 0) return { ok: false, error: "PER_MINUTE_USD_INVALID (positive number)" };
    const runner_multiplier = q.runner_multiplier !== undefined && q.runner_multiplier !== "" ? Number(q.runner_multiplier) : 1;
    if (!Number.isFinite(runner_multiplier) || runner_multiplier < 1) return { ok: false, error: "RUNNER_MULTIPLIER_INVALID (number >= 1)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 0;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const builds_per_month = q.builds_per_month !== undefined && q.builds_per_month !== "" ? Number(q.builds_per_month) : 0;
    if (!Number.isInteger(builds_per_month) || builds_per_month < 0) return { ok: false, error: "BUILDS_PER_MONTH_INVALID (integer >= 0)" };
    const cache_savings_pct = q.cache_savings_pct !== undefined && q.cache_savings_pct !== "" ? Number(q.cache_savings_pct) : 0;
    if (!Number.isFinite(cache_savings_pct) || cache_savings_pct < 0 || cache_savings_pct > 100) return { ok: false, error: "CACHE_SAVINGS_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { minutes_per_month, per_minute_usd, runner_multiplier, platform_monthly_usd, builds_per_month, cache_savings_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return ciMinutesCost(w.value);
  },
};

export default ciMinutesCostTool;
