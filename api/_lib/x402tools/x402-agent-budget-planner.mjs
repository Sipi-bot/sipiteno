// x402-agent-budget-planner: what can an AI agent's monthly x402 budget buy?
// Analog of budgeting SaaS, rebuilt for buyer-side agents in the x402 niche.
// Data source: sipiteno.com catalog snapshot 2026-12-20 - 634 priced tools,
// median $0.002/call, p90 $0.005. Payments settle in USDC (99.6% of x402
// value per Circle's Dec 2026 review). Answers the operator's real question:
// how many tasks per day does my budget actually afford across the tools my
// agent needs? Deterministic math, offline, no network.
// News -> product lane, 20 Dec 2026 sweep i.

const SNAP = "2026-12-20";
const MEDIAN = 0.002;
const P90 = 0.005;

function budgetPlan(v) {
  const budget = v.monthly_budget_usd;
  const callsPerTask = v.avg_calls_per_task;
  const tools = v.tools_per_task;
  const callsAffordable = Math.floor(budget / MEDIAN);
  const callsAtP90 = Math.floor(budget / P90);
  const callsNeeded = callsPerTask * tools;
  const tasksPerMonth = callsNeeded > 0 ? Math.floor(callsAffordable / callsNeeded) : callsAffordable;
  const tasksPerDay = Math.floor((tasksPerMonth / 30) * 10) / 10;
  const tasksAtP90 = callsNeeded > 0 ? Math.floor(callsAtP90 / callsNeeded) : callsAtP90;
  const healthy = tasksPerDay >= 10;
  const tight = tasksPerDay >= 2 && tasksPerDay < 10;
  const starved = tasksPerDay < 2;
  const tools_heavy = callsPerTask > 200;

  const checks = [
    {
      check: "band_assumption",
      pass: true,
      note: `plan priced at the market median $${MEDIAN.toFixed(3)}/call (catalog snapshot ${SNAP}, 634 tools; p90 $${P90.toFixed(3)}) - the realistic band for band-priced tools`,
    },
    {
      check: "calls_affordable",
      pass: callsAffordable > 0,
      note: `$${budget.toFixed(2)}/month buys ~${callsAffordable} median-priced calls ($${(budget / P90).toFixed(0)} at p90 pricing)`,
    },
    {
      check: "task_depth_sane",
      pass: !tools_heavy,
      note: tools_heavy
        ? `${callsPerTask} calls per task is heavy - deep multi-call tasks burn budget on plumbing; cache or batch where the tool allows it`
        : `${callsPerTask} calls per task across ${tools} tool(s) - ${callsNeeded} calls per completed task`,
    },
    {
      check: "task_rate",
      pass: healthy,
      note: healthy
        ? `~${tasksPerDay} tasks/day - the budget supports a real autonomous workload, not a demo`
        : starved
          ? `~${tasksPerDay} tasks/day - starved: the workload dies between tasks or the budget is a demo cap`
          : `~${tasksPerDay} tasks/day - tight: fine for monitoring-style loops, not for research-style work`,
    },
    {
      check: "usdc_settlement",
      pass: true,
      note: "settlement rail: USDC carries 99.6% of x402 settled value (Circle annual review, Dec 2026) - budget in USDC terms to avoid float drift",
    },
  ];

  let verdict, money_note, action;
  if (starved) {
    verdict = "raise_budget_or_slim_tools";
    money_note = `$${budget.toFixed(2)}/month buys ~${callsAffordable} median calls, your workload needs ${callsNeeded} per task - roughly ${tasksPerMonth} tasks a month, which starves an agent meant to run daily`;
    action = `raise the monthly budget toward $${(callsNeeded * 30 * MEDIAN).toFixed(2)} for a daily cadence, or cut task depth first (cache, batch, drop non-essential tools) - depth multiplies cost faster than tool count`;
  } else if (tight) {
    verdict = "lean_ok";
    money_note = `~${tasksPerDay} tasks/day at median pricing ($${(Math.floor((tasksAtP90 / 30) * 10) / 10)} tasks/day if your tools price at p90) - workable for focused loops, one deep workflow eats days`;
    action = "keep the budget, reserve it for high-value tasks, and set a per-task call cap in your agent harness so no single task drains the week";
  } else {
    verdict = "room_for_premium_tools";
    money_note = `~${tasksPerDay} tasks/day at median pricing - headroom to pay p90 ($${P90.toFixed(3)}) prices for the tools that actually decide quality, ~${Math.floor((tasksAtP90 / 30) * 10) / 10} tasks/day even then`;
    action = "mix band-priced tools for bulk work with p90-priced premium tools for decisions, and measure which premium calls actually change outcomes";
  }

  const headline = `agent budget: $${budget.toFixed(2)}/mo, ${callsNeeded} calls/task, ~${tasksPerDay} tasks/day at median $${MEDIAN.toFixed(3)} - verdict ${verdict}`;

  return {
    snapshot_date: SNAP,
    market_median: MEDIAN,
    market_p90: P90,
    monthly_budget_usd: budget,
    avg_calls_per_task: callsPerTask,
    tools_per_task: tools,
    calls_needed_per_task: callsNeeded,
    calls_affordable_median: callsAffordable,
    calls_affordable_p90: callsAtP90,
    tasks_per_month: tasksPerMonth,
    tasks_per_day: tasksPerDay,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "data anchors: sipiteno.com x402 catalog snapshot 2026-12-20, 634 priced tools, median $0.002/call, p90 $0.005; USDC carries 99.6% of x402 settled value (Circle annual review, Dec 2026). math: calls_affordable = budget/median, tasks = calls_affordable/(calls_per_task*tools_per_task), tasks_per_day = tasks/30. verdict priority: raise_budget_or_slim_tools (< 2 tasks/day), lean_ok (2-10 tasks/day), room_for_premium_tools (>= 10 tasks/day).",
  };
}

export const x402AgentBudgetPlannerTool = {
  slug: "x402-agent-budget-planner",
  path: "/api/x402/x402-agent-budget-planner",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Agent Budget Planner",
  tags: ["x402", "payments", "apis"],
  description: "Use when an AI agent operator needs to know what a monthly x402 budget actually buys - anchored to the real catalog band (snapshot 2026-12-20: 634 tools, median $0.002/call, p90 $0.005) and USDC settlement (99.6% of x402 value). Send monthly_budget_usd=, avg_calls_per_task=, tools_per_task= to x402-agent-budget-planner for tasks-per-day math and raise, lean or premium-mix verdicts. Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_budget_usd: { description: "monthly budget for paid agent calls in USD, number, required" },
    avg_calls_per_task: { description: "paid calls per completed task, integer, required" },
    tools_per_task: { description: "number of distinct paid tools used per task, integer, required" },
  },
  required: ["monthly_budget_usd", "avg_calls_per_task", "tools_per_task"],
  exampleQuery: { monthly_budget_usd: "10", avg_calls_per_task: "40", tools_per_task: "3" },
  outputSchema: {
    type: "object",
    properties: {
      snapshot_date: { type: "string" },
      market_median: { type: "number" },
      market_p90: { type: "number" },
      monthly_budget_usd: { type: "number" },
      avg_calls_per_task: { type: "number" },
      tools_per_task: { type: "number" },
      calls_needed_per_task: { type: "number" },
      calls_affordable_median: { type: "number" },
      calls_affordable_p90: { type: "number" },
      tasks_per_month: { type: "number" },
      tasks_per_day: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["snapshot_date", "market_median", "market_p90", "monthly_budget_usd", "avg_calls_per_task", "tools_per_task", "calls_needed_per_task", "calls_affordable_median", "calls_affordable_p90", "tasks_per_month", "tasks_per_day", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    snapshot_date: "2026-12-20",
    market_median: 0.002,
    market_p90: 0.005,
    monthly_budget_usd: 10,
    avg_calls_per_task: 40,
    tools_per_task: 3,
    calls_needed_per_task: 120,
    calls_affordable_median: 5000,
    calls_affordable_p90: 2000,
    tasks_per_month: 41,
    tasks_per_day: 1.3,
    checks: [
      { check: "band_assumption", pass: true, note: "plan priced at the market median $0.002/call (catalog snapshot 2026-12-20, 634 tools; p90 $0.005) - the realistic band for band-priced tools" },
      { check: "calls_affordable", pass: true, note: "$10.00/month buys ~5000 median-priced calls (2000 at p90 pricing)" },
      { check: "task_depth_sane", pass: true, note: "40 calls per task across 3 tool(s) - 120 calls per completed task" },
      { check: "task_rate", pass: false, note: "~1.3 tasks/day - starved: the workload dies between tasks or the budget is a demo cap" },
      { check: "usdc_settlement", pass: true, note: "settlement rail: USDC carries 99.6% of x402 settled value (Circle annual review, Dec 2026) - budget in USDC terms to avoid float drift" },
    ],
    verdict: "raise_budget_or_slim_tools",
    money_note: "$10.00/month buys ~5000 median calls, your workload needs 120 per task - roughly 41 tasks a month, which starves an agent meant to run daily",
    action: "raise the monthly budget toward $7.20 for a daily cadence, or cut task depth first (cache, batch, drop non-essential tools) - depth multiplies cost faster than tool count",
    headline: "agent budget: $10.00/mo, 120 calls/task, ~1.3 tasks/day at median $0.002 - verdict raise_budget_or_slim_tools",
    formula_note: "data anchors: sipiteno.com x402 catalog snapshot 2026-12-20, 634 priced tools, median $0.002/call, p90 $0.005; USDC carries 99.6% of x402 settled value (Circle annual review, Dec 2026). math: calls_affordable = budget/median, tasks = calls_affordable/(calls_per_task*tools_per_task), tasks_per_day = tasks/30. verdict priority: raise_budget_or_slim_tools (< 2 tasks/day), lean_ok (2-10 tasks/day), room_for_premium_tools (>= 10 tasks/day).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const budget = num("monthly_budget_usd", { min: 0.01, max: 1000000 });
    if (!budget.ok) return budget;
    const cpt = num("avg_calls_per_task", { int: true, min: 1, max: 100000 });
    if (!cpt.ok) return cpt;
    const tpt = num("tools_per_task", { int: true, min: 1, max: 1000 });
    if (!tpt.ok) return tpt;
    return { ok: true, value: { monthly_budget_usd: budget.n, avg_calls_per_task: cpt.n, tools_per_task: tpt.n } };
  },
  run(v) {
    return budgetPlan(v);
  },
};
