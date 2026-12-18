// x402-payout-threshold-timing: when does your API revenue actually become cash?
// x402 settles per call straight to the payTo wallet on Base, so protocol-native
// revenue has no payout threshold and no payout lag. The threshold-and-lag model
// applies the moment revenue touches anything with a minimum payout or a payout
// schedule: exchange off-ramps (minimum withdrawal), card/stripe-style payout
// schedules, affiliate or marketplace thresholds. This tool prices that gap for a
// seller: days of paid calls needed to clear the threshold, calendar days to the
// first payout after the lag, steady-state balance held in transit, and the share
// of a year's revenue that sits in transit at any moment.
// Deterministic, offline, no network.

export function payoutThresholdTiming(v) {
  // Raw-query direct calls (audit / agents) pass strings; coerce before math,
  // otherwise days + "2" concatenates into "502" calendar days.
  const lag = Number(v.payout_lag_days) || 0;
  const daily = v.price_usdc * v.paid_calls_per_day;
  const daysToThreshold = v.payout_threshold_usdc / daily;
  const calendarToCash = daysToThreshold + lag;
  const inTransit = daily * lag;
  const annualRevenue = daily * 365;
  const annualTransitShare = annualRevenue > 0 ? (inTransit / annualRevenue) * 100 : 0;
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const r1 = (x) => Math.round(x * 10) / 10;

  let verdict, money_note, action;
  if (calendarToCash > 60) {
    verdict = "cash_starved";
    money_note = `first payout lands on day ${r1(calendarToCash)} - over two months of selling before a single dollar of it is spendable, and every call until then funds a balance you cannot touch; that is working capital you are lending for free`;
    action = "cut the time-to-cash, in order of impact: lower the payout threshold, raise price or volume to clear it faster, and move off-ramping to a rail without a minimum withdrawal so the lag, not the threshold, sets the date";
  } else if (calendarToCash >= 14) {
    verdict = "slow_drip";
    money_note = `first payout lands on day ${r1(calendarToCash)} and ${r4(inTransit)} USDC sits in transit at steady state (${r1(annualTransitShare)}% of annual revenue) - survivable, but the threshold is still delaying reinvestment by weeks`;
    action = "keep the rail but tighten the terms: batch off-ramps just above the threshold and shorten the payout lag if your processor offers faster schedules for the same fee";
  } else {
    verdict = "cash_flow_fine";
    money_note = `first payout lands on day ${r1(calendarToCash)} with only ${r4(inTransit)} USDC in transit at steady state (${r1(annualTransitShare)}% of annual revenue) - the threshold is not costing you anything worth optimizing`;
    action = "leave it alone; revisit only if volume drops enough that the threshold starts taking more than two weeks to clear";
  }

  const headline = `payout timing: day ${r1(calendarToCash)} to first cash, ${r4(inTransit)} USDC in transit - verdict ${verdict}`;

  return {
    daily_revenue_usdc: r4(daily),
    days_to_threshold: r1(daysToThreshold),
    payout_lag_days: lag,
    calendar_days_to_cash: r1(calendarToCash),
    in_transit_usdc: r4(inTransit),
    annual_revenue_usdc: r4(annualRevenue),
    annual_in_transit_share_pct: r1(annualTransitShare),
    verdict,
    money_note,
    action,
    headline,
    formula_note: `model: daily_revenue = price_usdc x paid_calls_per_day; days_to_threshold = payout_threshold_usdc / daily_revenue; calendar_days_to_cash = days_to_threshold + payout_lag_days; in_transit = daily_revenue x payout_lag_days; verdicts: cash_starved (calendar_to_cash > 60d), slow_drip (14-60d), cash_flow_fine (<14d). x402 per-call settlement to payTo has no threshold or lag by itself; the numbers here price revenue routed through a minimum-payout off-ramp or a scheduled payout processor.`,
  };
}

export const payoutThresholdTimingTool = {
  slug: "x402-payout-threshold-timing",
  path: "/api/x402/x402-payout-threshold-timing",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Payout Threshold Timing",
  tags: ["x402", "economics", "cashflow"],
  description:
    "Use when you need to know when API revenue actually becomes cash: days of paid calls to clear a payout threshold, calendar days to the first payout after the lag, and the balance held in transit at steady state. Send paid_calls_per_day=, price_usdc=, payout_threshold_usdc=, payout_lag_days= to x402-payout-threshold-timing. $0.002 on Base.",
  params: {
    paid_calls_per_day: { description: "paid calls per day, required" },
    price_usdc: { description: "USDC price per paid call, default 0.002" },
    payout_threshold_usdc: { description: "minimum payout or withdrawal threshold USDC, default 10" },
    payout_lag_days: { description: "days between clearing the threshold and funds landing, default 2" },
  },
  required: ["paid_calls_per_day"],
  exampleQuery: {
    paid_calls_per_day: "100",
    price_usdc: "0.002",
    payout_threshold_usdc: "10",
    payout_lag_days: "2",
  },
  outputSchema: {
    type: "object",
    properties: {
      daily_revenue_usdc: { type: "number" },
      days_to_threshold: { type: "number" },
      payout_lag_days: { type: "number" },
      calendar_days_to_cash: { type: "number" },
      in_transit_usdc: { type: "number" },
      annual_revenue_usdc: { type: "number" },
      annual_in_transit_share_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "daily_revenue_usdc",
      "days_to_threshold",
      "payout_lag_days",
      "calendar_days_to_cash",
      "in_transit_usdc",
      "annual_revenue_usdc",
      "annual_in_transit_share_pct",
      "verdict",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
    daily_revenue_usdc: 0.2,
    days_to_threshold: 50,
    payout_lag_days: 2,
    calendar_days_to_cash: 52,
    in_transit_usdc: 0.4,
    annual_revenue_usdc: 73,
    annual_in_transit_share_pct: 0.5,
    verdict: "slow_drip",
    money_note:
      "first payout lands on day 52 and 0.4 USDC sits in transit at steady state (0.5% of annual revenue) - survivable, but the threshold is still delaying reinvestment by weeks",
    action:
      "keep the rail but tighten the terms: batch off-ramps just above the threshold and shorten the payout lag if your processor offers faster schedules for the same fee",
    headline: "payout timing: day 52 to first cash, 0.4 USDC in transit - verdict slow_drip",
    formula_note:
      "model: daily_revenue = price_usdc x paid_calls_per_day; days_to_threshold = payout_threshold_usdc / daily_revenue; calendar_days_to_cash = days_to_threshold + payout_lag_days; in_transit = daily_revenue x payout_lag_days; verdicts: cash_starved (calendar_to_cash > 60d), slow_drip (14-60d), cash_flow_fine (<14d). x402 per-call settlement to payTo has no threshold or lag by itself; the numbers here price revenue routed through a minimum-payout off-ramp or a scheduled payout processor.",
  },
  validate(q) {
    const num = (k, { min = 0, integer = false, def } = {}) => {
      const raw = q?.[k];
      if (raw === undefined || raw === "" || String(raw).trim() === "") {
        if (def !== undefined) return { ok: true, n: def };
        return { ok: false, error: `${k.toUpperCase()}_REQUIRED`, hint: `send ${k}= as a number` };
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) return { ok: false, error: `${k.toUpperCase()}_INVALID (NUMBER)`, hint: `${k} must be a number` };
      if (integer && !Number.isInteger(n)) return { ok: false, error: `${k.toUpperCase()}_INVALID (INTEGER)`, hint: `${k} must be a whole number` };
      if (n < min) return { ok: false, error: `${k.toUpperCase()}_INVALID (>= ${min})`, hint: `${k} must be >= ${min}` };
      return { ok: true, n };
    };
    const calls = num("paid_calls_per_day", { min: 1, integer: true });
    if (!calls.ok) return calls;
    const price = num("price_usdc", { min: 0.000001, def: 0.002 });
    if (!price.ok) return price;
    const threshold = num("payout_threshold_usdc", { min: 0, def: 10 });
    if (!threshold.ok) return threshold;
    const lag = num("payout_lag_days", { min: 0, integer: true, def: 2 });
    if (!lag.ok) return lag;
    return {
      ok: true,
      value: {
        paid_calls_per_day: calls.n,
        price_usdc: price.n,
        payout_threshold_usdc: threshold.n,
        payout_lag_days: lag.n,
      },
    };
  },
  run(v) {
    return payoutThresholdTiming(v);
  },
};
