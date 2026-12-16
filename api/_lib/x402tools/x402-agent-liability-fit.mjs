// x402-agent-liability-fit: should a business buy liability insurance for
// its agent deployments (Redberry SAILL style) and scale autonomy, or keep
// human sign-off? The review labor insurance could replace versus the
// effective premium and a verdict, returning insure_autonomy / insure_partial /
// keep_review.

const round2 = (n) => Math.round(n * 100) / 100;

function agentLiabilityFit(v) {
  const review_labor_month_usd = round2(v.gated_tasks_month * v.review_minutes_per_task / 60 * v.ops_usd_hour);
  const insured_total_month_usd = round2(v.premium_usd_month * (1 + v.uncovered_loss_pct / 100));
  let verdict;
  if (insured_total_month_usd < review_labor_month_usd) verdict = "insure_autonomy";
  else if (insured_total_month_usd > 2 * review_labor_month_usd) verdict = "keep_review";
  else verdict = "insure_partial";
  const copy = {
    insure_autonomy: {
      money_note:
        "agent liability fit: the insured cost of an agent mistake runs below the human sign-off bill - a policy is cheaper than a person approving every task",
      action:
        "insure the deployments, raise the autonomy dial on the gated flows, keep human review for the irreversible exceptions, and re-run this tool with real premium quotes",
    },
    insure_partial: {
      money_note:
        "agent liability fit: the effective premium lands between the review bill and twice it - insure the riskiest flows, keep reviewers on the cheap ones",
      action:
        "split the portfolio: buy cover for financial and customer-facing agents, keep human sign-off on internal low-value flows, and re-run this tool per deployment class",
    },
    keep_review: {
      money_note:
        "agent liability fit: the effective premium costs at least twice the review labor it would replace - at your volume and uncovered share, people are still the cheapest control",
      action:
        "keep human sign-off, ask for a new quote once your track record and audit trails are provable, and re-run this tool - clean histories move premiums fast",
    },
  };
  const headline = `agent liability fit: reviewing ${v.gated_tasks_month} gated tasks/month costs ${review_labor_month_usd} USD in labor; an agent liability policy at ${v.premium_usd_month} USD with ${v.uncovered_loss_pct}% uncovered runs ${insured_total_month_usd} USD effectively`;
  return {
    review_labor_month_usd,
    insured_total_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "review_labor_month_usd = gated_tasks_month * review_minutes_per_task/60 * ops_usd_hour; insured_total_month_usd = premium_usd_month * (1 + uncovered_loss_pct/100); verdict = insure_autonomy if insured_total_month_usd < review_labor_month_usd, keep_review if insured_total_month_usd > 2*review_labor_month_usd, else insure_partial.",
  };
}

export const agentLiabilityFitTool = {
  slug: "x402-agent-liability-fit",
  path: "/api/x402/x402-agent-liability-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Liability Fit",
  tags: ["agent-tools", "security", "cost"],
  description:
    "x402-agent-liability-fit: should a business buy liability insurance for its agent deployments and scale autonomy, or keep human sign-off? The review labor insurance could replace versus the effective premium and a verdict, returning insure_autonomy / insure_partial / keep_review. Params: gated_tasks_month=, review_minutes_per_task=, ops_usd_hour=, premium_usd_month=, uncovered_loss_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    gated_tasks_month: { description: "agent tasks per month currently gated by human sign-off, integer, required" },
    review_minutes_per_task: { description: "minutes of human review per gated task, required" },
    ops_usd_hour: { description: "USD hourly cost of the reviewers, required" },
    premium_usd_month: { description: "USD monthly liability premium quoted for the agent deployments, required" },
    uncovered_loss_pct: { description: "share of losses the policy does not cover (deductibles, exclusions), 0-100, required" },
  },
  required: [
    "gated_tasks_month",
    "review_minutes_per_task",
    "ops_usd_hour",
    "premium_usd_month",
    "uncovered_loss_pct",
  ],
  exampleQuery: {
    gated_tasks_month: "2000",
    review_minutes_per_task: "3",
    ops_usd_hour: "40",
    premium_usd_month: "1500",
    uncovered_loss_pct: "30",
  },
  outputSchema: {
    type: "object",
    properties: {
      review_labor_month_usd: { type: "number" },
      insured_total_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "insured_total_month_usd"],
  },
  outputExample: {
    review_labor_month_usd: 4000,
    insured_total_month_usd: 1950,
    verdict: "insure_autonomy",
    money_note:
      "agent liability fit: the insured cost of an agent mistake runs below the human sign-off bill - a policy is cheaper than a person approving every task",
    headline:
      "agent liability fit: reviewing 2000 gated tasks/month costs 4000 USD in labor; an agent liability policy at 1500 USD with 30% uncovered runs 1950 USD effectively",
    action:
      "insure the deployments, raise the autonomy dial on the gated flows, keep human review for the irreversible exceptions, and re-run this tool with real premium quotes",
    formula_note:
      "review_labor_month_usd = gated_tasks_month * review_minutes_per_task/60 * ops_usd_hour; insured_total_month_usd = premium_usd_month * (1 + uncovered_loss_pct/100); verdict = insure_autonomy if insured_total_month_usd < review_labor_month_usd, keep_review if insured_total_month_usd > 2*review_labor_month_usd, else insure_partial.",
  },
  validate(q) {
    const gated_tasks_month = Number(q?.gated_tasks_month);
    if (!Number.isInteger(gated_tasks_month) || gated_tasks_month < 0) return { ok: false, error: "GATED_TASKS_MONTH_INVALID (integer >= 0)" };
    const review_minutes_per_task = Number(q?.review_minutes_per_task);
    if (!Number.isFinite(review_minutes_per_task) || review_minutes_per_task < 0) return { ok: false, error: "REVIEW_MINUTES_PER_TASK_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const premium_usd_month = Number(q?.premium_usd_month);
    if (!Number.isFinite(premium_usd_month) || premium_usd_month < 0) return { ok: false, error: "PREMIUM_USD_MONTH_INVALID (number >= 0)" };
    const uncovered_loss_pct = Number(q?.uncovered_loss_pct);
    if (!Number.isFinite(uncovered_loss_pct) || uncovered_loss_pct < 0 || uncovered_loss_pct > 100) return { ok: false, error: "UNCOVERED_LOSS_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        gated_tasks_month,
        review_minutes_per_task,
        ops_usd_hour,
        premium_usd_month,
        uncovered_loss_pct,
      },
    };
  },
  run(v) {
    const check = agentLiabilityFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentLiabilityFit(check.value);
  },
};
