// x402-human-vs-agent-cost: before you hire for a repetitive task,
// price what the task already costs in human time. Human minutes
// times hourly rate against what an agent charges per run: monthly
// cost of both sides, the savings, the hours freed, and a verdict
// that says whether the agent actually wins. Offline arithmetic.
// Send human_minutes=, human_hourly_usd=, runs_per_month=,
// agent_cost_per_run=. $0.002 USDC on Base.
// Preview at /api/x402/x402-human-vs-agent-cost-preview.

const r6 = (x) => Math.round(x * 1000000) / 1000000;
const r2 = (x) => Math.round(x * 100) / 100;

export const humanVsAgentCostTool = {
  slug: "x402-human-vs-agent-cost",
  path: "/api/x402/x402-human-vs-agent-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Human vs Agent Cost",
  tags: ["agents", "cost", "roi"],
  description:
    "Price the hire before you make it: what a repetitive task costs in human minutes times hourly rate vs what an agent charges per run, monthly savings, hours freed, and a verdict. Offline arithmetic. Send human_minutes=, human_hourly_usd=, runs_per_month=, agent_cost_per_run=. $0.002 USDC on Base. Preview at /api/x402/x402-human-vs-agent-cost-preview.",
  params: {
    human_minutes: { description: "minutes a human needs per run of the task" },
    human_hourly_usd: { description: "human hourly cost, USD" },
    runs_per_month: { description: "how often the task runs per month" },
    agent_cost_per_run: { description: "agent cost per run, USD" },
  },
  required: ["human_minutes", "human_hourly_usd", "runs_per_month", "agent_cost_per_run"],
  exampleQuery: { human_minutes: "45", human_hourly_usd: "30", runs_per_month: "200", agent_cost_per_run: "0.05" },
  outputSchema: { type: "object", properties: { savings_monthly_usd: { type: "number" }, "human_per_run_usd": { "type": "number" }, "human_monthly_usd": { "type": "number" }, "agent_monthly_usd": { "type": "number" }, "savings_pct": { "type": "number" }, "hours_freed_monthly": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "human_per_run_usd": 22.5,
      "human_monthly_usd": 4500,
      "agent_monthly_usd": 10,
      "savings_monthly_usd": 4490,
      "savings_pct": 99.8,
      "hours_freed_monthly": 150,
      "money_note": "human: $22.5/run = $4500/month vs agent $10/month = $4490/month saved (99.8%)",
      "action": "agent wins clearly: $4490/month saved (99.8%), 150 human hours freed"
    },
  validate(q) {
    for (const k of ["human_minutes", "human_hourly_usd", "runs_per_month", "agent_cost_per_run"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const minutes = Number(q.human_minutes);
    const hourly = Number(q.human_hourly_usd);
    const runs = Number(q.runs_per_month);
    const agent = Number(q.agent_cost_per_run);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "human_minutes_invalid" };
    if (!Number.isFinite(hourly) || hourly < 0) return { ok: false, error: "human_hourly_usd_invalid" };
    if (!Number.isFinite(runs) || runs < 0) return { ok: false, error: "runs_per_month_invalid" };
    if (!Number.isFinite(agent) || agent < 0) return { ok: false, error: "agent_cost_per_run_invalid" };
    return { ok: true, value: { minutes, hourly, runs, agent } };
  },
  async run(v) {
    const humanPerRun = r6((v.minutes / 60) * v.hourly);
    const humanMonthly = r2(humanPerRun * v.runs);
    const agentMonthly = r2(v.agent * v.runs);
    const hoursFreed = r6((v.minutes * v.runs) / 60);
    if (agentMonthly >= humanMonthly) {
      return { ok: true, result: {
        human_per_run_usd: humanPerRun, human_monthly_usd: humanMonthly,
        agent_monthly_usd: agentMonthly, savings_monthly_usd: 0,
        savings_pct: 0, hours_freed_monthly: hoursFreed,
        money_note: `agent at $${agentMonthly}/month is not cheaper than a human at $${humanMonthly}/month for this task`,
        action: "keep the human: the agent does not win on cost here, look for a higher-volume or more repetitive task first",
      } };
    }
    const savings = r2(humanMonthly - agentMonthly);
    const pct = Math.round((savings / humanMonthly) * 1000) / 10;
    const verdict = pct >= 80
      ? `agent wins clearly: $${savings}/month saved (${pct}%), ${hoursFreed} human hours freed`
      : pct >= 40
        ? `agent wins: $${savings}/month saved (${pct}%), ${hoursFreed} human hours freed`
        : `too close to call: only ${pct}% saved, $${savings}/month; automate only if the freed ${hoursFreed}h matters more than the margin`;
    return { ok: true, result: {
      human_per_run_usd: humanPerRun, human_monthly_usd: humanMonthly,
      agent_monthly_usd: agentMonthly, savings_monthly_usd: savings,
      savings_pct: pct, hours_freed_monthly: hoursFreed,
      money_note: `human: $${humanPerRun}/run = $${humanMonthly}/month vs agent $${agentMonthly}/month = $${savings}/month saved (${pct}%)`,
      action: verdict,
    } };
  },
};
