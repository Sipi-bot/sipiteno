// x402-ad-fatigue-rotate: before an agent keeps scaling a Facebook/Google ad
// set that has been running for weeks, price the fatigue. CTR decays as
// audiences burn out; the cheap fix is a new creative batch, the expensive
// one is paying inflated CPAs for another month. One call answers "is
// rotating the creative worth it today": rotate_now / refresh_soon /
// still_fresh. Pure math, no network. $0.002 USDC on Base.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// inflation ratio cap: CPA may never be modeled as more than 3x baseline
const INFLATION_RATIO_CAP = 3;
const NEW_CREATIVE_COST_USD = 800;

export function adFatigueVerdict(fatigue_pct, wasted_30d_usd, new_creative_cost_usd = NEW_CREATIVE_COST_USD) {
  if (fatigue_pct > 35 && wasted_30d_usd > 3 * new_creative_cost_usd) return "rotate_now";
  if (fatigue_pct >= 20) return "refresh_soon";
  return "still_fresh";
}

export function adFatigueRotate({ daily_spend_usd, ctr_start_pct, ctr_now_pct, days_running, target_ctr_pct, cpa_baseline_usd } = {}) {
  const spend = Number(daily_spend_usd);
  const start = Number(ctr_start_pct);
  const now = Number(ctr_now_pct);
  const days = Number(days_running);
  const target = Number(target_ctr_pct) || 1.0;
  const cpaBase = Number(cpa_baseline_usd) || 40;

  const ctr_lost_ratio = start > 0 ? r4((start - now) / start) : 0;
  const fatigue_pct = r2(ctr_lost_ratio * 100);
  const raw_inflation_ratio = now > 0 ? start / now - 1 : INFLATION_RATIO_CAP;
  const inflation_ratio = Math.min(raw_inflation_ratio, INFLATION_RATIO_CAP);
  const cpa_inflation_usd = r2(cpaBase * inflation_ratio);
  const wasted_30d_usd = r2(spend * inflation_ratio * 30);
  const new_creative_cost_usd = NEW_CREATIVE_COST_USD;
  const verdict = adFatigueVerdict(fatigue_pct, wasted_30d_usd, new_creative_cost_usd);

  const copy = {
    rotate_now: {
      money_note: "ad fatigue rotate: CTR decay has crossed the fatigue line and the next 30 days of inflated CPAs cost over 3x a fresh creative batch - every day of delay burns spend that a rotation would recover",
      headline: `rotate_now: CTR fell ${start}% -> ${now}% over ${days} days (${fatigue_pct}% fatigue) - an estimated ${wasted_30d_usd.toFixed(2)} USD of waste in the next 30 days vs ${new_creative_cost_usd.toFixed(2)} USD for new creative`,
      action: `pause or rotate the creative this week and brief a new batch against the ${target}% CTR target; re-run with the new set's first-week CTR as ctr_start_pct to watch the fresh decay curve`,
    },
    refresh_soon: {
      money_note: "ad fatigue rotate: CTR decay is real but the waste does not yet cover 3x the cost of new creative - schedule the rotation instead of emergency-pausing, and hold budget steady until the numbers tip",
      headline: `refresh_soon: CTR fell ${start}% -> ${now}% over ${days} days (${fatigue_pct}% fatigue) - estimated ${wasted_30d_usd.toFixed(2)} USD of 30-day waste vs ${new_creative_cost_usd.toFixed(2)} USD for new creative`,
      action: `queue new creative variants now and set a check-in in 7 days; re-run with updated ctr_now_pct and rotate the moment fatigue clears 35% with waste above 3x cost`,
    },
    still_fresh: {
      money_note: "ad fatigue rotate: CTR is holding within normal decay - the audience is not burned out yet, so new creative would spend production budget to fix a problem that does not exist",
      headline: `still_fresh: CTR at ${now}% vs ${start}% start over ${days} days (only ${fatigue_pct}% fatigue) - ${wasted_30d_usd.toFixed(2)} USD modeled waste does not justify ${new_creative_cost_usd.toFixed(2)} USD of new creative yet`,
      action: `keep scaling the current creative and re-run weekly; the moment fatigue crosses 20% start prepping variants so rotation is ready before the 35% line`,
    },
  };

  return {
    fatigue_pct,
    ctr_lost_ratio,
    inflation_ratio,
    cpa_inflation_usd,
    wasted_30d_usd,
    new_creative_cost_usd,
    days_running: days,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const adFatigueRotateTool = {
  slug: "x402-ad-fatigue-rotate",
  path: "/api/x402/x402-ad-fatigue-rotate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Ad Fatigue Rotate",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-ad-fatigue-rotate decides when rotating ad creative pays: CTR decay vs the cost of a new batch. Use before scaling a Facebook/Google ad set that has run for weeks. Returns fatigue_pct, cpa_inflation_usd, wasted_30d_usd, rotate_now / refresh_soon / still_fresh. Pure math, no network. $0.002 on Base. Params: daily_spend_usd= (required), ctr_start_pct= (required), ctr_now_pct= (required), days_running= (required), target_ctr_pct=, cpa_baseline_usd=.",
  params: {
    daily_spend_usd: { description: "current daily ad spend in USD, required, > 0" },
    ctr_start_pct: { description: "CTR in percent when the creative launched, required, > 0" },
    ctr_now_pct: { description: "current CTR in percent, required, > 0 and below ctr_start_pct" },
    days_running: { description: "days the creative has been live, required, integer >= 1" },
    target_ctr_pct: { description: "CTR target in percent used in the rotation brief, default 1.0" },
    cpa_baseline_usd: { description: "baseline CPA in USD at launch CTR, default 40" },
  },
  required: ["daily_spend_usd", "ctr_start_pct", "ctr_now_pct", "days_running"],
  exampleQuery: {
    daily_spend_usd: "500",
    ctr_start_pct: "1.8",
    ctr_now_pct: "0.9",
    days_running: "60",
    target_ctr_pct: "1.0",
    cpa_baseline_usd: "40",
  },
  outputSchema: {
    type: "object",
    properties: {
      fatigue_pct: { type: "number" },
      ctr_lost_ratio: { type: "number" },
      inflation_ratio: { type: "number" },
      cpa_inflation_usd: { type: "number" },
      wasted_30d_usd: { type: "number" },
      new_creative_cost_usd: { type: "number" },
      days_running: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["fatigue_pct", "ctr_lost_ratio", "inflation_ratio", "cpa_inflation_usd", "wasted_30d_usd", "new_creative_cost_usd", "days_running", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "fatigue_pct": 50,
      "ctr_lost_ratio": 0.5,
      "inflation_ratio": 1,
      "cpa_inflation_usd": 40,
      "wasted_30d_usd": 15000,
      "new_creative_cost_usd": 800,
      "days_running": 60,
      "verdict": "rotate_now",
      "money_note": "ad fatigue rotate: CTR decay has crossed the fatigue line and the next 30 days of inflated CPAs cost over 3x a fresh creative batch - every day of delay burns spend that a rotation would recover",
      "headline": "rotate_now: CTR fell 1.8% -> 0.9% over 60 days (50% fatigue) - an estimated 15000.00 USD of waste in the next 30 days vs 800.00 USD for new creative",
      "action": "pause or rotate the creative this week and brief a new batch against the 1% CTR target; re-run with the new set's first-week CTR as ctr_start_pct to watch the fresh decay curve"
    },
  validate(q) {
    if (q?.daily_spend_usd === undefined || String(q.daily_spend_usd).trim() === "") return { ok: false, error: "DAILY_SPEND_USD_REQUIRED" };
    const spend = Number(q.daily_spend_usd);
    if (!Number.isFinite(spend) || spend <= 0) return { ok: false, error: "DAILY_SPEND_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.ctr_start_pct === undefined || String(q.ctr_start_pct).trim() === "") return { ok: false, error: "CTR_START_PCT_REQUIRED" };
    const start = Number(q.ctr_start_pct);
    if (!Number.isFinite(start) || start <= 0) return { ok: false, error: "CTR_START_PCT_INVALID (POSITIVE NUMBER)" };
    if (q?.ctr_now_pct === undefined || String(q.ctr_now_pct).trim() === "") return { ok: false, error: "CTR_NOW_PCT_REQUIRED" };
    const now = Number(q.ctr_now_pct);
    if (!Number.isFinite(now) || now <= 0) return { ok: false, error: "CTR_NOW_PCT_INVALID (POSITIVE NUMBER)" };
    if (now >= start) return { ok: false, error: "CTR_NOW_PCT_INVALID (MUST BE BELOW CTR_START_PCT - NO FATIGUE TO PRICE)" };
    if (q?.days_running === undefined || String(q.days_running).trim() === "") return { ok: false, error: "DAYS_RUNNING_REQUIRED" };
    const days = Number(q.days_running);
    if (!Number.isInteger(days) || days < 1) return { ok: false, error: "DAYS_RUNNING_INVALID (INTEGER >= 1)" };
    const targetRaw = q.target_ctr_pct;
    if (targetRaw !== undefined && String(targetRaw).trim() !== "") {
      const target = Number(targetRaw);
      if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "TARGET_CTR_PCT_INVALID (POSITIVE NUMBER)" };
    }
    const cpaRaw = q.cpa_baseline_usd;
    if (cpaRaw !== undefined && String(cpaRaw).trim() !== "") {
      const cpa = Number(cpaRaw);
      if (!Number.isFinite(cpa) || cpa <= 0) return { ok: false, error: "CPA_BASELINE_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      daily_spend_usd: spend,
      ctr_start_pct: start,
      ctr_now_pct: now,
      days_running: days,
      target_ctr_pct: targetRaw === undefined || String(targetRaw).trim() === "" ? 1.0 : Number(targetRaw),
      cpa_baseline_usd: cpaRaw === undefined || String(cpaRaw).trim() === "" ? 40 : Number(cpaRaw),
    } };
  },
  async run(v) {
    return adFatigueRotate(v);
  },
};

export default adFatigueRotateTool;
