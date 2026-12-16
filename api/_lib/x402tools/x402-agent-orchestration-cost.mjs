// x402-agent-orchestration-cost: is a multi-agent pipeline worth its handoff
// overhead? The single-agent baseline, the pipeline cost with handoff token
// overhead, and a verdict, returning collapse_pipeline / trim_handoffs /
// keep_pipeline.

const round2 = (n) => Math.round(n * 100) / 100;

function agentOrchestrationCost(v) {
  const handoffs_per_task = Math.max(0, v.pipeline_agents - 1);
  const single_month_usd = round2(v.tasks_month * v.single_usd_per_task);
  const pipeline_usd_per_task = round2(v.single_usd_per_task * (1 + v.handoff_overhead_pct / 100 * handoffs_per_task));
  const pipeline_month_usd = round2(v.tasks_month * pipeline_usd_per_task);
  const overhead_month_usd = round2(pipeline_month_usd - single_month_usd);
  let verdict;
  if (overhead_month_usd > 0.3 * single_month_usd) verdict = "collapse_pipeline";
  else if (overhead_month_usd <= 0.1 * single_month_usd) verdict = "keep_pipeline";
  else verdict = "trim_handoffs";
  const copy = {
    collapse_pipeline: {
      money_note:
        "agent orchestration cost: handoff overhead eats over 30% on top of the single-agent baseline - the pipeline spends more context re-reading handoffs than doing work",
      action:
        "collapse the weakest links back into one capable agent, pass compact summaries instead of full transcripts between the agents that stay, and re-run this tool with the new handoff count",
    },
    trim_handoffs: {
      money_note:
        "agent orchestration cost: handoff overhead is real but survivable, between 10% and 30% of the baseline - the architecture works, the plumbing leaks a little",
      action:
        "cut one handoff from the pipeline (merge two nearby agents), shrink the context payload each handoff passes, and re-run this tool to push overhead under 10%",
    },
    keep_pipeline: {
      money_note:
        "agent orchestration cost: handoff overhead is under 10% of the single-agent baseline - specialization is paying for itself, keep the pipeline",
      action:
        "keep the architecture, watch the overhead share as task volume grows, and re-run this tool when you add the next agent to the pipeline",
    },
  };
  const headline = `agent orchestration cost: ${v.tasks_month} tasks/month on a ${v.pipeline_agents}-agent pipeline with ${handoffs_per_task} handoffs at ${v.handoff_overhead_pct}% overhead runs ${pipeline_month_usd} USD versus ${single_month_usd} USD single-agent, ${overhead_month_usd} USD/month of pure handoff overhead`;
  return {
    handoffs_per_task,
    single_month_usd,
    pipeline_month_usd,
    overhead_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "handoffs_per_task = max(0, pipeline_agents - 1); single_month_usd = tasks_month * single_usd_per_task; pipeline_usd_per_task = single_usd_per_task * (1 + handoff_overhead_pct/100 * handoffs_per_task); pipeline_month_usd = tasks_month * pipeline_usd_per_task; overhead_month_usd = pipeline_month_usd - single_month_usd; verdict = collapse_pipeline if overhead_month_usd > 0.3*single_month_usd, keep_pipeline if overhead_month_usd <= 0.1*single_month_usd, else trim_handoffs.",
  };
}

export const agentOrchestrationCostTool = {
  slug: "x402-agent-orchestration-cost",
  path: "/api/x402/x402-agent-orchestration-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Orchestration Cost",
  tags: ["agent-tools", "agentic-commerce", "cost"],
  description:
    "x402-agent-orchestration-cost: is a multi-agent pipeline worth its handoff overhead? The single-agent baseline, the pipeline cost with handoff token overhead and a verdict, returning collapse_pipeline / trim_handoffs / keep_pipeline. Params: tasks_month=, single_usd_per_task=, pipeline_agents=, handoff_overhead_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    tasks_month: { description: "tasks your agent pipeline runs per month, required" },
    single_usd_per_task: { description: "USD cost of one capable agent completing a task alone, required" },
    pipeline_agents: { description: "number of agents in the multi-agent pipeline, integer >= 1, required" },
    handoff_overhead_pct: { description: "extra cost per handoff from context re-reads, 0-100, required" },
  },
  required: [
    "tasks_month",
    "single_usd_per_task",
    "pipeline_agents",
    "handoff_overhead_pct",
  ],
  exampleQuery: {
    tasks_month: "1000",
    single_usd_per_task: "0.50",
    pipeline_agents: "4",
    handoff_overhead_pct: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      handoffs_per_task: { type: "number" },
      single_month_usd: { type: "number" },
      pipeline_month_usd: { type: "number" },
      overhead_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "overhead_month_usd"],
  },
  outputExample: {
    handoffs_per_task: 3,
    single_month_usd: 500,
    pipeline_month_usd: 730,
    overhead_month_usd: 230,
    verdict: "collapse_pipeline",
    money_note:
      "agent orchestration cost: handoff overhead eats over 30% on top of the single-agent baseline - the pipeline spends more context re-reading handoffs than doing work",
    headline:
      "agent orchestration cost: 1000 tasks/month on a 4-agent pipeline with 3 handoffs at 15% overhead runs 730 USD versus 500 USD single-agent, 230 USD/month of pure handoff overhead",
    action:
      "collapse the weakest links back into one capable agent, pass compact summaries instead of full transcripts between the agents that stay, and re-run this tool with the new handoff count",
    formula_note:
      "handoffs_per_task = max(0, pipeline_agents - 1); single_month_usd = tasks_month * single_usd_per_task; pipeline_usd_per_task = single_usd_per_task * (1 + handoff_overhead_pct/100 * handoffs_per_task); pipeline_month_usd = tasks_month * pipeline_usd_per_task; overhead_month_usd = pipeline_month_usd - single_month_usd; verdict = collapse_pipeline if overhead_month_usd > 0.3*single_month_usd, keep_pipeline if overhead_month_usd <= 0.1*single_month_usd, else trim_handoffs.",
  },
  validate(q) {
    const tasks_month = Number(q?.tasks_month);
    if (!Number.isInteger(tasks_month) || tasks_month < 0) return { ok: false, error: "TASKS_MONTH_INVALID (integer >= 0)" };
    const single_usd_per_task = Number(q?.single_usd_per_task);
    if (!Number.isFinite(single_usd_per_task) || single_usd_per_task < 0) return { ok: false, error: "SINGLE_USD_PER_TASK_INVALID (number >= 0)" };
    const pipeline_agents = Number(q?.pipeline_agents);
    if (!Number.isInteger(pipeline_agents) || pipeline_agents < 1) return { ok: false, error: "PIPELINE_AGENTS_INVALID (integer >= 1)" };
    const handoff_overhead_pct = Number(q?.handoff_overhead_pct);
    if (!Number.isFinite(handoff_overhead_pct) || handoff_overhead_pct < 0 || handoff_overhead_pct > 100) return { ok: false, error: "HANDOFF_OVERHEAD_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        tasks_month,
        single_usd_per_task,
        pipeline_agents,
        handoff_overhead_pct,
      },
    };
  },
  run(v) {
    const check = agentOrchestrationCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentOrchestrationCost(check.value);
  },
};
