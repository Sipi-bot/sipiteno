// x402-build-minute-cost: before a team signs a Vercel/Netlify-style CI plan,
// price the build-minute meter - monthly build minutes vs the included pool,
// overage USD, what a build cache would cut, and the engineer idle wait while
// pipelines run. CI looks cheap per minute but overage is pure vendor margin
// and queued builds park a human at $70/hour. One call answers "is the meter
// or the wait the real bill": add_cache / upgrade_plan / within_included.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function buildMinuteVerdict(overage, overage_after) {
  if (overage > 50 && overage_after < overage) return "add_cache";
  if (overage > 200) return "upgrade_plan";
  return "within_included";
}

export function buildMinuteCost({ builds_per_day, avg_build_minutes, included_minutes, overage_per_minute_usd, cache_savings_pct = 30, engineer_wait_hourly_usd = 70 } = {}) {
  const builds = Number(builds_per_day);
  const avg = Number(avg_build_minutes);
  const included = Number(included_minutes);
  const perMinute = Number(overage_per_minute_usd);
  const cache = Number(cache_savings_pct);
  const hourly = Number(engineer_wait_hourly_usd);

  const monthly_minutes = r2(builds * avg * 22);
  const billed_minutes = Math.max(0, monthly_minutes - included);
  const overage = r2(billed_minutes * perMinute);
  const cache_cut = r2(monthly_minutes * (cache / 100));
  const after_cache_billed = Math.max(0, monthly_minutes - cache_cut - included);
  const overage_after = r2(after_cache_billed * perMinute);
  const wait_cost = r2(builds * 22 * ((avg * (1 - cache / 100)) / 60) * hourly * 0.2);
  const total_monthly = r2(overage + wait_cost);
  const verdict = buildMinuteVerdict(overage, overage_after);

  const copy = {
    add_cache: {
      money_note: "build-minute cost: overage minutes are pure margin for the CI vendor - a warm cache re-runs none of that work and hands the savings straight back",
      headline: `add_cache: a build cache cuts overage from ${overage.toFixed(2)} to ${overage_after.toFixed(2)} USD/month - bill minutes you never run`,
      action: "wire the build cache (layer/docker/pnpm store) before buying more included minutes - cached builds stop paying overage per minute",
    },
    upgrade_plan: {
      money_note: "build-minute cost: overage past 200 USD/month means the plan tier is priced for a smaller team - you are paying list price for volume the next tier bundles",
      headline: `upgrade_plan: ${overage.toFixed(2)} USD/month in overage outruns the included pool - the next CI tier is cheaper than the meter`,
      action: "move to the next plan tier or negotiate committed minutes - the cache helps but cannot close a gap this size",
    },
    within_included: {
      money_note: "build-minute cost: billed minutes stay inside the included pool - but every queued build still parks an engineer at hourly rate, and idle wait is the bill nobody invoices for",
      headline: `within_included: ${overage.toFixed(2)} USD overage on ${included} included minutes - the real CI bill here is ${wait_cost.toFixed(2)} USD/month of engineer idle wait, not minutes`,
      action: "keep the plan and wire the build cache - it cannot cut overage you do not have, but it shrinks the idle wait",
    },
  };

  return {
    monthly_minutes,
    billed_minutes,
    overage,
    cache_cut,
    overage_after,
    wait_cost,
    total_monthly,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const buildMinuteCostTool = {
  slug: "x402-build-minute-cost",
  path: "/api/x402/x402-build-minute-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Build Minute Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "Signing a Vercel/Netlify-style CI plan? x402-build-minute-cost prices the build-minute meter: monthly minutes vs the included pool, overage USD, cache savings and engineer idle wait. Use when sizing CI plans. Returns overage, overage_after, wait_cost, total_monthly, add_cache / upgrade_plan / within_included. Pure math, no network. $0.002 on Base. Params: builds_per_day, avg_build_minutes, included_minutes, overage_per_minute_usd (all required); cache_savings_pct, engineer_wait_hourly_usd.",
  params: {
    builds_per_day: { description: "CI builds triggered per day, required, integer >= 1" },
    avg_build_minutes: { description: "average minutes per build, required, number > 0" },
    included_minutes: { description: "build minutes included in the plan per month, required, integer >= 0" },
    overage_per_minute_usd: { description: "USD charged per billed minute past the included pool, required, >= 0" },
    cache_savings_pct: { description: "percent of build minutes a warm cache would cut, default 30 (0-100)" },
    engineer_wait_hourly_usd: { description: "hourly cost of the engineer waiting on pipelines, default 70" },
  },
  required: ["builds_per_day", "avg_build_minutes", "included_minutes", "overage_per_minute_usd"],
  exampleQuery: {
    builds_per_day: "15",
    avg_build_minutes: "8",
    included_minutes: "6000",
    overage_per_minute_usd: "0.008",
    cache_savings_pct: "30",
    engineer_wait_hourly_usd: "70",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_minutes: { type: "number" },
      billed_minutes: { type: "number" },
      overage: { type: "number" },
      cache_cut: { type: "number" },
      overage_after: { type: "number" },
      wait_cost: { type: "number" },
      total_monthly: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["monthly_minutes", "billed_minutes", "overage", "cache_cut", "overage_after", "wait_cost", "total_monthly", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "monthly_minutes": 2640,
      "billed_minutes": 0,
      "overage": 0,
      "cache_cut": 792,
      "overage_after": 0,
      "wait_cost": 431.2,
      "total_monthly": 431.2,
      "verdict": "within_included",
      "money_note": "build-minute cost: billed minutes stay inside the included pool - but every queued build still parks an engineer at hourly rate, and idle wait is the bill nobody invoices for",
      "headline": "within_included: 0.00 USD overage on 6000 included minutes - the real CI bill here is 431.20 USD/month of engineer idle wait, not minutes",
      "action": "keep the plan and wire the build cache - it cannot cut overage you do not have, but it shrinks the idle wait"
    },
  validate(q) {
    if (q?.builds_per_day === undefined || String(q.builds_per_day).trim() === "") return { ok: false, error: "BUILDS_PER_DAY_REQUIRED" };
    const builds = Number(q.builds_per_day);
    if (!Number.isInteger(builds) || builds < 1) return { ok: false, error: "BUILDS_PER_DAY_INVALID (INTEGER >= 1)" };
    if (q?.avg_build_minutes === undefined || String(q.avg_build_minutes).trim() === "") return { ok: false, error: "AVG_BUILD_MINUTES_REQUIRED" };
    const avg = Number(q.avg_build_minutes);
    if (!Number.isFinite(avg) || avg <= 0) return { ok: false, error: "AVG_BUILD_MINUTES_INVALID (POSITIVE NUMBER)" };
    if (q?.included_minutes === undefined || String(q.included_minutes).trim() === "") return { ok: false, error: "INCLUDED_MINUTES_REQUIRED" };
    const included = Number(q.included_minutes);
    if (!Number.isInteger(included) || included < 0) return { ok: false, error: "INCLUDED_MINUTES_INVALID (INTEGER >= 0)" };
    if (q?.overage_per_minute_usd === undefined || String(q.overage_per_minute_usd).trim() === "") return { ok: false, error: "OVERAGE_PER_MINUTE_USD_REQUIRED" };
    const perMinute = Number(q.overage_per_minute_usd);
    if (!Number.isFinite(perMinute) || perMinute < 0) return { ok: false, error: "OVERAGE_PER_MINUTE_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const cacheRaw = q.cache_savings_pct;
    if (cacheRaw !== undefined && String(cacheRaw).trim() !== "") {
      const cache = Number(cacheRaw);
      if (!Number.isFinite(cache) || cache < 0 || cache > 100) return { ok: false, error: "CACHE_SAVINGS_PCT_INVALID (NUMBER 0-100)" };
    }
    const hourlyRaw = q.engineer_wait_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly < 0) return { ok: false, error: "ENGINEER_WAIT_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      builds_per_day: builds,
      avg_build_minutes: avg,
      included_minutes: included,
      overage_per_minute_usd: perMinute,
      cache_savings_pct: cacheRaw === undefined || String(cacheRaw).trim() === "" ? 30 : Number(cacheRaw),
      engineer_wait_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 70 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return buildMinuteCost(v);
  },
};

export default buildMinuteCostTool;
