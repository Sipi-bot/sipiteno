// x402-task-queue-cost: Jira analog - what an open backlog costs per month:
// the value locked in the queue, a 3%-per-month illiquidity carry on the stale
// share, months to clear at the current completion rate, and a
// freeze_intake / burn_stale_first / healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;

export function queueCost(v = {}) {
  const backlog_value = v.open_tasks * v.avg_task_hours * v.dev_hourly_usd;
  const stale_share = v.stale_tasks / v.open_tasks;
  const monthly_carry = backlog_value * 0.03 * stale_share;
  const months_to_clear = v.completion_rate_per_month > 0 ? round2(v.open_tasks / v.completion_rate_per_month) : -1;
  let verdict;
  if (stale_share > 0.5) verdict = "freeze_intake";
  else if (stale_share > 0.25) verdict = "burn_stale_first";
  else verdict = "healthy";
  const copy = {
    freeze_intake: {
      money_note: "backlog cost: more than half the queue is stale - every new task lands on a pile nobody will ever pull from",
      headline: `freeze_intake: ${Math.round(stale_share * 100)}% of the queue is stale - stop intake and burn the pile first`,
      action: "freeze new intake for a month; close or delegate every task older than 90 days before accepting anything",
    },
    burn_stale_first: {
      money_note: "backlog cost: the stale quarter of the queue taxes the whole board - it blocks prioritization without ever shipping",
      headline: `burn_stale_first: ${round2(monthly_carry)} USD/month carrying cost, ${Math.round(stale_share * 100)}% stale - clear the old work first`,
      action: "schedule a stale-sprint: close, merge or explicitly drop the oldest tasks before adding new ones",
    },
    healthy: {
      money_note: "backlog cost: the queue is liquid enough that the carry is cheaper than the coordination of shrinking it further",
      headline: `healthy: ${round2(monthly_carry)} USD/month carry at ${Math.round(stale_share * 100)}% stale - keep the pace`,
      action: "keep current intake and completion rates; re-score after the next scope change",
    },
  };
  return {
    verdict,
    backlog_value_usd: round2(backlog_value),
    monthly_carry_usd: round2(monthly_carry),
    stale_share_pct: round1(stale_share * 100),
    months_to_clear,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const taskQueueCostTool = {
  slug: "x402-task-queue-cost",
  path: "/api/x402/x402-task-queue-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Task Queue Cost",
  tags: ["agent-tools", "saas-ops"],
  description:
    "x402 task queue cost calculator: What does an open backlog cost? x402-task-queue-cost values the queue at builder rates, applies a 3%-per-month illiquidity carry on the stale share, computes months to clear at the current completion rate, and returns freeze_intake / burn_stale_first / healthy. Deterministic math, no account, $0.002 on Base. Params: open_tasks= (required), stale_tasks= (required, <= open_tasks), avg_task_hours=, dev_hourly_usd=, completion_rate_per_month=.",
  params: {
    open_tasks: { description: "open tasks in the queue, required" },
    stale_tasks: { description: "stale tasks inside the queue" },
    avg_task_hours: { description: "average hours per task" },
    dev_hourly_usd: { description: "builder hourly rate" },
    completion_rate_per_month: { description: "tasks completed per month, default 0" },
  },
  required: ["open_tasks", "stale_tasks", "avg_task_hours", "dev_hourly_usd"],
  exampleQuery: {
    open_tasks: "120",
    stale_tasks: "40",
    avg_task_hours: "6",
    dev_hourly_usd: "70",
    completion_rate_per_month: "35",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, backlog_value_usd: { type: "number" }, monthly_carry_usd: { type: "number" }, months_to_clear: { type: "number" }, "stale_share_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "backlog_value_usd", "monthly_carry_usd", "months_to_clear"] },
  outputExample: {
      "verdict": "burn_stale_first",
      "backlog_value_usd": 50400,
      "monthly_carry_usd": 504,
      "stale_share_pct": 33.3,
      "months_to_clear": 3.43,
      "money_note": "backlog cost: the stale quarter of the queue taxes the whole board - it blocks prioritization without ever shipping",
      "headline": "burn_stale_first: 504 USD/month carrying cost, 33% stale - clear the old work first",
      "action": "schedule a stale-sprint: close, merge or explicitly drop the oldest tasks before adding new ones"
    },
  validate(q) {
    const open_tasks = Number(q?.open_tasks);
    if (!Number.isInteger(open_tasks) || open_tasks < 1) return { ok: false, error: "OPEN_TASKS_INVALID (integer >= 1)" };
    const stale_tasks = Number(q.stale_tasks);
    if (!Number.isInteger(stale_tasks) || stale_tasks < 0) return { ok: false, error: "STALE_TASKS_INVALID (integer >= 0)" };
    if (stale_tasks > open_tasks) return { ok: false, error: "STALE_TASKS_INVALID (cannot exceed open_tasks)" };
    const avg_task_hours = Number(q.avg_task_hours);
    if (!Number.isFinite(avg_task_hours) || avg_task_hours <= 0) return { ok: false, error: "AVG_TASK_HOURS_INVALID (positive number)" };
    const dev_hourly_usd = Number(q.dev_hourly_usd);
    if (!Number.isFinite(dev_hourly_usd) || dev_hourly_usd <= 0) return { ok: false, error: "DEV_HOURLY_INVALID (positive number)" };
    const completion = q.completion_rate_per_month !== undefined && q.completion_rate_per_month !== "" ? Number(q.completion_rate_per_month) : 0;
    if (!Number.isInteger(completion) || completion < 0) return { ok: false, error: "COMPLETION_RATE_INVALID (integer >= 0)" };
    return { ok: true, value: { open_tasks, stale_tasks, avg_task_hours, dev_hourly_usd, completion_rate_per_month: completion } };
  },
  async run(v) {
    return queueCost(v);
  },
};

export default taskQueueCostTool;
