// x402-churn-prediction-payback: before an agent budgeting retention spend pays
// for a churn-prediction tool (ChurnZero-style), price it like the CFO would -
// churners per month from customer count and churn rate, the saves a reactive
// play already gets at the 10% industry baseline save rate, the extra saves the
// early-warning lift adds, then incremental saved revenue minus per-save
// intervention cost minus the tool fee. One call answers "should this be a paid
// prediction tool, a manual watchlist, or ignored":
// buy_prediction / manual_watchlist / too_small_to_bother. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

const REACTIVE_SAVE_RATE_PCT = 10; // industry baseline for reactive (cancel-flow) saves
const TOO_SMALL_CHURNERS = 10; // below this a human reads the account list for free

export function churnPaybackVerdict(churners_per_month, net_monthly_usd) {
  if (churners_per_month < TOO_SMALL_CHURNERS) return "too_small_to_bother";
  if (net_monthly_usd > 0) return "buy_prediction";
  return "manual_watchlist";
}

export function churnPredictionPayback({ customers, arpu_usd, monthly_churn_pct, tool_cost_monthly_usd, save_rate_uplift_pct, intervention_cost_usd_per_save } = {}) {
  const n = Number(customers);
  const arpu = Number(arpu_usd);
  const churnPct = Number(monthly_churn_pct);
  const toolCost = Number(tool_cost_monthly_usd);
  const upliftNum = Number(save_rate_uplift_pct);
  const uplift = Number.isFinite(upliftNum) ? upliftNum : 25;
  const intervention = Number(intervention_cost_usd_per_save);
  const interventionCost = Number.isFinite(intervention) ? intervention : 20;

  const churners_per_month = r2((n * churnPct) / 100);
  const reactive_rate = Math.min(REACTIVE_SAVE_RATE_PCT, 100);
  const proactive_rate = Math.min(REACTIVE_SAVE_RATE_PCT + uplift, 100);

  const reactive_saves = r4((churners_per_month * reactive_rate) / 100);
  const proactive_saves = r4((churners_per_month * proactive_rate) / 100);
  const incremental_saves = r4(proactive_saves - reactive_saves);

  const incremental_revenue_usd = r2(incremental_saves * arpu);
  const incremental_cost_usd = r2(incremental_saves * interventionCost + toolCost);
  const net_monthly_usd = r2(incremental_revenue_usd - incremental_cost_usd);

  const verdict = churnPaybackVerdict(churners_per_month, net_monthly_usd);

  const copy = {
    buy_prediction: {
      money_note: "churn prediction payback: the extra saves the early-warning lift adds more than cover the tool fee plus per-save intervention cost inside one month - at this churn volume paid prediction beats reactive retention on paper, so pay for it",
      headline: `buy_prediction: ${churners_per_month.toFixed(2)} churners/month drive ${incremental_saves} incremental saves - net +${net_monthly_usd.toFixed(2)} USD/month after ${toolCost.toFixed(2)} USD tool fee and per-save interventions`,
      action: "buy the prediction tool; re-run monthly with your measured save rate instead of the 10% reactive baseline, since the lift over the baseline is the only number that moves this verdict",
    },
    manual_watchlist: {
      money_note: "churn prediction payback: there is real churn volume but the incremental saves cannot cover tool fee plus interventions at this ARPU and lift - keep a human-owned watchlist of at-risk accounts and re-run when customers, churn or ARPU grow",
      headline: `manual_watchlist: ${churners_per_month.toFixed(2)} churners/month but net ${net_monthly_usd.toFixed(2)} USD/month at this scale - the tool fee plus interventions outrun the incremental saved revenue`,
      action: "skip the paid tool for now; have an owner review the at-risk accounts by hand each month and re-run this math when customer count, ARPU or churn rate moves enough to flip net positive",
    },
    too_small_to_bother: {
      money_note: "churn prediction payback: fewer than 10 churners a month - every at-risk account fits in one spreadsheet column a human can read, so paid prediction tooling cannot earn its fee at this volume",
      headline: `too_small_to_bother: ${churners_per_month.toFixed(2)} churners/month - a spreadsheet column beats any paid prediction tool at this volume, whatever the per-save math says`,
      action: "do not buy tooling; track churners in a sheet and re-run this math once monthly churners cross 10 - until then any prediction spend is overhead on a problem too small to price",
    },
  };

  const chosen = copy[verdict];

  return {
    churners_per_month,
    reactive_saves,
    proactive_saves,
    incremental_saves,
    incremental_revenue_usd,
    incremental_cost_usd,
    net_monthly_usd,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const churnPredictionPaybackTool = {
  slug: "x402-churn-prediction-payback",
  path: "/api/x402/x402-churn-prediction-payback",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Churn Prediction Payback",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-churn-prediction-payback prices churn-prediction tooling before you buy it: churners/month, reactive saves at the 10% baseline, extra saves from early-warning lift, net USD/month after interventions and tool fee. Verdict buy_prediction / manual_watchlist / too_small_to_bother. Pure math, no network. $0.002 on Base. Params: customers= (required), arpu_usd= (required), monthly_churn_pct= (required), tool_cost_monthly_usd= (required), save_rate_uplift_pct=, intervention_cost_usd_per_save=.",
  params: {
    customers: { description: "active paying customers, required, integer >= 1" },
    arpu_usd: { description: "average revenue per user per month in USD, required, > 0" },
    monthly_churn_pct: { description: "monthly customer churn rate in %, required, > 0 and <= 100" },
    tool_cost_monthly_usd: { description: "churn prediction tool cost per month in USD, required, >= 0" },
    save_rate_uplift_pct: { description: "percentage-point save-rate lift from early warning over the 10% reactive baseline, default 25" },
    intervention_cost_usd_per_save: { description: "cost in USD of one proactive save intervention (discount, outreach, credit), default 20" },
  },
  required: ["customers", "arpu_usd", "monthly_churn_pct", "tool_cost_monthly_usd"],
  exampleQuery: {
    customers: "800",
    arpu_usd: "49",
    monthly_churn_pct: "3.5",
    tool_cost_monthly_usd: "150",
    save_rate_uplift_pct: "25",
    intervention_cost_usd_per_save: "20",
  },
  outputSchema: {
    type: "object",
    properties: {
      churners_per_month: { type: "number" },
      reactive_saves: { type: "number" },
      proactive_saves: { type: "number" },
      incremental_saves: { type: "number" },
      incremental_revenue_usd: { type: "number" },
      incremental_cost_usd: { type: "number" },
      net_monthly_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["churners_per_month", "reactive_saves", "proactive_saves", "incremental_saves", "incremental_revenue_usd", "incremental_cost_usd", "net_monthly_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "churners_per_month": 28,
      "reactive_saves": 2.8,
      "proactive_saves": 9.8,
      "incremental_saves": 7,
      "incremental_revenue_usd": 343,
      "incremental_cost_usd": 290,
      "net_monthly_usd": 53,
      "verdict": "buy_prediction",
      "money_note": "churn prediction payback: the extra saves the early-warning lift adds more than cover the tool fee plus per-save intervention cost inside one month - at this churn volume paid prediction beats reactive retention on paper, so pay for it",
      "headline": "buy_prediction: 28.00 churners/month drive 7 incremental saves - net +53.00 USD/month after 150.00 USD tool fee and per-save interventions",
      "action": "buy the prediction tool; re-run monthly with your measured save rate instead of the 10% reactive baseline, since the lift over the baseline is the only number that moves this verdict"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.arpu_usd === undefined || String(q.arpu_usd).trim() === "") return { ok: false, error: "ARPU_USD_REQUIRED" };
    const arpu = Number(q.arpu_usd);
    if (!Number.isFinite(arpu) || arpu <= 0) return { ok: false, error: "ARPU_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.monthly_churn_pct === undefined || String(q.monthly_churn_pct).trim() === "") return { ok: false, error: "MONTHLY_CHURN_PCT_REQUIRED" };
    const churnPct = Number(q.monthly_churn_pct);
    if (!Number.isFinite(churnPct) || churnPct <= 0 || churnPct > 100) return { ok: false, error: "MONTHLY_CHURN_PCT_INVALID (NUMBER 0..100, EXCLUSIVE)" };
    if (q?.tool_cost_monthly_usd === undefined || String(q.tool_cost_monthly_usd).trim() === "") return { ok: false, error: "TOOL_COST_MONTHLY_USD_REQUIRED" };
    const toolCost = Number(q.tool_cost_monthly_usd);
    if (!Number.isFinite(toolCost) || toolCost < 0) return { ok: false, error: "TOOL_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const upliftRaw = q.save_rate_uplift_pct;
    if (upliftRaw !== undefined && String(upliftRaw).trim() !== "") {
      const uplift = Number(upliftRaw);
      if (!Number.isFinite(uplift) || uplift < 0 || uplift > 100) return { ok: false, error: "SAVE_RATE_UPLIFT_PCT_INVALID (NUMBER 0..100)" };
    }
    const interventionRaw = q.intervention_cost_usd_per_save;
    if (interventionRaw !== undefined && String(interventionRaw).trim() !== "") {
      const intervention = Number(interventionRaw);
      if (!Number.isFinite(intervention) || intervention < 0) return { ok: false, error: "INTERVENTION_COST_USD_PER_SAVE_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      customers,
      arpu_usd: arpu,
      monthly_churn_pct: churnPct,
      tool_cost_monthly_usd: toolCost,
      save_rate_uplift_pct: upliftRaw === undefined || String(upliftRaw).trim() === "" ? 25 : Number(upliftRaw),
      intervention_cost_usd_per_save: interventionRaw === undefined || String(interventionRaw).trim() === "" ? 20 : Number(interventionRaw),
    } };
  },
  async run(v) {
    return churnPredictionPayback(v);
  },
};

export default churnPredictionPaybackTool;
