// x402-agent-autonomy-fit: how much autonomy should an agent fleet get?
// The labor cost of human review on the gated share, the error cost of the
// unreviewed share, and the verdict on the autonomy split, returning
// raise_autonomy / tuned / lower_autonomy.

const round2 = (n) => Math.round(n * 100) / 100;

function agentAutonomyFit(v) {
  const reviewed_tasks_month = Math.round(v.tasks_month * (100 - v.autonomy_rate_pct) / 100);
  const auto_tasks_month = v.tasks_month - reviewed_tasks_month;
  const review_labor_month_usd = round2(reviewed_tasks_month * v.review_minutes_per_task / 60 * v.ops_usd_hour);
  const undetected_errors_month = Math.round(auto_tasks_month * v.auto_error_rate_pct / 100);
  const error_loss_month_usd = round2(undetected_errors_month * v.error_cost_usd);
  let verdict;
  if (review_labor_month_usd > 2 * error_loss_month_usd) verdict = "raise_autonomy";
  else if (error_loss_month_usd > 2 * review_labor_month_usd) verdict = "lower_autonomy";
  else verdict = "tuned";
  const copy = {
    raise_autonomy: {
      money_note:
        "agent autonomy fit: human review costs at least twice the errors full autonomy would cause - the gatekeepers are the expense, not the mistakes",
      action:
        "raise the autonomy rate on your lowest-risk task types first, keep spot checks on a 5% sample instead of full review, and re-run this tool to watch labor fall faster than error cost rises",
    },
    lower_autonomy: {
      money_note:
        "agent autonomy fit: undetected errors on autonomous tasks cost at least twice the review labor - the fleet is running ahead of its safety net",
      action:
        "walk the autonomy rate down until error loss clears under 2x review labor, add output validators on the task types with the costliest failures, and re-run this tool with the new error rate",
    },
    tuned: {
      money_note:
        "agent autonomy fit: review labor and error cost are within 2x of each other - the autonomy split is balanced, tune at the margins instead of flipping it",
      action:
        "move autonomy per task type rather than fleet-wide: raise it where errors are cheap, lower it where they are pricey, and re-run this tool per task type for the sharpest read",
    },
  };
  const headline = `agent autonomy fit: ${v.tasks_month} tasks/month at ${v.autonomy_rate_pct}% autonomy means ${review_labor_month_usd} USD review labor on ${reviewed_tasks_month} gated tasks versus ${error_loss_month_usd} USD of undetected-error loss on ${auto_tasks_month} autonomous ones`;
  return {
    reviewed_tasks_month,
    auto_tasks_month,
    review_labor_month_usd,
    undetected_errors_month,
    error_loss_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "reviewed_tasks_month = tasks_month * (100 - autonomy_rate_pct)/100; auto_tasks_month = tasks_month - reviewed_tasks_month; review_labor_month_usd = reviewed_tasks_month * review_minutes_per_task/60 * ops_usd_hour; undetected_errors_month = auto_tasks_month * auto_error_rate_pct/100; error_loss_month_usd = undetected_errors_month * error_cost_usd; verdict = raise_autonomy if review_labor_month_usd > 2*error_loss_month_usd, lower_autonomy if error_loss_month_usd > 2*review_labor_month_usd, else tuned.",
  };
}

export const agentAutonomyFitTool = {
  slug: "x402-agent-autonomy-fit",
  path: "/api/x402/x402-agent-autonomy-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Autonomy Fit",
  tags: ["agent-tools", "agentic-commerce", "cost"],
  description:
    "x402-agent-autonomy-fit: how much autonomy should an agent fleet get? The labor cost of human review on the gated share, the error cost of the unreviewed share, and the verdict on the autonomy split, returning raise_autonomy / tuned / lower_autonomy. Params: tasks_month=, autonomy_rate_pct=, review_minutes_per_task=, ops_usd_hour=, auto_error_rate_pct=, error_cost_usd= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    tasks_month: { description: "tasks your agent fleet runs per month, required" },
    autonomy_rate_pct: { description: "percent of tasks agents complete without human review, 0-100, required" },
    review_minutes_per_task: { description: "human minutes to review one gated task, required" },
    ops_usd_hour: { description: "USD hourly cost of the reviewer, required" },
    auto_error_rate_pct: { description: "error rate on autonomous (unreviewed) tasks, 0-100, required" },
    error_cost_usd: { description: "USD total cost of one undetected error reaching a customer, required" },
  },
  required: [
    "tasks_month",
    "autonomy_rate_pct",
    "review_minutes_per_task",
    "ops_usd_hour",
    "auto_error_rate_pct",
    "error_cost_usd",
  ],
  exampleQuery: {
    tasks_month: "4000",
    autonomy_rate_pct: "70",
    review_minutes_per_task: "3",
    ops_usd_hour: "30",
    auto_error_rate_pct: "2",
    error_cost_usd: "70",
  },
  outputSchema: {
    type: "object",
    properties: {
      reviewed_tasks_month: { type: "number" },
      auto_tasks_month: { type: "number" },
      review_labor_month_usd: { type: "number" },
      undetected_errors_month: { type: "number" },
      error_loss_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "review_labor_month_usd"],
  },
  outputExample: {
    reviewed_tasks_month: 1200,
    auto_tasks_month: 2800,
    review_labor_month_usd: 1800,
    undetected_errors_month: 56,
    error_loss_month_usd: 3920,
    verdict: "lower_autonomy",
    money_note:
      "agent autonomy fit: undetected errors on autonomous tasks cost at least twice the review labor - the fleet is running ahead of its safety net",
    headline:
      "agent autonomy fit: 4000 tasks/month at 70% autonomy means 1800 USD review labor on 1200 gated tasks versus 3920 USD of undetected-error loss on 2800 autonomous ones",
    action:
      "walk the autonomy rate down until error loss clears under 2x review labor, add output validators on the task types with the costliest failures, and re-run this tool with the new error rate",
    formula_note:
      "reviewed_tasks_month = tasks_month * (100 - autonomy_rate_pct)/100; auto_tasks_month = tasks_month - reviewed_tasks_month; review_labor_month_usd = reviewed_tasks_month * review_minutes_per_task/60 * ops_usd_hour; undetected_errors_month = auto_tasks_month * auto_error_rate_pct/100; error_loss_month_usd = undetected_errors_month * error_cost_usd; verdict = raise_autonomy if review_labor_month_usd > 2*error_loss_month_usd, lower_autonomy if error_loss_month_usd > 2*review_labor_month_usd, else tuned.",
  },
  validate(q) {
    const tasks_month = Number(q?.tasks_month);
    if (!Number.isInteger(tasks_month) || tasks_month < 0) return { ok: false, error: "TASKS_MONTH_INVALID (integer >= 0)" };
    const autonomy_rate_pct = Number(q?.autonomy_rate_pct);
    if (!Number.isFinite(autonomy_rate_pct) || autonomy_rate_pct < 0 || autonomy_rate_pct > 100) return { ok: false, error: "AUTONOMY_RATE_PCT_INVALID (number 0-100)" };
    const review_minutes_per_task = Number(q?.review_minutes_per_task);
    if (!Number.isFinite(review_minutes_per_task) || review_minutes_per_task < 0) return { ok: false, error: "REVIEW_MINUTES_PER_TASK_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const auto_error_rate_pct = Number(q?.auto_error_rate_pct);
    if (!Number.isFinite(auto_error_rate_pct) || auto_error_rate_pct < 0 || auto_error_rate_pct > 100) return { ok: false, error: "AUTO_ERROR_RATE_PCT_INVALID (number 0-100)" };
    const error_cost_usd = Number(q?.error_cost_usd);
    if (!Number.isFinite(error_cost_usd) || error_cost_usd < 0) return { ok: false, error: "ERROR_COST_USD_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        tasks_month,
        autonomy_rate_pct,
        review_minutes_per_task,
        ops_usd_hour,
        auto_error_rate_pct,
        error_cost_usd,
      },
    };
  },
  run(v) {
    const check = agentAutonomyFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentAutonomyFit(check.value);
  },
};
