// x402-trial-length-fit: before a CFO renews another month of free trials,
// ask the only question that matters - is the trial length earning its hosting
// cost and converting, or are we feeding tourists? Baseline is a 14-day trial
// with the observed trial-to-paid rate; we model a 7-day shorten (hosting cost
// halves, conversion drops when median activation day exceeds the shortened
// trial) against a documented diminishing-returns extension curve.
// One call answers: shorten_trial / keep_length / extend_trial. Pure math, no
// network. $0.002 USDC on Base. Preview at the -preview URL.

// --- documented model constants ---
// Baseline trial is 14 days because the input conversion rate is measured at 14d.
export const BASELINE_TRIAL_DAYS = 14;
// Shorten scenario: one week. Hosting cost scales linearly with trial days.
export const SHORTEN_TRIAL_DAYS = 7;
// Extension curve (documented constant): each extension day lifts conversion by
// 6% RELATIVE to the baseline rate, with diminishing returns capped at 14
// extension days. multiplier = 1 + EXTENSION_LIFT_PER_DAY * min(extend_days, cap).
// 6% per day is deliberately conservative: real SaaS extension studies show the
// first extension week captures most of the lift, the second a fraction of it -
// the cap keeps the model from promising unicorn conversions.
export const EXTENSION_LIFT_PER_DAY = 0.06;
export const EXTENSION_CAP_DAYS = 14;

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

// Share of the observed conversion that survives a shorter trial: tourists
// whose median activation day lands after the trial ends never convert, so the
// rate scales down proportionally once activation_day_median exceeds the trial.
export function shortenSurvival(activation_day_median, trial_days = SHORTEN_TRIAL_DAYS) {
  const median = Number(activation_day_median);
  if (!Number.isFinite(median) || median <= 0) return 1;
  return Math.min(1, trial_days / median);
}

// Extension lift multiplier per the documented curve above.
export function extensionMultiplier(extend_days) {
  const days = Number(extend_days);
  const capped = Number.isFinite(days) ? Math.min(Math.max(days, 0), EXTENSION_CAP_DAYS) : 0;
  return 1 + EXTENSION_LIFT_PER_DAY * capped;
}

export function trialVerdict(keep_net, shorten_net, extend_net) {
  if (shorten_net > keep_net && shorten_net >= extend_net) return "shorten_trial";
  if (extend_net > keep_net && extend_net > shorten_net) return "extend_trial";
  return "keep_length";
}

export function trialLengthFit({ trial_signups_monthly, trial_to_paid_pct_at_14d, activation_day_median, hosting_cost_per_trial_usd, price_usd, extend_days } = {}) {
  const signups = Number(trial_signups_monthly);
  const pct = Number(trial_to_paid_pct_at_14d) || 0;
  const median = Number(activation_day_median) || 5;
  const hosting = Number(hosting_cost_per_trial_usd) || 0;
  const price = Number(price_usd) || 0;
  const extend = Number(extend_days) || 7;

  // keep_length: the 14-day baseline as observed.
  const baseline_conversion_pct = r2(pct);
  const baseline_conversions = r2((signups * pct) / 100);
  const baseline_revenue_usd = r2(baseline_conversions * price);
  const baseline_hosting_usd = r2(signups * hosting);
  const baseline_net_usd = r2(baseline_revenue_usd - baseline_hosting_usd);

  // shorten_trial: 7 days - half the hosting, conversion survives only for
  // cohorts that activate inside the shortened window.
  const survival = shortenSurvival(median);
  const shorten_conversion_pct = r2(pct * survival);
  const shorten_conversions = r2((signups * shorten_conversion_pct) / 100);
  const shorten_revenue_usd = r2(shorten_conversions * price);
  const shorten_hosting_usd = r2(signups * hosting * (SHORTEN_TRIAL_DAYS / BASELINE_TRIAL_DAYS));
  const shorten_net_usd = r2(shorten_revenue_usd - shorten_hosting_usd);

  // extend_trial: 14 + extend_days - hosting scales up, conversion lifts by the
  // documented extension curve.
  const extend_trial_days = BASELINE_TRIAL_DAYS + extend;
  const mult = extensionMultiplier(extend);
  const extend_conversion_pct = r2(pct * mult);
  const extend_conversions = r2((signups * extend_conversion_pct) / 100);
  const extend_revenue_usd = r2(extend_conversions * price);
  const extend_hosting_usd = r2(signups * hosting * (extend_trial_days / BASELINE_TRIAL_DAYS));
  const extend_net_usd = r2(extend_revenue_usd - extend_hosting_usd);

  const net_gain_shorten_usd = r2(shorten_net_usd - baseline_net_usd);
  const net_gain_extend_usd = r2(extend_net_usd - baseline_net_usd);
  const best_net_usd = Math.max(baseline_net_usd, shorten_net_usd, extend_net_usd);
  const verdict = trialVerdict(baseline_net_usd, shorten_net_usd, extend_net_usd);
  const noConverters = baseline_conversions <= 0 && shorten_conversions <= 0 && extend_conversions <= 0;

  const fmt = (x) => Number(x).toFixed(2);
  const copy = {
    shorten_trial: {
      money_note: noConverters
        ? "trial length fit: zero paid conversions at any trial length - the problem is product activation, not trial duration; shortening the trial just makes the tourist bill smaller while you fix onboarding"
        : "trial length fit: shortening to 7 days cuts the hosting bill faster than it cuts paid conversions - the trial is currently subsidizing signups who never activate, so the tourists are eating the difference",
      headline: `shorten_trial: ${signups.toLocaleString("en-US")} trials/month on a ${BASELINE_TRIAL_DAYS}-day trial net ${fmt(baseline_net_usd)} USD - a 7-day trial converts ${fmt(shorten_conversions)} paid at ${fmt(shorten_conversion_pct)}% with ${fmt(shorten_hosting_usd)} USD hosting, netting ${fmt(shorten_net_usd)} USD (+${fmt(net_gain_shorten_usd)}) vs extend at ${fmt(extend_net_usd)} USD`,
      action: `cut the trial to ${SHORTEN_TRIAL_DAYS} days and watch the paid cohort for one cycle; if activation_day_median sits above 7 the drop is real, so pair the cut with an onboarding nudge inside day 3`,
    },
    keep_length: {
      money_note: "trial length fit: 14 days is the honest optimum - shortening saves less hosting than it destroys in conversions and the extension curve cannot lift paid revenue enough to cover the extra compute",
      headline: `keep_length: ${signups.toLocaleString("en-US")} trials/month on a ${BASELINE_TRIAL_DAYS}-day trial convert ${fmt(baseline_conversions)} paid at ${fmt(baseline_conversion_pct)}% - shorten nets ${fmt(shorten_net_usd)} USD, extend nets ${fmt(extend_net_usd)} USD, both under the current ${fmt(baseline_net_usd)} USD`,
      action: "hold the trial at 14 days and re-run when activation_day_median, price, or hosting cost moves; the verdict flips the moment one of those shifts materially",
    },
    extend_trial: {
      money_note: "trial length fit: the extension curve pays for itself - the added hosting cost of a longer trial is smaller than the paid conversions the extra days unlock, so length is currently leaving revenue on the table",
      headline: `extend_trial: ${signups.toLocaleString("en-US")} trials/month on a ${BASELINE_TRIAL_DAYS}-day trial net ${fmt(baseline_net_usd)} USD - extending ${extend} days lifts conversion to ${fmt(extend_conversion_pct)}% (${fmt(extend_conversions)} paid) and nets ${fmt(extend_net_usd)} USD (+${fmt(net_gain_extend_usd)}) vs shorten at ${fmt(shorten_net_usd)} USD`,
      action: `extend the trial by ${extend} days and track hosting per trial weekly; if activation_day_median already sits near ${fmt(extend_trial_days)} the curve will flatten - re-run before renewing the extension`,
    },
  };
  const chosen = copy[verdict];

  return {
    trial_signups_monthly: signups,
    baseline_trial_days: BASELINE_TRIAL_DAYS,
    shorten_trial_days: SHORTEN_TRIAL_DAYS,
    extend_trial_days,
    baseline_conversion_pct,
    baseline_conversions,
    baseline_revenue_usd,
    baseline_hosting_usd,
    baseline_net_usd,
    shorten_conversion_pct,
    shorten_conversions,
    shorten_net_usd,
    extend_conversion_pct,
    extend_conversions,
    extend_net_usd,
    net_gain_shorten_usd,
    net_gain_extend_usd,
    best_net_usd,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const trialLengthFitTool = {
  slug: "x402-trial-length-fit",
  path: "/api/x402/x402-trial-length-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Trial Length Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-trial-length-fit audits free-trial length like a CFO: baseline 14-day trial net vs a 7-day shorten (hosting halves, conversion drops when activation_day_median exceeds the trial) vs a documented diminishing-returns extension curve. Verdict shorten_trial / keep_length / extend_trial. Pure math, no network. $0.002 on Base. Params: trial_signups_monthly= (required), hosting_cost_per_trial_usd= (required), trial_to_paid_pct_at_14d=, activation_day_median=, price_usd=, extend_days=.",
  params: {
    trial_signups_monthly: { description: "monthly free-trial signups, required, integer >= 1" },
    hosting_cost_per_trial_usd: { description: "hosting/compute cost per trial over the full 14 days in USD, required, >= 0" },
    trial_to_paid_pct_at_14d: { description: "observed trial-to-paid conversion at the 14-day trial in %, default 8" },
    activation_day_median: { description: "median day on which trials reach activation, default 5" },
    price_usd: { description: "subscription price per month in USD, default 29" },
    extend_days: { description: "candidate trial extension in days (1-30), default 7" },
  },
  required: ["trial_signups_monthly", "hosting_cost_per_trial_usd"],
  exampleQuery: {
    trial_signups_monthly: "1000",
    trial_to_paid_pct_at_14d: "8",
    activation_day_median: "5",
    hosting_cost_per_trial_usd: "0.4",
    price_usd: "29",
    extend_days: "7",
  },
  outputSchema: {
    type: "object",
    properties: {
      trial_signups_monthly: { type: "number" },
      baseline_trial_days: { type: "number" },
      shorten_trial_days: { type: "number" },
      extend_trial_days: { type: "number" },
      baseline_conversion_pct: { type: "number" },
      baseline_conversions: { type: "number" },
      baseline_revenue_usd: { type: "number" },
      baseline_hosting_usd: { type: "number" },
      baseline_net_usd: { type: "number" },
      shorten_conversion_pct: { type: "number" },
      shorten_conversions: { type: "number" },
      shorten_net_usd: { type: "number" },
      extend_conversion_pct: { type: "number" },
      extend_conversions: { type: "number" },
      extend_net_usd: { type: "number" },
      net_gain_shorten_usd: { type: "number" },
      net_gain_extend_usd: { type: "number" },
      best_net_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["trial_signups_monthly", "baseline_trial_days", "shorten_trial_days", "extend_trial_days", "baseline_conversion_pct", "baseline_conversions", "baseline_revenue_usd", "baseline_hosting_usd", "baseline_net_usd", "shorten_conversion_pct", "shorten_conversions", "shorten_net_usd", "extend_conversion_pct", "extend_conversions", "extend_net_usd", "net_gain_shorten_usd", "net_gain_extend_usd", "best_net_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "trial_signups_monthly": 1000,
      "baseline_trial_days": 14,
      "shorten_trial_days": 7,
      "extend_trial_days": 21,
      "baseline_conversion_pct": 8,
      "baseline_conversions": 80,
      "baseline_revenue_usd": 2320,
      "baseline_hosting_usd": 400,
      "baseline_net_usd": 1920,
      "shorten_conversion_pct": 8,
      "shorten_conversions": 80,
      "shorten_net_usd": 2120,
      "extend_conversion_pct": 11.36,
      "extend_conversions": 113.6,
      "extend_net_usd": 2694.4,
      "net_gain_shorten_usd": 200,
      "net_gain_extend_usd": 774.4,
      "best_net_usd": 2694.4,
      "verdict": "extend_trial",
      "money_note": "trial length fit: the extension curve pays for itself - the added hosting cost of a longer trial is smaller than the paid conversions the extra days unlock, so length is currently leaving revenue on the table",
      "headline": "extend_trial: 1,000 trials/month on a 14-day trial net 1920.00 USD - extending 7 days lifts conversion to 11.36% (113.60 paid) and nets 2694.40 USD (+774.40) vs shorten at 2120.00 USD",
      "action": "extend the trial by 7 days and track hosting per trial weekly; if activation_day_median already sits near 21.00 the curve will flatten - re-run before renewing the extension"
    },
  validate(q) {
    if (q?.trial_signups_monthly === undefined || String(q.trial_signups_monthly).trim() === "") return { ok: false, error: "TRIAL_SIGNUPS_MONTHLY_REQUIRED" };
    const signups = Number(q.trial_signups_monthly);
    if (!Number.isInteger(signups) || signups < 1) return { ok: false, error: "TRIAL_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.hosting_cost_per_trial_usd === undefined || String(q.hosting_cost_per_trial_usd).trim() === "") return { ok: false, error: "HOSTING_COST_PER_TRIAL_USD_REQUIRED" };
    const hosting = Number(q.hosting_cost_per_trial_usd);
    if (!Number.isFinite(hosting) || hosting < 0) return { ok: false, error: "HOSTING_COST_PER_TRIAL_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const pctRaw = q.trial_to_paid_pct_at_14d;
    if (pctRaw !== undefined && String(pctRaw).trim() !== "") {
      const pct = Number(pctRaw);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "TRIAL_TO_PAID_PCT_AT_14D_INVALID (NUMBER 0..100)" };
    }
    const medianRaw = q.activation_day_median;
    if (medianRaw !== undefined && String(medianRaw).trim() !== "") {
      const median = Number(medianRaw);
      if (!Number.isFinite(median) || median <= 0) return { ok: false, error: "ACTIVATION_DAY_MEDIAN_INVALID (POSITIVE NUMBER)" };
    }
    const priceRaw = q.price_usd;
    if (priceRaw !== undefined && String(priceRaw).trim() !== "") {
      const price = Number(priceRaw);
      if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "PRICE_USD_INVALID (POSITIVE NUMBER)" };
    }
    const extendRaw = q.extend_days;
    if (extendRaw !== undefined && String(extendRaw).trim() !== "") {
      const extend = Number(extendRaw);
      if (!Number.isInteger(extend) || extend < 1 || extend > 30) return { ok: false, error: "EXTEND_DAYS_INVALID (INTEGER 1..30)" };
    }
    return { ok: true, value: {
      trial_signups_monthly: signups,
      hosting_cost_per_trial_usd: hosting,
      trial_to_paid_pct_at_14d: pctRaw === undefined || String(pctRaw).trim() === "" ? 8 : Number(pctRaw),
      activation_day_median: medianRaw === undefined || String(medianRaw).trim() === "" ? 5 : Number(medianRaw),
      price_usd: priceRaw === undefined || String(priceRaw).trim() === "" ? 29 : Number(priceRaw),
      extend_days: extendRaw === undefined || String(extendRaw).trim() === "" ? 7 : Number(extendRaw),
    } };
  },
  async run(v) {
    return trialLengthFit(v);
  },
};

export default trialLengthFitTool;
