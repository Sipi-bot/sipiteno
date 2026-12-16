// x402-cohort-mrr-forecast: where does the MRR land in 12 months from cohort
// retention? LTV from the month-3 retention rate, CAC payback, the projected
// month-12 MRR from the cohort decay curve and a verdict, returning
// fix_retention / fix_cac / on_track / below_target.

const round2 = (n) => Math.round(n * 100) / 100;

function cohortMrrForecast(v) {
  const m3 = v.m3_retention_pct / 100;
  const ltv_usd = round2(v.arpu_usd / (1 - m3));
  const payback_months = v.arpu_usd > 0 ? Math.ceil(v.cac_usd / v.arpu_usd) : null;
  let curve_sum = 0;
  for (let k = 0; k < 12; k++) curve_sum += Math.pow(m3, k);
  const projected_mrr_month12_usd = round2(v.cohorts_month * v.arpu_usd * curve_sum);
  const m1_drop_pct = 100 - v.m1_retention_pct;
  let verdict;
  if (m3 < 0.6) verdict = "fix_retention";
  else if (ltv_usd < 3 * v.cac_usd) verdict = "fix_cac";
  else if (projected_mrr_month12_usd >= v.target_mrr_usd) verdict = "on_track";
  else verdict = "below_target";
  const copy = {
    fix_retention: {
      money_note:
        "cohort MRR forecast: fewer than 60% of month-3 users stay - new cohorts just refill a leaky bucket, and no ad budget fixes a product people leave",
      action:
        "pause paid acquisition experiments and fix the product for the users you already won: interview churned month-3 users, ship the top fix, and re-run this tool when month-3 retention clears 60%",
    },
    fix_cac: {
      money_note:
        "cohort MRR forecast: LTV is under 3x CAC - every new customer barely pays for their own acquisition, so spending more now just burns the runway",
      action:
        "cut the weakest channels until LTV clears 3x CAC: raise prices or annual plans to lift ARPU, and negotiate or drop the channels with the worst blended CAC, then re-run this tool",
    },
    on_track: {
      money_note:
        "cohort MRR forecast: at this retention and unit economics the month-12 MRR clears the target - the machine works, feed it more customers",
      action:
        "raise acquisition spend while LTV stays above 3x CAC, keep the month-3 retention on a weekly cohort chart, and re-run this tool monthly to confirm the projection holds",
    },
    below_target: {
      money_note:
        "cohort MRR forecast: the economics are healthy but the month-12 MRR lands under target - the gap is volume, not quality",
      action:
        "add a customer source rather than squeezing this one: a second channel, partnerships or SEO, and re-run this tool with the new cohorts_month to see the projected month-12 MRR cross the target",
    },
  };
  const headline = `cohort MRR forecast: ${v.cohorts_month} new customers/month at ${v.arpu_usd} USD with ${v.m3_retention_pct}% month-3 retention gives LTV ${ltv_usd} USD and month-12 MRR ${projected_mrr_month12_usd} USD vs target ${v.target_mrr_usd} USD (CAC payback ${payback_months === null ? "n/a at zero ARPU" : payback_months + " months"})`;
  return {
    ltv_usd,
    payback_months,
    m1_drop_pct,
    projected_mrr_month12_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "m3 = m3_retention_pct/100; ltv_usd = arpu_usd/(1-m3); payback_months = ceil(cac_usd/arpu_usd); projected_mrr_month12_usd = cohorts_month * arpu_usd * sum(m3^k, k=0..11); m1_drop_pct = 100 - m1_retention_pct; verdict = fix_retention if m3 < 0.6, fix_cac if ltv_usd < 3*cac_usd, on_track if projected_mrr_month12_usd >= target_mrr_usd, else below_target.",
  };
}

export const cohortMrrForecastTool = {
  slug: "x402-cohort-mrr-forecast",
  path: "/api/x402/x402-cohort-mrr-forecast",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cohort MRR Forecast",
  tags: ["agent-tools", "saas-metrics"],
  description:
    "x402-cohort-mrr-forecast: where does the MRR land in 12 months from cohort retention? LTV from the month-3 retention rate, CAC payback, the projected month-12 MRR from the cohort decay curve and a verdict, returning fix_retention / fix_cac / on_track / below_target. Params: cohorts_month=, arpu_usd=, m1_retention_pct=, m3_retention_pct=, cac_usd=, target_mrr_usd= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    cohorts_month: { description: "new customers acquired per month (one cohort), required" },
    arpu_usd: { description: "USD average revenue per customer per month, required" },
    m1_retention_pct: { description: "percent of a cohort still active after month 1, 0-100, required" },
    m3_retention_pct: { description: "percent of a cohort still active after month 3, 0-99, required" },
    cac_usd: { description: "USD blended customer acquisition cost, required" },
    target_mrr_usd: { description: "USD MRR you want at month 12, required" },
  },
  required: [
    "cohorts_month",
    "arpu_usd",
    "m1_retention_pct",
    "m3_retention_pct",
    "cac_usd",
    "target_mrr_usd",
  ],
  exampleQuery: {
    cohorts_month: "100",
    arpu_usd: "29",
    m1_retention_pct: "70",
    m3_retention_pct: "85",
    cac_usd: "120",
    target_mrr_usd: "20000",
  },
  outputSchema: {
    type: "object",
    properties: {
      ltv_usd: { type: "number" },
      payback_months: { type: ["number", "null"] },
      m1_drop_pct: { type: "number" },
      projected_mrr_month12_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "projected_mrr_month12_usd"],
  },
  outputExample: {
    ltv_usd: 193.33,
    payback_months: 5,
    m1_drop_pct: 30,
    projected_mrr_month12_usd: 16583.33,
    verdict: "fix_cac",
    money_note:
      "cohort MRR forecast: LTV is under 3x CAC - every new customer barely pays for their own acquisition, so spending more now just burns the runway",
    headline:
      "cohort MRR forecast: 100 new customers/month at 29 USD with 85% month-3 retention gives LTV 193.33 USD and month-12 MRR 16583.33 USD vs target 20000 USD (CAC payback 5 months)",
    action:
      "cut the weakest channels until LTV clears 3x CAC: raise prices or annual plans to lift ARPU, and negotiate or drop the channels with the worst blended CAC, then re-run this tool",
    formula_note:
      "m3 = m3_retention_pct/100; ltv_usd = arpu_usd/(1-m3); payback_months = ceil(cac_usd/arpu_usd); projected_mrr_month12_usd = cohorts_month * arpu_usd * sum(m3^k, k=0..11); m1_drop_pct = 100 - m1_retention_pct; verdict = fix_retention if m3 < 0.6, fix_cac if ltv_usd < 3*cac_usd, on_track if projected_mrr_month12_usd >= target_mrr_usd, else below_target.",
  },
  validate(q) {
    const cohorts_month = Number(q?.cohorts_month);
    if (!Number.isInteger(cohorts_month) || cohorts_month < 0) return { ok: false, error: "COHORTS_MONTH_INVALID (integer >= 0)" };
    const arpu_usd = Number(q?.arpu_usd);
    if (!Number.isFinite(arpu_usd) || arpu_usd < 0) return { ok: false, error: "ARPU_USD_INVALID (number >= 0)" };
    const m1_retention_pct = Number(q?.m1_retention_pct);
    if (!Number.isFinite(m1_retention_pct) || m1_retention_pct < 0 || m1_retention_pct > 100) return { ok: false, error: "M1_RETENTION_PCT_INVALID (number 0-100)" };
    const m3_retention_pct = Number(q?.m3_retention_pct);
    if (!Number.isFinite(m3_retention_pct) || m3_retention_pct < 0 || m3_retention_pct >= 100) return { ok: false, error: "M3_RETENTION_PCT_INVALID (number 0-99)" };
    const cac_usd = Number(q?.cac_usd);
    if (!Number.isFinite(cac_usd) || cac_usd < 0) return { ok: false, error: "CAC_USD_INVALID (number >= 0)" };
    const target_mrr_usd = Number(q?.target_mrr_usd);
    if (!Number.isFinite(target_mrr_usd) || target_mrr_usd < 0) return { ok: false, error: "TARGET_MRR_USD_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        cohorts_month,
        arpu_usd,
        m1_retention_pct,
        m3_retention_pct,
        cac_usd,
        target_mrr_usd,
      },
    };
  },
  run(v) {
    const check = cohortMrrForecastTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return cohortMrrForecast(check.value);
  },
};
