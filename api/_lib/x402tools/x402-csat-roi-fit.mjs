// x402-csat-roi-fit: before a CFO approves a Delighted/Qualtrics-style survey
// program plus a fix budget, price the churn it can claw back - each 10pt CSAT
// gain drops monthly churn by churn_sensitivity_pct points, so the lift from
// csat_now to csat_target converts to monthly churn revenue saved, minus the
// survey program and fix budgets. One call answers "fund the program, just fix
// the top tickets, or leave CSAT alone": invest_csat / fix_top_tickets /
// csat_healthy. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function csatRoiVerdict(csat_gain_pts, revenue_saved_monthly, total_cost_monthly) {
  const gain = Number(csat_gain_pts);
  const saved = Number(revenue_saved_monthly);
  const cost = Number(total_cost_monthly);
  if (!Number.isFinite(gain) || gain <= 0) return "csat_healthy";
  if (!Number.isFinite(saved) || saved <= 0) return "csat_healthy";
  if (saved >= 2 * cost) return "invest_csat";
  return "fix_top_tickets";
}

export function csatRoiFit({
  customers,
  arpu_usd,
  csat_now_pct,
  csat_target_pct,
  survey_program_cost_usd,
  fix_budget_usd_monthly,
  churn_sensitivity_pct,
  churn_now_pct,
} = {}) {
  const n = Number(customers);
  const arpu = Number(arpu_usd);
  const now = Number(csat_now_pct);
  const target = Number(csat_target_pct);
  const surveyCost = Number(survey_program_cost_usd) || 0;
  const fixBudget = Number(fix_budget_usd_monthly) || 0;
  const sensitivity = Number(churn_sensitivity_pct);
  const churnNow = Number(churn_now_pct);

  const mrr = n * arpu;
  const csat_gain_pts = Math.max(0, target - now);
  const churn_rate_drop_pct = r2((csat_gain_pts / 10) * sensitivity);
  const churn_rate_at_target_pct = Math.max(0, r2(churnNow - (csat_gain_pts / 10) * sensitivity));
  const churn_revenue_at_current = r2(mrr * (churnNow / 100));
  const churn_revenue_at_target = r2(mrr * (churn_rate_at_target_pct / 100));
  const revenue_saved_monthly = r2(churn_revenue_at_current - churn_revenue_at_target);
  const revenue_saved_annual = r2(revenue_saved_monthly * 12);
  const total_cost_monthly = r2(surveyCost + fixBudget);
  const net_benefit_monthly = r2(revenue_saved_monthly - total_cost_monthly);
  const roi_multiple = total_cost_monthly > 0 ? r2(revenue_saved_monthly / total_cost_monthly) : 0;
  const verdict = csatRoiVerdict(csat_gain_pts, revenue_saved_monthly, total_cost_monthly);

  const copy = {
    invest_csat: {
      money_note: "csat roi fit: the churn revenue unlocked by lifting CSAT clears the program plus fix budget at a 2x hurdle - every dollar spent on surveys and fixes returns at least two in saved churn, so fund it",
      headline: `invest_csat: lifting CSAT ${now.toFixed(2)} -> ${target.toFixed(2)} (+${csat_gain_pts.toFixed(2)} pts) drops churn ${churnNow.toFixed(2)}% -> ${churn_rate_at_target_pct.toFixed(2)}% and saves ${revenue_saved_monthly.toFixed(2)} USD/month (${revenue_saved_annual.toFixed(2)} USD/yr) against ${total_cost_monthly.toFixed(2)} USD/month cost - net ${net_benefit_monthly.toFixed(2)}, ${roi_multiple.toFixed(2)}x`,
      action: "approve the survey program and fix budget together; re-run quarterly with measured churn, since churn_sensitivity_pct is the one assumption worth replacing with your own cohort data",
    },
    fix_top_tickets: {
      money_note: "csat roi fit: the full survey program plus fixes does not clear a 2x hurdle on saved churn - skip the platform spend and redirect budget to fixing the top detractor tickets, which is where the same dollars work harder",
      headline: `fix_top_tickets: lifting CSAT ${now.toFixed(2)} -> ${target.toFixed(2)} (+${csat_gain_pts.toFixed(2)} pts) saves ${revenue_saved_monthly.toFixed(2)} USD/month against ${total_cost_monthly.toFixed(2)} USD/month cost - net ${net_benefit_monthly.toFixed(2)}, only ${roi_multiple.toFixed(2)}x (under the 2x hurdle)`,
      action: "cut the survey program line, keep a lean fix budget aimed at the top detractor ticket drivers, and re-run once churn sensitivity is measured rather than assumed",
    },
    csat_healthy: {
      money_note: csat_gain_pts <= 0
        ? "csat roi fit: current CSAT already sits at or above target, so there is no lift to buy - spending survey dollars here is cost without churn upside"
        : "csat roi fit: at this churn sensitivity the CSAT lift moves no churn revenue, so the program cannot pay for itself - spend nothing until sensitivity is proven",
      headline: csat_gain_pts <= 0
        ? `csat_healthy: CSAT ${now.toFixed(2)} already meets the ${target.toFixed(2)} target (0 pts of lift) - no churn to claw back, ${revenue_saved_monthly.toFixed(2)} USD/month saved`
        : `csat_healthy: the +${csat_gain_pts.toFixed(2)} pt CSAT lift saves ${revenue_saved_monthly.toFixed(2)} USD/month at this sensitivity - nothing to fund`,
      action: csat_gain_pts <= 0
        ? "hold the budget; revisit only if the CSAT target is raised or churn ticks up and support volume starts climbing"
        : "hold the budget until churn_sensitivity_pct is grounded in real cohort data; a survey program cannot be justified on a zero-sensitivity assumption",
    },
  };

  const chosen = copy[verdict];

  return {
    csat_gain_pts,
    churn_rate_drop_pct,
    churn_rate_at_target_pct,
    churn_revenue_at_current,
    churn_revenue_at_target,
    revenue_saved_monthly,
    revenue_saved_annual,
    total_cost_monthly,
    net_benefit_monthly,
    roi_multiple,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const csatRoiFitTool = {
  slug: "x402-csat-roi-fit",
  path: "/api/x402/x402-csat-roi-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CSAT ROI Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-csat-roi-fit prices a CSAT survey program before the CFO signs: churn points shed per 10pt CSAT gain, churn revenue at current vs target CSAT, monthly revenue saved, net after survey program plus fix budgets. Verdict invest_csat / fix_top_tickets / csat_healthy. Pure math, no network. $0.002 on Base. Params: customers=, arpu_usd=, csat_now_pct=, csat_target_pct=, survey_program_cost_usd=, fix_budget_usd_monthly=, churn_sensitivity_pct=, churn_now_pct=.",
  params: {
    customers: { description: "active paying customers, required, integer >= 1" },
    arpu_usd: { description: "average revenue per user per month in USD, required, > 0" },
    csat_now_pct: { description: "current CSAT score in %, required, 0..100" },
    csat_target_pct: { description: "target CSAT score in %, required, 0..100" },
    survey_program_cost_usd: { description: "monthly survey program cost in USD (Delighted/Qualtrics-tier analog), default 0" },
    fix_budget_usd_monthly: { description: "monthly budget for fixes driven by feedback in USD, default 0" },
    churn_sensitivity_pct: { description: "percentage-point drop in monthly churn per 10pt CSAT gain, default 2" },
    churn_now_pct: { description: "current monthly churn rate in %, default 5" },
  },
  required: ["customers", "arpu_usd", "csat_now_pct", "csat_target_pct"],
  exampleQuery: {
    customers: "800",
    arpu_usd: "59",
    csat_now_pct: "62",
    csat_target_pct: "80",
    survey_program_cost_usd: "120",
    fix_budget_usd_monthly: "350",
    churn_sensitivity_pct: "2.5",
    churn_now_pct: "6",
  },
  outputSchema: {
    type: "object",
    properties: {
      csat_gain_pts: { type: "number" },
      churn_rate_drop_pct: { type: "number" },
      churn_rate_at_target_pct: { type: "number" },
      churn_revenue_at_current: { type: "number" },
      churn_revenue_at_target: { type: "number" },
      revenue_saved_monthly: { type: "number" },
      revenue_saved_annual: { type: "number" },
      total_cost_monthly: { type: "number" },
      net_benefit_monthly: { type: "number" },
      roi_multiple: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["csat_gain_pts", "churn_rate_drop_pct", "churn_rate_at_target_pct", "churn_revenue_at_current", "churn_revenue_at_target", "revenue_saved_monthly", "revenue_saved_annual", "total_cost_monthly", "net_benefit_monthly", "roi_multiple", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "csat_gain_pts": 18,
      "churn_rate_drop_pct": 4.5,
      "churn_rate_at_target_pct": 1.5,
      "churn_revenue_at_current": 2832,
      "churn_revenue_at_target": 708,
      "revenue_saved_monthly": 2124,
      "revenue_saved_annual": 25488,
      "total_cost_monthly": 470,
      "net_benefit_monthly": 1654,
      "roi_multiple": 4.52,
      "verdict": "invest_csat",
      "money_note": "csat roi fit: the churn revenue unlocked by lifting CSAT clears the program plus fix budget at a 2x hurdle - every dollar spent on surveys and fixes returns at least two in saved churn, so fund it",
      "headline": "invest_csat: lifting CSAT 62.00 -> 80.00 (+18.00 pts) drops churn 6.00% -> 1.50% and saves 2124.00 USD/month (25488.00 USD/yr) against 470.00 USD/month cost - net 1654.00, 4.52x",
      "action": "approve the survey program and fix budget together; re-run quarterly with measured churn, since churn_sensitivity_pct is the one assumption worth replacing with your own cohort data"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.arpu_usd === undefined || String(q.arpu_usd).trim() === "") return { ok: false, error: "ARPU_USD_REQUIRED" };
    const arpu = Number(q.arpu_usd);
    if (!Number.isFinite(arpu) || arpu <= 0) return { ok: false, error: "ARPU_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.csat_now_pct === undefined || String(q.csat_now_pct).trim() === "") return { ok: false, error: "CSAT_NOW_PCT_REQUIRED" };
    const csatNow = Number(q.csat_now_pct);
    if (!Number.isFinite(csatNow) || csatNow < 0 || csatNow > 100) return { ok: false, error: "CSAT_NOW_PCT_INVALID (NUMBER 0..100)" };
    if (q?.csat_target_pct === undefined || String(q.csat_target_pct).trim() === "") return { ok: false, error: "CSAT_TARGET_PCT_REQUIRED" };
    const csatTarget = Number(q.csat_target_pct);
    if (!Number.isFinite(csatTarget) || csatTarget < 0 || csatTarget > 100) return { ok: false, error: "CSAT_TARGET_PCT_INVALID (NUMBER 0..100)" };
    const surveyRaw = q.survey_program_cost_usd;
    if (surveyRaw !== undefined && String(surveyRaw).trim() !== "") {
      const survey = Number(surveyRaw);
      if (!Number.isFinite(survey) || survey < 0) return { ok: false, error: "SURVEY_PROGRAM_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const fixRaw = q.fix_budget_usd_monthly;
    if (fixRaw !== undefined && String(fixRaw).trim() !== "") {
      const fix = Number(fixRaw);
      if (!Number.isFinite(fix) || fix < 0) return { ok: false, error: "FIX_BUDGET_USD_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const sensRaw = q.churn_sensitivity_pct;
    if (sensRaw !== undefined && String(sensRaw).trim() !== "") {
      const sens = Number(sensRaw);
      if (!Number.isFinite(sens) || sens < 0) return { ok: false, error: "CHURN_SENSITIVITY_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const churnRaw = q.churn_now_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "CHURN_NOW_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      customers,
      arpu_usd: arpu,
      csat_now_pct: csatNow,
      csat_target_pct: csatTarget,
      survey_program_cost_usd: surveyRaw === undefined || String(surveyRaw).trim() === "" ? 0 : Number(surveyRaw),
      fix_budget_usd_monthly: fixRaw === undefined || String(fixRaw).trim() === "" ? 0 : Number(fixRaw),
      churn_sensitivity_pct: sensRaw === undefined || String(sensRaw).trim() === "" ? 2 : Number(sensRaw),
      churn_now_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 5 : Number(churnRaw),
    } };
  },
  async run(v) {
    return csatRoiFit(v);
  },
};

export default csatRoiFitTool;
