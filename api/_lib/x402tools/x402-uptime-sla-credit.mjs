// x402-uptime-sla-credit: before an agent budgeting reliability work or a
// founder deciding whether an SLA promise is affordable, price what a month of
// downtime actually costs. Statuspage/Pingdom style: uptime missed the
// commitment, so credits are owed on the whole downtime fraction (revenue x
// credit_multiplier x downtime pct), and churn is the silent half - customers
// who leave after a bad month take their lifetime value with them. One call
// answers "what did this month's uptime actually cost": sla_fine /
// pay_credits / sla_breach. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// minutes in a 30-day month - the SLA accounting basis
const MINUTES_PER_MONTH = 43200;

export function slaVerdict(points_over) {
  if (points_over <= 0) return "sla_fine";
  if (points_over < 0.1) return "pay_credits";
  return "sla_breach";
}

export function uptimeSlaCredit({ monthly_revenue_usd, sla_uptime_commitment_pct, actual_uptime_pct, credit_multiplier, churn_from_downtime_pct, clv_share_pct } = {}) {
  const revenue = Number(monthly_revenue_usd);
  const commit = Number(sla_uptime_commitment_pct) || 99.9;
  const actual = Number(actual_uptime_pct);
  const multiplier = Number(credit_multiplier) || 0;
  const churnPct = Number(churn_from_downtime_pct) || 0;
  const clvMonths = Number(clv_share_pct) || 0;

  // pct of the month spent down, and how far past the commitment that lands
  const downtime_pct = r4(100 - actual);
  const points_over = r4(commit - actual);
  const downtime_minutes = r2((downtime_pct / 100) * MINUTES_PER_MONTH);
  const minutes_over_commitment = points_over > 0 ? r2((points_over / 100) * MINUTES_PER_MONTH) : 0;

  // credits: full downtime fraction x multiplier x revenue, owed only on a miss
  const credit_owed_usd = points_over > 0 ? r2((revenue * multiplier * downtime_pct) / 100) : 0;

  // churn proxy: the pct of customers who leave after a down month take
  // clv_share_pct months of revenue each with them
  const churn_revenue_risk = r2((revenue * (churnPct / 100)) * clvMonths);
  const total_exposure = r2(credit_owed_usd + churn_revenue_risk);

  const verdict = slaVerdict(points_over);

  const copy = {
    sla_fine: {
      money_note: "uptime sla credit: actual uptime meets the commitment - no credits owed, but every down minute still bleeds churn, so keep the reliability budget honest even when the SLA holds",
      headline: `sla_fine: ${downtime_minutes.toFixed(2)} min downtime in the month vs a ${commit} pct commitment - no credits owed, but ${churn_revenue_risk.toFixed(2)} USD of churn risk rides on the minutes you did spend down`,
      action: "hold the current reliability budget and re-run next month; if actual uptime drifts toward the commitment line, front-load redundancy before you breach",
    },
    pay_credits: {
      money_note: "uptime sla credit: small miss - credits are a rounding error next to churn, but the 0.1 pct-point breach line is close, so pay out fast and kill the flapping before the next incident",
      headline: `pay_credits: ${downtime_minutes.toFixed(2)} min downtime vs a ${commit} pct commitment - ${minutes_over_commitment.toFixed(2)} min over, credits ${credit_owed_usd.toFixed(2)} USD plus ${churn_revenue_risk.toFixed(2)} USD churn risk, total exposure ${total_exposure.toFixed(2)} USD`,
      action: "pay the credits without being asked and re-run after the next full month; two consecutive small misses usually mean the breach line is next",
    },
    sla_breach: {
      money_note: "uptime sla credit: breach territory - credits owed plus churn risk dwarf the credit line itself, so pay out, publish the postmortem and fund reliability before customers vote with their feet",
      headline: `sla_breach: ${downtime_minutes.toFixed(2)} min downtime vs a ${commit} pct commitment - ${minutes_over_commitment.toFixed(2)} min over, credits ${credit_owed_usd.toFixed(2)} USD plus ${churn_revenue_risk.toFixed(2)} USD churn risk, total exposure ${total_exposure.toFixed(2)} USD`,
      action: "pay the credits immediately, then re-run with a raised commitment only after redundancy lands - do not promise 99.95 on an uptime pattern that just missed 99.9",
    },
  };

  return {
    downtime_minutes,
    minutes_over_commitment,
    credit_owed_usd,
    churn_revenue_risk,
    total_exposure,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const uptimeSlaCreditTool = {
  slug: "x402-uptime-sla-credit",
  path: "/api/x402/x402-uptime-sla-credit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Uptime SLA Credit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 uptime sla credit calculator: prices a month of downtime: credits owed on the downtime fraction vs the SLA commitment plus a churn proxy for down-month churn. Use when budgeting reliability. Returns downtime_minutes, credit_owed_usd, churn_revenue_risk, total_exposure, sla_fine / pay_credits / sla_breach. Pure math, no network. $0.002 on Base. Params: monthly_revenue_usd= (required), actual_uptime_pct= (required), sla_uptime_commitment_pct=, credit_multiplier=, churn_from_downtime_pct=, clv_share_pct=.",
  params: {
    monthly_revenue_usd: { description: "monthly revenue at stake in USD, required, > 0" },
    actual_uptime_pct: { description: "actual uptime achieved this month in pct, required, 0-100" },
    sla_uptime_commitment_pct: { description: "uptime you promised in pct, default 99.9" },
    credit_multiplier: { description: "credit multiplier on the downtime fraction, default 2" },
    churn_from_downtime_pct: { description: "pct of customers who churn after a down month, default 2" },
    clv_share_pct: { description: "customer lifetime as months of revenue (pct points), default 10" },
  },
  required: ["monthly_revenue_usd", "actual_uptime_pct"],
  exampleQuery: {
    monthly_revenue_usd: "50000",
    actual_uptime_pct: "99.72",
    sla_uptime_commitment_pct: "99.9",
    credit_multiplier: "2",
    churn_from_downtime_pct: "2",
    clv_share_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      downtime_minutes: { type: "number" },
      minutes_over_commitment: { type: "number" },
      credit_owed_usd: { type: "number" },
      churn_revenue_risk: { type: "number" },
      total_exposure: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["downtime_minutes", "minutes_over_commitment", "credit_owed_usd", "churn_revenue_risk", "total_exposure", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "downtime_minutes": 120.96,
      "minutes_over_commitment": 77.76,
      "credit_owed_usd": 280,
      "churn_revenue_risk": 10000,
      "total_exposure": 10280,
      "verdict": "sla_breach",
      "money_note": "uptime sla credit: breach territory - credits owed plus churn risk dwarf the credit line itself, so pay out, publish the postmortem and fund reliability before customers vote with their feet",
      "headline": "sla_breach: 120.96 min downtime vs a 99.9 pct commitment - 77.76 min over, credits 280.00 USD plus 10000.00 USD churn risk, total exposure 10280.00 USD",
      "action": "pay the credits immediately, then re-run with a raised commitment only after redundancy lands - do not promise 99.95 on an uptime pattern that just missed 99.9"
    },
  validate(q) {
    if (q?.monthly_revenue_usd === undefined || String(q.monthly_revenue_usd).trim() === "") return { ok: false, error: "MONTHLY_REVENUE_USD_REQUIRED" };
    const revenue = Number(q.monthly_revenue_usd);
    if (!Number.isFinite(revenue) || revenue <= 0) return { ok: false, error: "MONTHLY_REVENUE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.actual_uptime_pct === undefined || String(q.actual_uptime_pct).trim() === "") return { ok: false, error: "ACTUAL_UPTIME_PCT_REQUIRED" };
    const actual = Number(q.actual_uptime_pct);
    if (!Number.isFinite(actual) || actual < 0 || actual > 100) return { ok: false, error: "ACTUAL_UPTIME_PCT_INVALID (NUMBER 0-100)" };
    const commitRaw = q.sla_uptime_commitment_pct;
    if (commitRaw !== undefined && String(commitRaw).trim() !== "") {
      const commit = Number(commitRaw);
      if (!Number.isFinite(commit) || commit < 0 || commit > 100) return { ok: false, error: "SLA_UPTIME_COMMITMENT_PCT_INVALID (NUMBER 0-100)" };
    }
    const multRaw = q.credit_multiplier;
    if (multRaw !== undefined && String(multRaw).trim() !== "") {
      const mult = Number(multRaw);
      if (!Number.isFinite(mult) || mult < 0) return { ok: false, error: "CREDIT_MULTIPLIER_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const churnRaw = q.churn_from_downtime_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "CHURN_FROM_DOWNTIME_PCT_INVALID (NUMBER 0-100)" };
    }
    const clvRaw = q.clv_share_pct;
    if (clvRaw !== undefined && String(clvRaw).trim() !== "") {
      const clv = Number(clvRaw);
      if (!Number.isFinite(clv) || clv < 0) return { ok: false, error: "CLV_SHARE_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_revenue_usd: revenue,
      actual_uptime_pct: actual,
      sla_uptime_commitment_pct: commitRaw === undefined || String(commitRaw).trim() === "" ? 99.9 : Number(commitRaw),
      credit_multiplier: multRaw === undefined || String(multRaw).trim() === "" ? 2 : Number(multRaw),
      churn_from_downtime_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 2 : Number(churnRaw),
      clv_share_pct: clvRaw === undefined || String(clvRaw).trim() === "" ? 10 : Number(clvRaw),
    } };
  },
  async run(v) {
    return uptimeSlaCredit(v);
  },
};

export default uptimeSlaCreditTool;
