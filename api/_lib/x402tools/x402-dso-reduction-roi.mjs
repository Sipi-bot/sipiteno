// x402-dso-reduction-roi: before an agent advising a B2B invoicing team picks
// "buy a dunning tool" or "hand receivables to a factoring line", price the
// cash acceleration from cutting DSO. Every day shaved off DSO frees
// revenue/30 in trapped cash; the benefit is opportunity yield on that cash
// plus a late-fee recovery proxy, against dunning labor and a factoring fee.
// One call answers "is this a dunning problem or a financing problem":
// use_factoring / tune_dunning / cashflow_healthy. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function dsoVerdict(dso_delta_days, factoring_cost_if_used_usd, gross_monthly_benefit_usd) {
  if (dso_delta_days < 5) return "cashflow_healthy";
  if (dso_delta_days <= 15) return "tune_dunning";
  if (factoring_cost_if_used_usd < gross_monthly_benefit_usd) return "use_factoring";
  return "tune_dunning";
}

export function dsoReductionRoi({ monthly_invoiced_revenue_usd, current_dso_days, target_dso_days, factoring_fee_pct, dunning_labor_hours, ops_hourly_usd } = {}) {
  const revenue = Number(monthly_invoiced_revenue_usd);
  const current = Number(current_dso_days);
  const target = Number(target_dso_days);
  const fee = Number(factoring_fee_pct) || 1.5;
  const hours = Number(dunning_labor_hours) || 4;
  const hourly = Number(ops_hourly_usd) || 35;

  const delta = current - target;
  const cash_released = r2((revenue * delta) / 30);
  const late_fee_recovery = r2(revenue * 0.005);
  const annualized_benefit = r2(cash_released * 12 * 0.08 + late_fee_recovery);
  const gross_monthly_benefit = r2(annualized_benefit / 12);
  const dunning_cost = r2(hours * hourly);
  const factoring_cost_if_used = r2((revenue * fee) / 100);
  const verdict = dsoVerdict(delta, factoring_cost_if_used, gross_monthly_benefit);
  const factoring_used = verdict === "use_factoring";
  const net_monthly = r2(gross_monthly_benefit - dunning_cost - (factoring_used ? factoring_cost_if_used : 0));

  const copy = {
    use_factoring: {
      money_note: "dso reduction roi: the dso gap is over 15 days and the factoring fee is a fraction of the monthly benefit - hand new receivables to a factoring line or credit-checkout provider and take the cash now instead of waiting on net-60 customers",
      headline: `use_factoring: cutting dso ${current.toFixed(0)}->${target.toFixed(0)} days releases ${cash_released.toFixed(2)} USD now - annualized benefit ${annualized_benefit.toFixed(2)} USD, dunning ${dunning_cost.toFixed(2)} USD/mo, factoring fee ${factoring_cost_if_used.toFixed(2)} USD/mo, net ${net_monthly.toFixed(2)} USD/mo`,
      action: `factor the receivables at ${fee.toFixed(2)}% and keep dunning on the side; re-run if the factoring fee quote rises above ${gross_monthly_benefit.toFixed(2)} USD per month of revenue`,
    },
    tune_dunning: {
      money_note: "dso reduction roi: a 5-15 day dso gap is a dunning problem, not a financing problem - automated reminders, card-on-file checkout and deposit terms beat a factor's monthly haircut at this margin",
      headline: `tune_dunning: cutting dso ${current.toFixed(0)}->${target.toFixed(0)} days releases ${cash_released.toFixed(2)} USD now - annualized benefit ${annualized_benefit.toFixed(2)} USD against ${dunning_cost.toFixed(2)} USD/mo of dunning labor, net ${net_monthly.toFixed(2)} USD/mo`,
      action: "automate reminder cadence and move new customers to card or checkout-style payment terms; re-run with the projected dso after two dunning cycles before considering a factor",
    },
    cashflow_healthy: {
      money_note: "dso reduction roi: the gap between current and target dso is under 5 days - collection is already tight and the released cash barely clears the dunning labor, so hold the current process and spend the hours elsewhere",
      headline: `cashflow_healthy: dso ${current.toFixed(0)}->${target.toFixed(0)} days is only a ${delta.toFixed(0)}-day gap releasing ${cash_released.toFixed(2)} USD - annualized benefit ${annualized_benefit.toFixed(2)} USD, net ${net_monthly.toFixed(2)} USD/mo`,
      action: "keep the current collection process; re-run only if customers drift past terms and the dso gap widens past 5 days",
    },
  };

  return {
    cash_released_usd: cash_released,
    late_fee_recovery_usd: late_fee_recovery,
    annualized_benefit_usd: annualized_benefit,
    gross_monthly_benefit_usd: gross_monthly_benefit,
    dunning_cost_usd: dunning_cost,
    factoring_cost_if_used_usd: factoring_cost_if_used,
    net_monthly_usd: net_monthly,
    dso_delta_days: delta,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const dsoReductionRoiTool = {
  slug: "x402-dso-reduction-roi",
  path: "/api/x402/x402-dso-reduction-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno DSO Reduction ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-dso-reduction-roi prices cash acceleration from cutting DSO: released cash, annualized opportunity and late-fee recovery, dunning labor, factoring fee, net monthly. Use when an invoicing team weighs dunning vs factoring. Returns cash_released_usd, annualized_benefit_usd, net_monthly_usd, use_factoring / tune_dunning / cashflow_healthy. Pure math. $0.002 on Base. Params: revenue, current_dso_days, target_dso_days (required), factoring_fee_pct=, dunning_labor_hours=, ops_hourly_usd=.",
  params: {
    monthly_invoiced_revenue_usd: { description: "invoiced revenue per month in USD, required, > 0" },
    current_dso_days: { description: "current days sales outstanding, required, > 0" },
    target_dso_days: { description: "target days sales outstanding, required, > current_dso_days" },
    factoring_fee_pct: { description: "factoring fee as percent of revenue per month, default 1.5" },
    dunning_labor_hours: { description: "monthly hours spent on collections labor, default 4" },
    ops_hourly_usd: { description: "ops team hourly rate in USD, default 35" },
  },
  required: ["monthly_invoiced_revenue_usd", "current_dso_days", "target_dso_days"],
  exampleQuery: {
    monthly_invoiced_revenue_usd: "120000",
    current_dso_days: "45",
    target_dso_days: "30",
    factoring_fee_pct: "1.5",
    dunning_labor_hours: "4",
    ops_hourly_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      cash_released_usd: { type: "number" },
      late_fee_recovery_usd: { type: "number" },
      annualized_benefit_usd: { type: "number" },
      gross_monthly_benefit_usd: { type: "number" },
      dunning_cost_usd: { type: "number" },
      factoring_cost_if_used_usd: { type: "number" },
      net_monthly_usd: { type: "number" },
      dso_delta_days: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["cash_released_usd", "late_fee_recovery_usd", "annualized_benefit_usd", "gross_monthly_benefit_usd", "dunning_cost_usd", "factoring_cost_if_used_usd", "net_monthly_usd", "dso_delta_days", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "cash_released_usd": 60000,
      "late_fee_recovery_usd": 600,
      "annualized_benefit_usd": 58200,
      "gross_monthly_benefit_usd": 4850,
      "dunning_cost_usd": 140,
      "factoring_cost_if_used_usd": 1800,
      "net_monthly_usd": 4710,
      "dso_delta_days": 15,
      "verdict": "tune_dunning",
      "money_note": "dso reduction roi: a 5-15 day dso gap is a dunning problem, not a financing problem - automated reminders, card-on-file checkout and deposit terms beat a factor's monthly haircut at this margin",
      "headline": "tune_dunning: cutting dso 45->30 days releases 60000.00 USD now - annualized benefit 58200.00 USD against 140.00 USD/mo of dunning labor, net 4710.00 USD/mo",
      "action": "automate reminder cadence and move new customers to card or checkout-style payment terms; re-run with the projected dso after two dunning cycles before considering a factor"
    },
  validate(q) {
    if (q?.monthly_invoiced_revenue_usd === undefined || String(q.monthly_invoiced_revenue_usd).trim() === "") return { ok: false, error: "MONTHLY_INVOICED_REVENUE_USD_REQUIRED" };
    const revenue = Number(q.monthly_invoiced_revenue_usd);
    if (!Number.isFinite(revenue) || revenue <= 0) return { ok: false, error: "MONTHLY_INVOICED_REVENUE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.current_dso_days === undefined || String(q.current_dso_days).trim() === "") return { ok: false, error: "CURRENT_DSO_DAYS_REQUIRED" };
    const current = Number(q.current_dso_days);
    if (!Number.isFinite(current) || current <= 0) return { ok: false, error: "CURRENT_DSO_DAYS_INVALID (POSITIVE NUMBER)" };
    if (q?.target_dso_days === undefined || String(q.target_dso_days).trim() === "") return { ok: false, error: "TARGET_DSO_DAYS_REQUIRED" };
    const target = Number(q.target_dso_days);
    if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "TARGET_DSO_DAYS_INVALID (POSITIVE NUMBER)" };
    if (target >= current) return { ok: false, error: "TARGET_DSO_DAYS_INVALID (MUST BE BELOW CURRENT_DSO_DAYS)" };
    const feeRaw = q.factoring_fee_pct;
    if (feeRaw !== undefined && String(feeRaw).trim() !== "") {
      const fee = Number(feeRaw);
      if (!Number.isFinite(fee) || fee < 0) return { ok: false, error: "FACTORING_FEE_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hoursRaw = q.dunning_labor_hours;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "DUNNING_LABOR_HOURS_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.ops_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_invoiced_revenue_usd: revenue,
      current_dso_days: current,
      target_dso_days: target,
      factoring_fee_pct: feeRaw === undefined || String(feeRaw).trim() === "" ? 1.5 : Number(feeRaw),
      dunning_labor_hours: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 4 : Number(hoursRaw),
      ops_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return dsoReductionRoi(v);
  },
};

export default dsoReductionRoiTool;
