// x402-cold-start-cost: the economics of invocation cold starts. An
// on-demand agent runner pays an init bill on every cold invocation
// while a provisioned warm runner bills idle hours around the clock:
// 50 runs a day at $0.02 a run with $0.03 init is $75/mo cold versus
// $40.95 warm. This tool prices the cold month, the warm month, the
// savings, and verdicts: init past half the bill so keep a warm
// runner, 20 to 50 percent so trim the init, under 20 percent so
// serverless is fine. Offline arithmetic. Send runs_per_day=,
// run_cost_usd=, init_cost_usd=, warm_idle_usd_per_hour=,
// days_per_month=. $0.002 USDC on Base. Preview at
// /api/x402/x402-cold-start-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const coldStartTool = {
  slug: "x402-cold-start-cost",
  path: "/api/x402/x402-cold-start-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cold Start Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-cold-start-cost Cold start cost: an on-demand runner pays an init bill per cold invocation while a warm runner bills idle hours 24/7. 50 runs a day at $0.02 a run with $0.03 init is $75/mo cold versus $40.95 warm. Prices both months, savings, verdicts: init past half the bill so keep a warm runner, 20 to 50 so trim init, under 20 so serverless is fine. Send runs_per_day=, run_cost_usd=, init_cost_usd=, warm_idle_usd_per_hour=, days_per_month=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    runs_per_day: { description: "runs per day, whole number" },
    run_cost_usd: { description: "cost of one run excluding init, USD" },
    init_cost_usd: { description: "init bill per cold invocation, USD" },
    warm_idle_usd_per_hour: { description: "idle hour bill of a provisioned warm runner, USD" },
    days_per_month: { description: "running days per month, whole number" },
  },
  required: ["runs_per_day", "run_cost_usd", "init_cost_usd", "warm_idle_usd_per_hour", "days_per_month"],
  exampleQuery: { runs_per_day: "50", run_cost_usd: "0.02", init_cost_usd: "0.03", warm_idle_usd_per_hour: "0.015", days_per_month: "30" },
  outputSchema: { type: "object", properties: { cold_month_usd: { type: "number" }, "runs_month": { "type": "number" }, "warm_month_usd": { "type": "number" }, "savings_warm_usd": { "type": "number" }, "init_share_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "runs_month": 1500,
      "cold_month_usd": 75,
      "warm_month_usd": 40.95,
      "savings_warm_usd": 34.05,
      "init_share_pct": 60,
      "money_note": "50 runs x 30 days = 1500 runs; x $0.05 per run = $75/mo cold vs $40.95 warm ($0.015/hr idle x 730 hrs)",
      "headline": "keep a warm runner: init is 60% of every cold bill, $75/mo cold versus $40.95 warm saves $34.05",
      "action": "provision one warm instance at $0.015/hour idle: saves $34.05/mo and removes first-call latency as a bonus"
    },
  validate(q) {
    const out = {};
    for (const k of ["runs_per_day", "run_cost_usd", "init_cost_usd", "warm_idle_usd_per_hour", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.runs_per_day) || out.runs_per_day < 1) return { ok: false, error: "runs_per_day_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    if (out.run_cost_usd + out.init_cost_usd <= 0) return { ok: false, error: "run_cost_usd_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const runsMonth = v.runs_per_day * v.days_per_month;
    const perRunUsd = v.run_cost_usd + v.init_cost_usd;
    const coldMonth = r4(runsMonth * perRunUsd);
    const warmMonth = r4(runsMonth * v.run_cost_usd + 730 * v.warm_idle_usd_per_hour);
    const savingsWarm = Math.max(0, r4(coldMonth - warmMonth));
    const share = perRunUsd > 0 ? Math.round((v.init_cost_usd / perRunUsd) * 1000) / 10 : 0;
    let headline, action;
    if (warmMonth >= coldMonth) {
      headline = `stay serverless: idle hours on a provisioned runner bill $${warmMonth}/mo, past the $${coldMonth} cold bill`;
      action = `no change needed; cold init is $${r4(v.init_cost_usd)} per invocation, revisit only if run volume or init cost grows`;
    } else if (share > 50) {
      headline = `keep a warm runner: init is ${share}% of every cold bill, $${coldMonth}/mo cold versus $${warmMonth} warm saves $${savingsWarm}`;
      action = `provision one warm instance at $${r4(v.warm_idle_usd_per_hour)}/hour idle: saves $${savingsWarm}/mo and removes first-call latency as a bonus`;
    } else if (share >= 20) {
      headline = `trim the init: init is ${share}% of every cold bill, $${coldMonth}/mo cold versus $${warmMonth} warm`;
      action = `a warm runner saves $${savingsWarm}/mo, but lazy-load tools and cache the task brief first: cutting init in half saves $${r4(coldMonth / 2)}/mo with no idle bill`;
    } else {
      headline = `serverless is fine: init is ${share}% of every cold bill, $${coldMonth}/mo cold versus $${warmMonth} warm`;
      action = `cold starts cost $${r4(runsMonth * v.init_cost_usd)}/mo total, under a fifth of the bill; a provisioned runner would bill $${r4(730 * v.warm_idle_usd_per_hour)}/mo idle alone`;
    }
    return { ok: true, result: {
      runs_month: runsMonth,
      cold_month_usd: coldMonth,
      warm_month_usd: warmMonth,
      savings_warm_usd: savingsWarm,
      init_share_pct: share,
      money_note: `${v.runs_per_day} runs x ${v.days_per_month} days = ${runsMonth} runs; x $${r4(perRunUsd)} per run = $${coldMonth}/mo cold vs $${warmMonth} warm ($${r4(v.warm_idle_usd_per_hour)}/hr idle x 730 hrs)`,
      headline,
      action,
    } };
  },
};
