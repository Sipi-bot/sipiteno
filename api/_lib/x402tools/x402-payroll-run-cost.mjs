// x402-payroll-run-cost: before an agent takes over payroll for a small team,
// price the monthly run three ways - manual admin minutes at full rate, a
// Gusto/Patriot-style SaaS fee plus half the manual touch, and an agent run
// fee plus only a tenth of it. One call answers "is payroll automation worth
// it or is my own time still the cheapest engine": run_payroll_by_agent /
// keep_saas / stay_manual. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function payrollVerdict(manual_cost, saas_total, agent_total) {
  if (agent_total < saas_total && agent_total < manual_cost) return "run_payroll_by_agent";
  if (manual_cost <= saas_total && manual_cost <= agent_total) return "stay_manual";
  return "keep_saas";
}

export function payrollRunCost({ employees, payroll_runs_per_month, manual_minutes_per_run, admin_hourly_usd, saas_cost_per_run_usd, agent_run_cost_usd } = {}) {
  const heads = Number(employees);
  const runs = Number(payroll_runs_per_month);
  const minutes = Number(manual_minutes_per_run);
  const hourly = Number(admin_hourly_usd);
  const saasCost = Number(saas_cost_per_run_usd) || 0;
  const agentCost = Number(agent_run_cost_usd) || 0;

  const manualMinutesRaw = runs * minutes / 60 * hourly;
  const manual_cost = r2(manualMinutesRaw);
  const saas_total = r2(runs * saasCost + manualMinutesRaw * 0.5);
  const agent_total = r2(runs * agentCost + manualMinutesRaw * 0.1);

  const best = r2(Math.min(manual_cost, saas_total, agent_total));
  const worst = Math.max(manual_cost, saas_total, agent_total);
  const saving = r2(worst - best);
  const per_run_best = r2(best / runs);
  const verdict = payrollVerdict(manual_cost, saas_total, agent_total);

  const copy = {
    run_payroll_by_agent: {
      money_note: "payroll cost: manual runs burn admin hours at full rate, SaaS halves the touch but bills per run, and an agent run costs its fee plus a tenth of the manual time - here the agent lane is cheapest, so drop the vendor and keep the process",
      headline: `run_payroll_by_agent: agent ${agent_total.toFixed(2)} USD/month vs SaaS ${saas_total.toFixed(2)} vs manual ${manual_cost.toFixed(2)} for ${heads} employees - save ${saving.toFixed(2)}/month at ${per_run_best.toFixed(2)} per run`,
      action: "hand the run to the agent - keep one manual run per quarter as a control and re-run this cost check when headcount or hourly rates change",
    },
    keep_saas: {
      money_note: "payroll cost: the SaaS fee plus half the manual touch still beats the agent lane at this headcount - the agent is cheap per run but your admin minutes dominate, so the vendor earns its keep for now",
      headline: `keep_saas: SaaS ${saas_total.toFixed(2)} USD/month beats agent ${agent_total.toFixed(2)} and manual ${manual_cost.toFixed(2)} for ${heads} employees`,
      action: "stay on the SaaS - re-price when headcount or run frequency grows enough for the agent's low per-run cost to cross under the subscription",
    },
    stay_manual: {
      money_note: "payroll cost: at this run volume neither vendor pays for itself - the admin minutes cost less than any per-run fee, so your own time is the cheapest payroll engine you have",
      headline: `stay_manual: manual ${manual_cost.toFixed(2)} USD/month is at or under SaaS ${saas_total.toFixed(2)} and agent ${agent_total.toFixed(2)} for ${heads} employees`,
      action: "keep running payroll by hand - revisit once runs per month or headcount rise enough that a per-run fee beats admin minutes",
    },
  };

  return {
    employees: heads,
    manual_cost,
    saas_total,
    agent_total,
    best,
    saving,
    per_run_best,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const payrollRunCostTool = {
  slug: "x402-payroll-run-cost",
  path: "/api/x402/x402-payroll-run-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payroll Run Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 payroll run cost calculator: Before an agent takes over payroll, x402-payroll-run-cost prices the monthly run three ways: manual admin minutes at full rate, a Gusto-style SaaS fee plus half the manual touch, and an agent fee plus a tenth of it. Returns manual_cost, saas_total, agent_total, saving, per_run_best, run_payroll_by_agent / keep_saas / stay_manual. Pure math. $0.002 on Base. Params: employees=, payroll_runs_per_month=, manual_minutes_per_run=, admin_hourly_usd=, saas_cost_per_run_usd=, agent_run_cost_usd=.",
  params: {
    employees: { description: "employees on payroll, required, integer >= 1" },
    payroll_runs_per_month: { description: "payroll runs per month, required, integer >= 1" },
    manual_minutes_per_run: { description: "admin minutes per manual run, required, number > 0" },
    admin_hourly_usd: { description: "admin hourly rate in USD, required, number > 0" },
    saas_cost_per_run_usd: { description: "payroll SaaS fee per run in USD, default 20" },
    agent_run_cost_usd: { description: "agent cost per run in USD, default 2" },
  },
  required: ["employees", "payroll_runs_per_month", "manual_minutes_per_run", "admin_hourly_usd"],
  exampleQuery: {
    employees: "12",
    payroll_runs_per_month: "2",
    manual_minutes_per_run: "90",
    admin_hourly_usd: "38",
    saas_cost_per_run_usd: "20",
    agent_run_cost_usd: "2",
  },
  outputSchema: {
    type: "object",
    properties: {
      employees: { type: "number" },
      manual_cost: { type: "number" },
      saas_total: { type: "number" },
      agent_total: { type: "number" },
      best: { type: "number" },
      saving: { type: "number" },
      per_run_best: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["employees", "manual_cost", "saas_total", "agent_total", "best", "saving", "per_run_best", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "employees": 12,
      "manual_cost": 114,
      "saas_total": 97,
      "agent_total": 15.4,
      "best": 15.4,
      "saving": 98.6,
      "per_run_best": 7.7,
      "verdict": "run_payroll_by_agent",
      "money_note": "payroll cost: manual runs burn admin hours at full rate, SaaS halves the touch but bills per run, and an agent run costs its fee plus a tenth of the manual time - here the agent lane is cheapest, so drop the vendor and keep the process",
      "headline": "run_payroll_by_agent: agent 15.40 USD/month vs SaaS 97.00 vs manual 114.00 for 12 employees - save 98.60/month at 7.70 per run",
      "action": "hand the run to the agent - keep one manual run per quarter as a control and re-run this cost check when headcount or hourly rates change"
    },
  validate(q) {
    if (q?.employees === undefined || String(q.employees).trim() === "") return { ok: false, error: "EMPLOYEES_REQUIRED" };
    const employees = Number(q.employees);
    if (!Number.isInteger(employees) || employees < 1) return { ok: false, error: "EMPLOYEES_INVALID (INTEGER >= 1)" };
    if (q?.payroll_runs_per_month === undefined || String(q.payroll_runs_per_month).trim() === "") return { ok: false, error: "PAYROLL_RUNS_PER_MONTH_REQUIRED" };
    const runs = Number(q.payroll_runs_per_month);
    if (!Number.isInteger(runs) || runs < 1) return { ok: false, error: "PAYROLL_RUNS_PER_MONTH_INVALID (INTEGER >= 1)" };
    const minutesRaw = q.manual_minutes_per_run;
    if (minutesRaw === undefined || String(minutesRaw).trim() === "") return { ok: false, error: "MANUAL_MINUTES_PER_RUN_REQUIRED" };
    const minutes = Number(minutesRaw);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "MANUAL_MINUTES_PER_RUN_INVALID (POSITIVE NUMBER)" };
    const hourlyRaw = q.admin_hourly_usd;
    if (hourlyRaw === undefined || String(hourlyRaw).trim() === "") return { ok: false, error: "ADMIN_HOURLY_USD_REQUIRED" };
    const hourly = Number(hourlyRaw);
    if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "ADMIN_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    const saasRaw = q.saas_cost_per_run_usd;
    if (saasRaw !== undefined && String(saasRaw).trim() !== "") {
      const saas = Number(saasRaw);
      if (!Number.isFinite(saas) || saas < 0) return { ok: false, error: "SAAS_COST_PER_RUN_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const agentRaw = q.agent_run_cost_usd;
    if (agentRaw !== undefined && String(agentRaw).trim() !== "") {
      const agent = Number(agentRaw);
      if (!Number.isFinite(agent) || agent < 0) return { ok: false, error: "AGENT_RUN_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      employees,
      payroll_runs_per_month: runs,
      manual_minutes_per_run: minutes,
      admin_hourly_usd: hourly,
      saas_cost_per_run_usd: saasRaw === undefined || String(saasRaw).trim() === "" ? 20 : Number(saasRaw),
      agent_run_cost_usd: agentRaw === undefined || String(agentRaw).trim() === "" ? 2 : Number(agentRaw),
    } };
  },
  async run(v) {
    return payrollRunCost(v);
  },
};

export default payrollRunCostTool;
