// x402-landing-page-abandonment-cost: before an agent budgeting growth spend
// approves an Unbounce/Instapage-style rebuild, price the leak it is supposed to
// plug - visitors in, conversion rate, the share who abandon, and the ACV each
// lost lead would have carried - then split the recoverable revenue between the
// free fix (cutting form fields to target) and the paid fix (full redesign) and
// compare payback months. One call answers "cut fields, full redesign, or leave
// the page alone": cut_fields / full_redesign / leave_page. Pure math, no
// network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function abandonmentVerdict(payback_months_full, cut_gain, full_gain, fields_cut) {
  if (full_gain <= 0 || payback_months_full > 12) return "leave_page";
  if (fields_cut >= 1 && cut_gain >= full_gain / 2) return "cut_fields";
  return "full_redesign";
}

export function landingPageAbandonmentCost({ monthly_lp_visitors, conversion_rate_pct, acv_usd, drop_off_pct, form_fields_now, form_fields_target, redesign_cost_usd } = {}) {
  const visitors = Number(monthly_lp_visitors);
  const conversion = Number(conversion_rate_pct);
  const acv = Number(acv_usd);
  const dropOff = Number(drop_off_pct) || 0;
  const fieldsNow = Number(form_fields_now) || 9;
  const fieldsTarget = Number(form_fields_target) || 4;
  const redesignCost = Number(redesign_cost_usd) || 0;

  const leads_now = r4((visitors * conversion) / 100);
  const lost_leads = r4((leads_now * dropOff) / 100);
  const annual_revenue_at_stake = r2(lost_leads * acv);
  const monthly_abandonment_cost = r2(annual_revenue_at_stake / 12);
  const full_monthly_gain = monthly_abandonment_cost;
  const fields_cut = Math.max(0, fieldsNow - fieldsTarget);
  const field_share = fieldsNow > 0 ? Math.max(0, fields_cut / fieldsNow) : 0;
  const cut_monthly_gain = r2(lost_leads * field_share * (acv / 12));
  const payback_months_full = full_monthly_gain > 0 ? r2(redesignCost / full_monthly_gain) : 999;
  const verdict = abandonmentVerdict(payback_months_full, cut_monthly_gain, full_monthly_gain, fields_cut);

  const copy = {
    cut_fields: {
      money_note: `landing page abandonment cost: cutting the form from ${fieldsNow} fields to ${fieldsTarget} recovers ${cut_monthly_gain.toFixed(2)} of the ${monthly_abandonment_cost.toFixed(2)} USD/month bleeding out of this page at zero build cost - do the cheap fix first, re-measure for a month, and only then decide if the redesign is still needed`,
      headline: `cut_fields: ${lost_leads} of ${leads_now} monthly leads abandon at ${dropOff}% drop-off - ${monthly_abandonment_cost.toFixed(2)} USD/month at stake, cutting ${fields_cut} form fields alone recovers ${cut_monthly_gain.toFixed(2)} USD/month for free`,
      action: `cut the form to ${fieldsTarget} fields this week and re-run with the new conversion rate; approve the redesign only if the remaining leak still pays back inside 12 months`,
    },
    full_redesign: {
      money_note: `landing page abandonment cost: the form-field cut alone recovers under half the ${monthly_abandonment_cost.toFixed(2)} USD/month leak, so field pruning is not enough - the redesign at ${redesignCost.toFixed(2)} USD pays back in ${payback_months_full.toFixed(2)} months against the ${full_monthly_gain.toFixed(2)} USD/month it recovers, which clears the bar`,
      headline: `full_redesign: ${lost_leads} of ${leads_now} monthly leads abandon at ${dropOff}% drop-off - ${monthly_abandonment_cost.toFixed(2)} USD/month at stake, cutting fields recovers only ${cut_monthly_gain.toFixed(2)} USD/month, redesign payback ${payback_months_full.toFixed(2)} months on ${redesignCost.toFixed(2)} USD`,
      action: `approve the redesign at ${redesignCost.toFixed(2)} USD since payback lands inside 12 months; keep the form-field cut in scope anyway since it is free and stacks with the rebuild`,
    },
    leave_page: full_monthly_gain <= 0
      ? {
          money_note: "landing page abandonment cost: at this conversion rate and drop-off no monthly revenue is measurable as lost, so there is nothing for a redesign or a field cut to recover - spend nothing on the page",
          headline: `leave_page: ${lost_leads} of ${leads_now} monthly leads abandon but 0.00 USD/month is recoverable at ${acv.toFixed(2)} USD ACV - the leak has no price tag worth chasing`,
          action: "leave the page alone; the leak is either noise or unmeasurable revenue - fix traffic quality or the offer before spending on layout",
        }
      : {
          money_note: `landing page abandonment cost: the redesign pays back in ${payback_months_full.toFixed(2)} months against the ${monthly_abandonment_cost.toFixed(2)} USD/month it would recover - over the 12-month bar, so the cure costs more than the disease; do not approve it`,
          headline: `leave_page: ${lost_leads} of ${leads_now} monthly leads abandon at ${dropOff}% drop-off - ${monthly_abandonment_cost.toFixed(2)} USD/month at stake but the ${redesignCost.toFixed(2)} USD redesign needs ${payback_months_full.toFixed(2)} months to pay back (over 12)`,
          action: `reject the redesign; if the ${monthly_abandonment_cost.toFixed(2)} USD/month leak must be attacked, do it with copy tests or traffic-source fixes that cost a fraction of ${redesignCost.toFixed(2)} USD`,
        },
  };

  const chosen = copy[verdict];

  return {
    monthly_abandonment_cost,
    annual_revenue_at_stake,
    leads_now,
    lost_leads,
    cut_monthly_gain,
    full_monthly_gain,
    payback_months_full,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const landingPageAbandonmentCostTool = {
  slug: "x402-landing-page-abandonment-cost",
  path: "/api/x402/x402-landing-page-abandonment-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Landing Page Abandonment Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-landing-page-abandonment-cost prices what lead-gen landing page abandonment costs per month - visitors, conversion rate, drop-off share, ACV per lost lead - then splits the recoverable revenue between the free fix (cutting form fields) and a full redesign with payback months. Verdict cut_fields / full_redesign / leave_page. Pure math, no network. $0.002 on Base. Params: monthly_lp_visitors= (required), conversion_rate_pct= (required), acv_usd= (required), drop_off_pct=, form_fields_now=, form_fields_target=, redesign_cost_usd=.",
  params: {
    monthly_lp_visitors: { description: "landing page visitors per month, required, integer >= 1" },
    conversion_rate_pct: { description: "visitor-to-lead conversion rate in %, required, >= 0" },
    acv_usd: { description: "average contract value per lead in USD, required, > 0" },
    drop_off_pct: { description: "share of would-be leads that abandon the page in %, default 40" },
    form_fields_now: { description: "form fields on the page today, default 9" },
    form_fields_target: { description: "form fields after the cut, default 4" },
    redesign_cost_usd: { description: "one-off full redesign cost in USD, default 15000" },
  },
  required: ["monthly_lp_visitors", "conversion_rate_pct", "acv_usd"],
  exampleQuery: {
    monthly_lp_visitors: "20000",
    conversion_rate_pct: "2",
    acv_usd: "6000",
    drop_off_pct: "40",
    form_fields_now: "9",
    form_fields_target: "4",
    redesign_cost_usd: "15000",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_abandonment_cost: { type: "number" },
      annual_revenue_at_stake: { type: "number" },
      leads_now: { type: "number" },
      lost_leads: { type: "number" },
      cut_monthly_gain: { type: "number" },
      full_monthly_gain: { type: "number" },
      payback_months_full: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["monthly_abandonment_cost", "annual_revenue_at_stake", "leads_now", "lost_leads", "cut_monthly_gain", "full_monthly_gain", "payback_months_full", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    monthly_abandonment_cost: 80000,
    annual_revenue_at_stake: 960000,
    leads_now: 400,
    lost_leads: 160,
    cut_monthly_gain: 44444.44,
    full_monthly_gain: 80000,
    payback_months_full: 0.19,
    verdict: "cut_fields",
    money_note: "landing page abandonment cost: cutting the form from 9 fields to 4 recovers 44444.44 of the 80000.00 USD/month bleeding out of this page at zero build cost - do the cheap fix first, re-measure for a month, and only then decide if the redesign is still needed",
    headline: "cut_fields: 160 of 400 monthly leads abandon at 40% drop-off - 80000.00 USD/month at stake, cutting 5 form fields alone recovers 44444.44 USD/month for free",
    action: "cut the form to 4 fields this week and re-run with the new conversion rate; approve the redesign only if the remaining leak still pays back inside 12 months",
  },
  validate(q) {
    if (q?.monthly_lp_visitors === undefined || String(q.monthly_lp_visitors).trim() === "") return { ok: false, error: "MONTHLY_LP_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_lp_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_LP_VISITORS_INVALID (INTEGER >= 1)" };
    if (q?.conversion_rate_pct === undefined || String(q.conversion_rate_pct).trim() === "") return { ok: false, error: "CONVERSION_RATE_PCT_REQUIRED" };
    const conversion = Number(q.conversion_rate_pct);
    if (!Number.isFinite(conversion) || conversion < 0) return { ok: false, error: "CONVERSION_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    if (q?.acv_usd === undefined || String(q.acv_usd).trim() === "") return { ok: false, error: "ACV_USD_REQUIRED" };
    const acv = Number(q.acv_usd);
    if (!Number.isFinite(acv) || acv <= 0) return { ok: false, error: "ACV_USD_INVALID (POSITIVE NUMBER)" };
    const dropRaw = q.drop_off_pct;
    if (dropRaw !== undefined && String(dropRaw).trim() !== "") {
      const drop = Number(dropRaw);
      if (!Number.isFinite(drop) || drop < 0 || drop > 100) return { ok: false, error: "DROP_OFF_PCT_INVALID (NUMBER 0..100)" };
    }
    const fieldsNowRaw = q.form_fields_now;
    if (fieldsNowRaw !== undefined && String(fieldsNowRaw).trim() !== "") {
      const fieldsNow = Number(fieldsNowRaw);
      if (!Number.isInteger(fieldsNow) || fieldsNow < 1) return { ok: false, error: "FORM_FIELDS_NOW_INVALID (INTEGER >= 1)" };
    }
    const fieldsTargetRaw = q.form_fields_target;
    if (fieldsTargetRaw !== undefined && String(fieldsTargetRaw).trim() !== "") {
      const fieldsTarget = Number(fieldsTargetRaw);
      if (!Number.isInteger(fieldsTarget) || fieldsTarget < 1) return { ok: false, error: "FORM_FIELDS_TARGET_INVALID (INTEGER >= 1)" };
    }
    const redesignRaw = q.redesign_cost_usd;
    if (redesignRaw !== undefined && String(redesignRaw).trim() !== "") {
      const redesign = Number(redesignRaw);
      if (!Number.isFinite(redesign) || redesign < 0) return { ok: false, error: "REDESIGN_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_lp_visitors: visitors,
      conversion_rate_pct: conversion,
      acv_usd: acv,
      drop_off_pct: dropRaw === undefined || String(dropRaw).trim() === "" ? 40 : Number(dropRaw),
      form_fields_now: fieldsNowRaw === undefined || String(fieldsNowRaw).trim() === "" ? 9 : Number(fieldsNowRaw),
      form_fields_target: fieldsTargetRaw === undefined || String(fieldsTargetRaw).trim() === "" ? 4 : Number(fieldsTargetRaw),
      redesign_cost_usd: redesignRaw === undefined || String(redesignRaw).trim() === "" ? 15000 : Number(redesignRaw),
    } };
  },
  async run(v) {
    return landingPageAbandonmentCost(v);
  },
};

export default landingPageAbandonmentCostTool;
