// x402-agent-fleet-budget: fleet-level budget check for N x402 agents sharing
// one wallet. Aggregates per-agent call rates into a fleet daily/monthly burn,
// applies a safety reserve, and returns the per-agent spend allowance, the day
// the shared wallet runs dry, the cost of capping the heaviest agent at the
// fleet median, and verdicts: fleet_healthy / fleet_tight / fleet_overburn.
// Offline arithmetic, no wallet lookup. Send fleet_budget_usd=, days=,
// price_usd=, call_counts= (comma list), reserve_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-agent-fleet-budget-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const agentFleetBudgetTool = {
  slug: "x402-agent-fleet-budget",
  path: "/api/x402/x402-agent-fleet-budget",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Fleet Budget",
  tags: ["agent-tools", "economics", "ai-agents"],
  description:
    "x402-agent-fleet-budget Agent fleet budget: N x402 agents sharing one wallet. Fleet daily and monthly burn from per-agent call counts, reserve-aware spendable budget, per-agent daily allowance, the day the wallet runs dry, savings from capping the heaviest agent at the fleet median. Verdicts: fleet_healthy / fleet_tight / fleet_overburn. Send fleet_budget_usd=, days=, price_usd=, call_counts= (comma list), reserve_pct=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    fleet_budget_usd: { description: "total shared wallet budget for the window, USDC" },
    days: { description: "plan window, days, whole number" },
    price_usd: { description: "price per paid call, USDC, same tier across the fleet" },
    call_counts: { description: "comma-separated calls per day per agent, e.g. 500,400,300" },
    reserve_pct: { description: "safety reserve kept unspent, percent of budget, whole number 0-50" },
  },
  required: ["fleet_budget_usd", "days", "price_usd", "call_counts", "reserve_pct"],
  exampleQuery: { fleet_budget_usd: "300", days: "30", price_usd: "0.002", call_counts: "500,400,300,200,100", reserve_pct: "10" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "agents": { "type": "number" }, "fleet_calls_per_day": { "type": "number" }, "fleet_daily_spend_usd": { "type": "number" }, "fleet_monthly_spend_usd": { "type": "number" }, "budget_usd": { "type": "number" }, "reserve_usd": { "type": "number" }, "spendable_usd": { "type": "number" }, "burn_ratio": { "type": "number" }, "dry_day": { "type": "number" }, "per_agent_daily_allowance_usd": { "type": "number" }, "heaviest_agent_index": { "type": "number" }, "cap_top_at_median_saving_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "verdict": "fleet_healthy",
      "agents": 5,
      "fleet_calls_per_day": 1500,
      "fleet_daily_spend_usd": 3,
      "fleet_monthly_spend_usd": 90,
      "budget_usd": 300,
      "reserve_usd": 30,
      "spendable_usd": 270,
      "burn_ratio": 0.33,
      "dry_day": 30,
      "per_agent_daily_allowance_usd": 1.8,
      "heaviest_agent_index": 1,
      "cap_top_at_median_saving_usd": 12,
      "money_note": "fleet $300 over 30d, reserve 10% = $30; 5 agents x 500+400+300+200+100 calls/day at $0.002 = $3/day, $90/window; spendable $270; per-agent allowance $1.8/day; dry by day 30; capping heaviest at median saves $12; verdict fleet_healthy",
      "headline": "fleet_healthy: 5 agents burn $3/day, $90 over 30 days, inside the $270 spendable budget with $180 left after the $30 reserve",
      "action": "run all 5 agents as planned; each gets $1.8/day of spend allowance, and the $180 headroom absorbs a repricing or a burst day without touching the reserve"
    },
  validate(q) {
    const out = {};
    for (const k of ["fleet_budget_usd", "days", "price_usd", "call_counts", "reserve_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    out.fleet_budget_usd = Number(q.fleet_budget_usd);
    if (!Number.isFinite(out.fleet_budget_usd) || out.fleet_budget_usd <= 0 || out.fleet_budget_usd > 1e9) return { ok: false, error: "fleet_budget_usd_invalid" };
    out.days = Number(q.days);
    if (!Number.isInteger(out.days) || out.days < 1 || out.days > 365) return { ok: false, error: "days_invalid" };
    out.price_usd = Number(q.price_usd);
    if (!Number.isFinite(out.price_usd) || out.price_usd <= 0 || out.price_usd > 1000) return { ok: false, error: "price_usd_invalid" };
    const counts = String(q.call_counts).split(",").map((s) => s.trim()).filter((s) => s.length > 0).map(Number);
    if (counts.length < 1 || counts.length > 100) return { ok: false, error: "call_counts_invalid" };
    if (counts.some((c) => !Number.isInteger(c) || c < 0 || c > 1e6)) return { ok: false, error: "call_counts_invalid" };
    out.call_counts = counts;
    out.reserve_pct = Number(q.reserve_pct);
    if (!Number.isInteger(out.reserve_pct) || out.reserve_pct < 0 || out.reserve_pct > 50) return { ok: false, error: "reserve_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const counts = Array.isArray(v.call_counts) ? v.call_counts : String(v.call_counts).split(",").map((s) => Number(s.trim())).filter((c) => Number.isFinite(c));
    const n = counts.length;
    const fleetCallsPerDay = counts.reduce((a, b) => a + b, 0);
    const dailySpend = r4(fleetCallsPerDay * v.price_usd);
    const monthlySpend = r4(dailySpend * v.days);
    const reserveUsd = r2((v.fleet_budget_usd * v.reserve_pct) / 100);
    const spendable = r2(v.fleet_budget_usd - reserveUsd);
    const burnRatio = spendable > 0 ? monthlySpend / spendable : Infinity;
    const dryDay = dailySpend > 0 ? Math.min(v.days, Math.floor(spendable / dailySpend)) : v.days;
    const perAgentAllowance = r4(spendable / v.days / n);
    const sorted = [...counts].sort((a, b) => a - b);
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    const topIdx = counts.indexOf(Math.max(...counts));
    const capTopSavingMonthly = r4((counts[topIdx] - median) * v.price_usd * v.days);
    let verdict, headline, action;
    if (burnRatio <= 0.9) {
      verdict = "fleet_healthy";
      headline = `fleet_healthy: ${n} agents burn $${dailySpend}/day, $${monthlySpend} over ${v.days} days, inside the $${spendable} spendable budget with $${r2(spendable - monthlySpend)} left after the $${reserveUsd} reserve`;
      action = `run all ${n} agents as planned; each gets $${perAgentAllowance}/day of spend allowance, and the $${r2(spendable - monthlySpend)} headroom absorbs a repricing or a burst day without touching the reserve`;
    } else if (burnRatio <= 1.15) {
      verdict = "fleet_tight";
      headline = `fleet_tight: ${n} agents need $${monthlySpend} but only $${spendable} is spendable, wallet dry by day ${dryDay} of ${v.days}`;
      action = `cap the heaviest agent (agent ${topIdx + 1}, ${counts[topIdx]} calls/day) at the fleet median of ${median} calls/day to save $${capTopSavingMonthly}, or top up $${r2(monthlySpend - spendable)} before day ${dryDay}`;
    } else {
      verdict = "fleet_overburn";
      headline = `fleet_overburn: ${n} agents burn $${dailySpend}/day, ${Math.round(burnRatio * 10) / 10}x the spendable budget, wallet dry by day ${dryDay} of ${v.days}`;
      action = `cap the heaviest agent (agent ${topIdx + 1}) at the fleet median of ${median} calls/day to save $${capTopSavingMonthly}, and trim every agent to ${Math.floor(perAgentAllowance / v.price_usd)} calls/day to fit the $${spendable} spendable budget, or top up $${r2(monthlySpend - spendable)}`;
    }
    return { ok: true, result: {
      verdict,
      agents: n,
      fleet_calls_per_day: fleetCallsPerDay,
      fleet_daily_spend_usd: dailySpend,
      fleet_monthly_spend_usd: monthlySpend,
      budget_usd: v.fleet_budget_usd,
      reserve_usd: reserveUsd,
      spendable_usd: spendable,
      burn_ratio: Math.round(burnRatio * 100) / 100,
      dry_day: dryDay,
      per_agent_daily_allowance_usd: perAgentAllowance,
      heaviest_agent_index: topIdx + 1,
      cap_top_at_median_saving_usd: capTopSavingMonthly,
      money_note: `fleet $${v.fleet_budget_usd} over ${v.days}d, reserve ${v.reserve_pct}% = $${reserveUsd}; ${n} agents x ${counts.join("+")} calls/day at $${v.price_usd} = $${dailySpend}/day, $${monthlySpend}/window; spendable $${spendable}; per-agent allowance $${perAgentAllowance}/day; dry by day ${dryDay}; capping heaviest at median saves $${capTopSavingMonthly}; verdict ${verdict}`,
      headline,
      action,
    } };
  },
};
