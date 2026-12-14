// x402-rank-tracking-cost: SEO-rank-tracking analog - what manual rank checks
// really cost in labor vs the tracking tool plan; verdicts keep_tool /
// downgrade_plan / manual_ok.

const round2 = (n) => Math.round(n * 100) / 100;

export function rankTrackingCost(v = {}) {
  const manual_labor_usd = round2(v.manual_checks_per_month * v.minutes_per_check * (1 / 60) * v.hourly_rate_usd);
  const checks_needed_weekly_usd = round2((v.keywords_tracked / 7) * 4.33 * v.minutes_per_check * (1 / 60) * v.hourly_rate_usd);
  const total_tool_monthly_usd = round2(v.plan_cost_usd);
  const labor_at_stake_usd = checks_needed_weekly_usd;
  const saving_pct = manual_labor_usd > total_tool_monthly_usd
    ? round2(100 * (1 - total_tool_monthly_usd / manual_labor_usd))
    : 0;
  let verdict;
  if (saving_pct >= 60) verdict = "keep_tool";
  else if (v.plan_cost_usd > 0 && v.plan_cost_usd > manual_labor_usd) verdict = "downgrade_plan";
  else verdict = "manual_ok";
  const copy = {
    keep_tool: {
      money_note: "rank tracking: the plan costs a fraction of the hours it replaces - every rank check you don't run by hand is margin you keep",
      headline: `keep_tool: ${total_tool_monthly_usd.toFixed(2)} USD plan vs ${manual_labor_usd.toFixed(2)} USD of manual checks - ${saving_pct.toFixed(2)}% saved`,
      action: "keep the plan and stop touching spreadsheets; re-score after any keyword-count or price change",
    },
    downgrade_plan: {
      money_note: "rank tracking: the plan costs more than the manual labor it replaces - you are paying a premium to track less than you'd check by hand",
      headline: `downgrade_plan: ${total_tool_monthly_usd.toFixed(2)} USD plan vs ${manual_labor_usd.toFixed(2)} USD of manual checking - the tool is the expensive employee`,
      action: "drop to the cheaper tier or cut tracked keywords until the plan costs less than the labor it replaces; renegotiate or walk",
    },
    manual_ok: {
      money_note: "rank tracking: manual checks cost about what the plan costs at your current volume - either way you pay, so pick the one you'll actually do",
      headline: `manual_ok: ${manual_labor_usd.toFixed(2)} USD manual vs ${total_tool_monthly_usd.toFixed(2)} USD plan - too close to call at this volume`,
      action: "lock a fixed weekly check calendar or grab the plan only on discount; re-score when keywords double",
    },
  };
  return {
    manual_labor_usd,
    checks_needed_weekly_usd,
    total_tool_monthly_usd,
    labor_at_stake_usd,
    saving_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const rankTrackingCostTool = {
  slug: "x402-rank-tracking-cost",
  path: "/api/x402/x402-rank-tracking-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Rank Tracking Cost",
  tags: ["agent-tools", "seo", "cost"],
  description:
    "x402 rank tracking cost: Pay for Ahrefs/SEMrush rank tracking or check by hand? x402-rank-tracking-cost prices the manual labor you do and the full weekly coverage your keywords need, vs the plan price, returning keep_tool / downgrade_plan / manual_ok. Deterministic math, no account, $0.002 on Base. Params: keywords_tracked= (required, int >=10), plan_cost_usd= (required, >=0), manual_checks_per_month= (required, int >=1), minutes_per_check= (>0), hourly_rate_usd= (>0).",
  params: {
    keywords_tracked: { description: "keywords tracked, required, integer >= 10" },
    plan_cost_usd: { description: "monthly rank-tracking plan cost, required, number >= 0" },
    manual_checks_per_month: { description: "manual rank checks you actually run per month, required, integer >= 1" },
    minutes_per_check: { description: "minutes per manual check, required, number > 0" },
    hourly_rate_usd: { description: "hourly rate of whoever checks, required, number > 0" },
  },
  required: ["keywords_tracked", "plan_cost_usd", "manual_checks_per_month", "minutes_per_check", "hourly_rate_usd"],
  exampleQuery: {
    keywords_tracked: "750",
    plan_cost_usd: "199",
    manual_checks_per_month: "40",
    minutes_per_check: "6",
    hourly_rate_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      manual_labor_usd: { type: "number" },
      checks_needed_weekly_usd: { type: "number" },
      total_tool_monthly_usd: { type: "number" },
      labor_at_stake_usd: { type: "number" },
      saving_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["manual_labor_usd", "checks_needed_weekly_usd", "total_tool_monthly_usd", "labor_at_stake_usd", "saving_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    "manual_labor_usd": 140,
    "checks_needed_weekly_usd": 1623.75,
    "total_tool_monthly_usd": 199,
    "labor_at_stake_usd": 1623.75,
    "saving_pct": 0,
    "verdict": "downgrade_plan",
    "money_note": "rank tracking: the plan costs more than the manual labor it replaces - you are paying a premium to track less than you'd check by hand",
    "headline": "downgrade_plan: 199.00 USD plan vs 140.00 USD of manual checking - the tool is the expensive employee",
    "action": "drop to the cheaper tier or cut tracked keywords until the plan costs less than the labor it replaces; renegotiate or walk",
  },
  validate(q) {
    if (q?.keywords_tracked === undefined || String(q.keywords_tracked).trim() === "") return { ok: false, error: "KEYWORDS_TRACKED_REQUIRED" };
    const keywords_tracked = Number(q.keywords_tracked);
    if (!Number.isInteger(keywords_tracked) || keywords_tracked < 10) return { ok: false, error: "KEYWORDS_TRACKED_INVALID (INTEGER >= 10)" };
    if (q?.plan_cost_usd === undefined || String(q.plan_cost_usd).trim() === "") return { ok: false, error: "PLAN_COST_USD_REQUIRED" };
    const plan_cost_usd = Number(q.plan_cost_usd);
    if (!Number.isFinite(plan_cost_usd) || plan_cost_usd < 0) return { ok: false, error: "PLAN_COST_USD_INVALID (NUMBER >= 0)" };
    if (q?.manual_checks_per_month === undefined || String(q.manual_checks_per_month).trim() === "") return { ok: false, error: "MANUAL_CHECKS_PER_MONTH_REQUIRED" };
    const manual_checks_per_month = Number(q.manual_checks_per_month);
    if (!Number.isInteger(manual_checks_per_month) || manual_checks_per_month < 1) return { ok: false, error: "MANUAL_CHECKS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.minutes_per_check === undefined || String(q.minutes_per_check).trim() === "") return { ok: false, error: "MINUTES_PER_CHECK_REQUIRED" };
    const minutes_per_check = Number(q.minutes_per_check);
    if (!Number.isFinite(minutes_per_check) || minutes_per_check <= 0) return { ok: false, error: "MINUTES_PER_CHECK_INVALID (POSITIVE NUMBER)" };
    if (q?.hourly_rate_usd === undefined || String(q.hourly_rate_usd).trim() === "") return { ok: false, error: "HOURLY_RATE_USD_REQUIRED" };
    const hourly_rate_usd = Number(q.hourly_rate_usd);
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)" };
    return { ok: true, value: { keywords_tracked, plan_cost_usd, manual_checks_per_month, minutes_per_check, hourly_rate_usd } };
  },
  async run(v) {
    return rankTrackingCost(v);
  },
};

export default rankTrackingCostTool;
