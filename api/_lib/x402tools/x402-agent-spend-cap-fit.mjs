// x402-agent-spend-cap-fit: is the per-agent spend cap set right? The cost of
// tasks the cap blocks (requeues, human touch) versus the runaway spend the
// cap prevents, and a verdict, returning cap_too_tight / well_set / cap_too_loose.

const round2 = (n) => Math.round(n * 100) / 100;

function agentSpendCapFit(v) {
  const baseline_month_usd = round2(v.tasks_month * v.spend_per_task_usd);
  const blocked_tasks_month = Math.round(v.tasks_month * v.cap_block_rate_pct / 100);
  const block_cost_month_usd = round2(blocked_tasks_month * v.retry_cost_usd_per_block);
  const runaway_risk_month_usd = round2(baseline_month_usd * v.runaway_rate_pct / 100);
  let verdict;
  if (block_cost_month_usd > 2 * runaway_risk_month_usd) verdict = "cap_too_tight";
  else if (runaway_risk_month_usd > 2 * block_cost_month_usd) verdict = "cap_too_loose";
  else verdict = "well_set";
  const copy = {
    cap_too_tight: {
      money_note:
        "agent spend cap fit: blocked tasks cost at least twice the runaway spend the cap prevents - the tripwire fires so often it costs more than the fires",
      action:
        "raise the cap toward your observed p95 task spend, add a soft warning at half the new cap instead of a hard stop, and re-run this tool with the lower block rate",
    },
    cap_too_loose: {
      money_note:
        "agent spend cap fit: runaway risk is at least twice the cost of blocked tasks - the cap is set so high it almost never trips before the money does",
      action:
        "lower the cap toward twice the average task spend, alert on 80% of cap usage instead of only on trips, and re-run this tool with the new runaway rate",
    },
    well_set: {
      money_note:
        "agent spend cap fit: blocked-task cost and runaway risk are within 2x of each other - the cap is priced right, watch it instead of moving it",
      action:
        "keep the cap, review the block rate and any real runaway monthly, and re-run this tool after price or volume changes shift either side",
    },
  };
  const headline = `agent spend cap fit: ${v.tasks_month} tasks/month at ${v.spend_per_task_usd} USD baseline with a ${v.cap_block_rate_pct}% block rate costs ${block_cost_month_usd} USD in blocked-task retries versus ${runaway_risk_month_usd} USD of expected runaway spend it prevents`;
  return {
    baseline_month_usd,
    blocked_tasks_month,
    block_cost_month_usd,
    runaway_risk_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "baseline_month_usd = tasks_month * spend_per_task_usd; blocked_tasks_month = tasks_month * cap_block_rate_pct/100; block_cost_month_usd = blocked_tasks_month * retry_cost_usd_per_block; runaway_risk_month_usd = baseline_month_usd * runaway_rate_pct/100; verdict = cap_too_tight if block_cost_month_usd > 2*runaway_risk_month_usd, cap_too_loose if runaway_risk_month_usd > 2*block_cost_month_usd, else well_set.",
  };
}

export const agentSpendCapFitTool = {
  slug: "x402-agent-spend-cap-fit",
  path: "/api/x402/x402-agent-spend-cap-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Spend Cap Fit",
  tags: ["agent-tools", "agentic-commerce", "cost"],
  description:
    "x402-agent-spend-cap-fit: is the per-agent spend cap set right? The cost of tasks the cap blocks (requeues, human touch) versus the runaway spend it prevents, and a verdict, returning cap_too_tight / well_set / cap_too_loose. Params: tasks_month=, spend_per_task_usd=, cap_block_rate_pct=, retry_cost_usd_per_block=, runaway_rate_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    tasks_month: { description: "tasks your capped agents attempt per month, required" },
    spend_per_task_usd: { description: "USD an agent spends per task on paid APIs, required" },
    cap_block_rate_pct: { description: "percent of tasks blocked by the current spend cap, 0-100, required" },
    retry_cost_usd_per_block: { description: "USD cost to handle one blocked task (requeue, human touch), required" },
    runaway_rate_pct: { description: "chance per month an agent would overspend without a cap, 0-100, required" },
  },
  required: [
    "tasks_month",
    "spend_per_task_usd",
    "cap_block_rate_pct",
    "retry_cost_usd_per_block",
    "runaway_rate_pct",
  ],
  exampleQuery: {
    tasks_month: "10000",
    spend_per_task_usd: "0.05",
    cap_block_rate_pct: "3",
    retry_cost_usd_per_block: "2",
    runaway_rate_pct: "5",
  },
  outputSchema: {
    type: "object",
    properties: {
      baseline_month_usd: { type: "number" },
      blocked_tasks_month: { type: "number" },
      block_cost_month_usd: { type: "number" },
      runaway_risk_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "block_cost_month_usd"],
  },
  outputExample: {
    baseline_month_usd: 500,
    blocked_tasks_month: 300,
    block_cost_month_usd: 600,
    runaway_risk_month_usd: 25,
    verdict: "cap_too_tight",
    money_note:
      "agent spend cap fit: blocked tasks cost at least twice the runaway spend the cap prevents - the tripwire fires so often it costs more than the fires",
    headline:
      "agent spend cap fit: 10000 tasks/month at 0.05 USD baseline with a 3% block rate costs 600 USD in blocked-task retries versus 25 USD of expected runaway spend it prevents",
    action:
      "raise the cap toward your observed p95 task spend, add a soft warning at half the new cap instead of a hard stop, and re-run this tool with the lower block rate",
    formula_note:
      "baseline_month_usd = tasks_month * spend_per_task_usd; blocked_tasks_month = tasks_month * cap_block_rate_pct/100; block_cost_month_usd = blocked_tasks_month * retry_cost_usd_per_block; runaway_risk_month_usd = baseline_month_usd * runaway_rate_pct/100; verdict = cap_too_tight if block_cost_month_usd > 2*runaway_risk_month_usd, cap_too_loose if runaway_risk_month_usd > 2*block_cost_month_usd, else well_set.",
  },
  validate(q) {
    const tasks_month = Number(q?.tasks_month);
    if (!Number.isInteger(tasks_month) || tasks_month < 0) return { ok: false, error: "TASKS_MONTH_INVALID (integer >= 0)" };
    const spend_per_task_usd = Number(q?.spend_per_task_usd);
    if (!Number.isFinite(spend_per_task_usd) || spend_per_task_usd < 0) return { ok: false, error: "SPEND_PER_TASK_USD_INVALID (number >= 0)" };
    const cap_block_rate_pct = Number(q?.cap_block_rate_pct);
    if (!Number.isFinite(cap_block_rate_pct) || cap_block_rate_pct < 0 || cap_block_rate_pct > 100) return { ok: false, error: "CAP_BLOCK_RATE_PCT_INVALID (number 0-100)" };
    const retry_cost_usd_per_block = Number(q?.retry_cost_usd_per_block);
    if (!Number.isFinite(retry_cost_usd_per_block) || retry_cost_usd_per_block < 0) return { ok: false, error: "RETRY_COST_USD_PER_BLOCK_INVALID (number >= 0)" };
    const runaway_rate_pct = Number(q?.runaway_rate_pct);
    if (!Number.isFinite(runaway_rate_pct) || runaway_rate_pct < 0 || runaway_rate_pct > 100) return { ok: false, error: "RUNAWAY_RATE_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        tasks_month,
        spend_per_task_usd,
        cap_block_rate_pct,
        retry_cost_usd_per_block,
        runaway_rate_pct,
      },
    };
  },
  run(v) {
    const check = agentSpendCapFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentSpendCapFit(check.value);
  },
};
