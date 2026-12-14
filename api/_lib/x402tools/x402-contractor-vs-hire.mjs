// x402-contractor-vs-hire: before an agent scales a contractor bench or a
// founder locks in their first employee, price the real trade - contractor
// hourly rate against fully-loaded employee salary (benefits overhead plus
// paid idle hours). Employees cost 130% of salary on paper but only show up
// for a util share of 160h; contractors bill every hour at 100%. One call
// answers "how many hours a month justify a hire": stay_contractor /
// revisit_quarterly / hire_employee. Pure math, no network. $0.002 USDC on
// Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function hireVerdict(hours, breakeven_hours, monthly_hours) {
  if (hours >= breakeven_hours && monthly_hours >= 120) return "hire_employee";
  if (hours < breakeven_hours * 0.6) return "stay_contractor";
  return "revisit_quarterly";
}

export function contractorVsHire({ monthly_hours, contractor_hourly_usd, employee_monthly_salary_usd, benefits_overhead_pct, util_pct } = {}) {
  const hours = Number(monthly_hours);
  const rate = Number(contractor_hourly_usd);
  const salary = Number(employee_monthly_salary_usd);
  const benefits = benefits_overhead_pct === undefined || benefits_overhead_pct === null || String(benefits_overhead_pct).trim() === "" ? 30 : Number(benefits_overhead_pct);
  const util = util_pct === undefined || util_pct === null || String(util_pct).trim() === "" ? 80 : Number(util_pct);

  const contractor_cost = r2(hours * rate);
  const employee_cost = r2(salary * (1 + benefits / 100));
  const employee_effective_hourly = r4(employee_cost / Math.max(1, (160 * util) / 100));
  const breakeven_hours = r1(employee_cost / rate);
  const verdict = hireVerdict(hours, breakeven_hours, hours);

  const copy = {
    hire_employee: {
      money_note: "contractor vs hire: at this volume the contractor bill clears the fully-loaded salary - every extra hour is margin you are paying away at 100% rates instead of salaried capacity",
      headline: `hire_employee: ${hours}h/month costs ${contractor_cost.toFixed(2)} USD as contractors vs ${employee_cost.toFixed(2)} USD fully-loaded salary - breakeven is ${breakeven_hours}h, you are past it`,
      action: `post the role - at ${hours}h/month the salaried employee is cheaper; keep a contractor on retainer only for the spike hours above ${breakeven_hours}h`,
    },
    stay_contractor: {
      money_note: "contractor vs hire: the hours are nowhere near the breakeven - a fully-loaded salary is fixed cost against demand that does not justify it yet",
      headline: `stay_contractor: ${hours}h/month costs ${contractor_cost.toFixed(2)} USD as contractors; a hire runs ${employee_cost.toFixed(2)} USD and breakeven sits at ${breakeven_hours}h - you are far below it`,
      action: `stay on contractors and re-run when monthly hours cross ${breakeven_hours} - the salary is dead weight below roughly ${Math.round(breakeven_hours * 0.6)}h`,
    },
    revisit_quarterly: {
      money_note: "contractor vs hire: hours are inside the gray zone - too many for pure contractor economics, too few for a clean hire case; the gap decides it",
      headline: `revisit_quarterly: ${hours}h/month costs ${contractor_cost.toFixed(2)} USD as contractors vs ${employee_cost.toFixed(2)} USD fully-loaded salary - breakeven is ${breakeven_hours}h and you sit in the gray zone`,
      action: `keep contractors, re-check quarterly - if billable hours climb past ${breakeven_hours} the math flips to a hire, below ${Math.round(breakeven_hours * 0.6)} it stays contractor`,
    },
  };

  return {
    contractor_cost,
    employee_cost,
    employee_effective_hourly,
    breakeven_hours,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const contractorVsHireTool = {
  slug: "x402-contractor-vs-hire",
  path: "/api/x402/x402-contractor-vs-hire",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Contractor vs Hire Math",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "Deel/Rippling math in one call: x402-contractor-vs-hire prices contractor hours against a fully-loaded salary (benefits overhead, paid idle hours at a util share of 160h) and returns the breakeven hour count. Use before scaling a bench or a first hire. Returns contractor_cost, employee_cost, breakeven_hours, verdict stay_contractor / revisit_quarterly / hire_employee. Pure math, no network. $0.002 on Base. Params: monthly_hours=, contractor_hourly_usd=, employee_monthly_salary_usd= required.",
  params: {
    monthly_hours: { description: "contractor hours billed per month, required, number > 0" },
    contractor_hourly_usd: { description: "contractor rate in USD per hour, required, number > 0" },
    employee_monthly_salary_usd: { description: "employee base salary per month in USD, required, number > 0" },
    benefits_overhead_pct: { description: "benefits + payroll overhead on salary in percent, default 30" },
    util_pct: { description: "productive share of the employee's paid 160h/month, default 80" },
  },
  required: ["monthly_hours", "contractor_hourly_usd", "employee_monthly_salary_usd"],
  exampleQuery: {
    monthly_hours: "100",
    contractor_hourly_usd: "55",
    employee_monthly_salary_usd: "6000",
    benefits_overhead_pct: "30",
    util_pct: "80",
  },
  outputSchema: {
    type: "object",
    properties: {
      contractor_cost: { type: "number" },
      employee_cost: { type: "number" },
      employee_effective_hourly: { type: "number" },
      breakeven_hours: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["contractor_cost", "employee_cost", "employee_effective_hourly", "breakeven_hours", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "contractor_cost": 5500,
      "employee_cost": 7800,
      "employee_effective_hourly": 60.9375,
      "breakeven_hours": 141.8,
      "verdict": "revisit_quarterly",
      "money_note": "contractor vs hire: hours are inside the gray zone - too many for pure contractor economics, too few for a clean hire case; the gap decides it",
      "headline": "revisit_quarterly: 100h/month costs 5500.00 USD as contractors vs 7800.00 USD fully-loaded salary - breakeven is 141.8h and you sit in the gray zone",
      "action": "keep contractors, re-check quarterly - if billable hours climb past 141.8 the math flips to a hire, below 85 it stays contractor"
    },
  validate(q) {
    if (q?.monthly_hours === undefined || String(q.monthly_hours).trim() === "") return { ok: false, error: "MONTHLY_HOURS_REQUIRED" };
    const hours = Number(q.monthly_hours);
    if (!Number.isFinite(hours) || hours <= 0) return { ok: false, error: "MONTHLY_HOURS_INVALID (NUMBER > 0)" };
    if (q?.contractor_hourly_usd === undefined || String(q.contractor_hourly_usd).trim() === "") return { ok: false, error: "CONTRACTOR_HOURLY_USD_REQUIRED" };
    const rate = Number(q.contractor_hourly_usd);
    if (!Number.isFinite(rate) || rate <= 0) return { ok: false, error: "CONTRACTOR_HOURLY_USD_INVALID (NUMBER > 0)" };
    if (q?.employee_monthly_salary_usd === undefined || String(q.employee_monthly_salary_usd).trim() === "") return { ok: false, error: "EMPLOYEE_MONTHLY_SALARY_USD_REQUIRED" };
    const salary = Number(q.employee_monthly_salary_usd);
    if (!Number.isFinite(salary) || salary <= 0) return { ok: false, error: "EMPLOYEE_MONTHLY_SALARY_USD_INVALID (NUMBER > 0)" };
    const benefitsRaw = q.benefits_overhead_pct;
    if (benefitsRaw !== undefined && String(benefitsRaw).trim() !== "") {
      const benefits = Number(benefitsRaw);
      if (!Number.isFinite(benefits) || benefits < 0 || benefits > 100) return { ok: false, error: "BENEFITS_OVERHEAD_PCT_INVALID (NUMBER 0-100)" };
    }
    const utilRaw = q.util_pct;
    if (utilRaw !== undefined && String(utilRaw).trim() !== "") {
      const util = Number(utilRaw);
      if (!Number.isFinite(util) || util < 0 || util > 100) return { ok: false, error: "UTIL_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      monthly_hours: hours,
      contractor_hourly_usd: rate,
      employee_monthly_salary_usd: salary,
      benefits_overhead_pct: benefitsRaw === undefined || String(benefitsRaw).trim() === "" ? 30 : Number(benefitsRaw),
      util_pct: utilRaw === undefined || String(utilRaw).trim() === "" ? 80 : Number(utilRaw),
    } };
  },
  async run(v) {
    return contractorVsHire(v);
  },
};

export default contractorVsHireTool;
