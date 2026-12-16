// x402-lifetime-deal-fit: should a subscription product sell a lifetime deal
// (AppSumo/LTD analog)? LTD net cash after refunds, the recurring revenue those
// buyers would have paid as normal subscribers, the annual support carry LTD
// seats add, and a verdict, returning avoid_ltd / cap_ltd / run_ltd.

const round2 = (n) => Math.round(n * 100) / 100;

function lifetimeDealFit(v) {
  const gross_ltd_usd = round2(v.seats_sold * v.price_ltd_usd);
  const refunds_usd = round2(gross_ltd_usd * v.refund_rate_pct / 100);
  const net_cash_usd = round2(gross_ltd_usd - refunds_usd);
  const support_first_year_usd = round2(v.seats_sold * v.support_cost_usd_per_seat_year);
  const recurring_foregone_usd = round2(v.seats_sold * v.avg_monthly_value_usd * v.avg_lifetime_months);
  const total_cost_usd = round2(recurring_foregone_usd + support_first_year_usd);
  let verdict;
  if (total_cost_usd >= 2 * net_cash_usd) verdict = "avoid_ltd";
  else if (total_cost_usd >= net_cash_usd) verdict = "cap_ltd";
  else verdict = "run_ltd";
  const copy = {
    avoid_ltd: {
      money_note:
        "lifetime-deal fit: the recurring revenue these buyers would have paid plus their support carry costs at least twice the LTD cash - the deal destroys value, keep the subscription",
      action:
        "kill the LTD plan entirely, or move the discount to an annual plan (same cash earlier, recurring revenue intact), and re-run this tool only if churn or ARPU changes the math",
    },
    cap_ltd: {
      money_note:
        "lifetime-deal fit: LTD cash roughly breaks even against the recurring revenue and support it consumes - worth running only as a bounded cash grab",
      action:
        "hard-cap the LTD tier (seats and campaign window), gate it away from your core audience, and re-run this tool with the capped seats before launch",
    },
    run_ltd: {
      money_note:
        "lifetime-deal fit: the LTD cash beats the recurring revenue and support it costs - these buyers are low ARPU or high churn anyway, so cash now is the better trade",
      action:
        "launch the LTD with the refund policy explicit up front, keep support self-serve for LTD seats, and re-run this tool after the campaign with real refund and support numbers",
    },
  };
  const headline = `lifetime-deal fit: ${v.seats_sold} seats at ${v.price_ltd_usd} USD nets ${net_cash_usd} USD after ${v.refund_rate_pct}% refunds; those seats cost ${total_cost_usd} USD in foregone recurring revenue and first-year support`;
  return {
    gross_ltd_usd,
    refunds_usd,
    net_cash_usd,
    support_first_year_usd,
    recurring_foregone_usd,
    total_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "gross_ltd_usd = seats_sold * price_ltd_usd; refunds_usd = gross_ltd_usd * refund_rate_pct/100; net_cash_usd = gross_ltd_usd - refunds_usd; support_first_year_usd = seats_sold * support_cost_usd_per_seat_year; recurring_foregone_usd = seats_sold * avg_monthly_value_usd * avg_lifetime_months; total_cost_usd = recurring_foregone_usd + support_first_year_usd; verdict = avoid_ltd if total_cost_usd >= 2*net_cash_usd, cap_ltd if total_cost_usd >= net_cash_usd, else run_ltd.",
  };
}

export const lifetimeDealFitTool = {
  slug: "x402-lifetime-deal-fit",
  path: "/api/x402/x402-lifetime-deal-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Lifetime Deal Fit",
  tags: ["agent-tools", "saas-metrics", "cost"],
  description:
    "x402-lifetime-deal-fit: should a subscription product sell a lifetime deal? LTD net cash after refunds, the recurring revenue those buyers would have paid as normal subscribers, first-year support carry, and a verdict, returning avoid_ltd / cap_ltd / run_ltd. Params: seats_sold=, price_ltd_usd=, avg_monthly_value_usd=, avg_lifetime_months=, support_cost_usd_per_seat_year=, refund_rate_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    seats_sold: { description: "lifetime-deal seats/codes you plan to sell, required" },
    price_ltd_usd: { description: "one-time USD price per lifetime seat, required" },
    avg_monthly_value_usd: { description: "monthly USD a normal paying subscriber brings, required" },
    avg_lifetime_months: { description: "expected subscription lifetime in months for a normal subscriber, required" },
    support_cost_usd_per_seat_year: { description: "annual USD support cost per lifetime seat (LTD seats are support-heavy), required" },
    refund_rate_pct: { description: "expected LTD refund rate, 0-100, required" },
  },
  required: [
    "seats_sold",
    "price_ltd_usd",
    "avg_monthly_value_usd",
    "avg_lifetime_months",
    "support_cost_usd_per_seat_year",
    "refund_rate_pct",
  ],
  exampleQuery: {
    seats_sold: "300",
    price_ltd_usd: "69",
    avg_monthly_value_usd: "9",
    avg_lifetime_months: "8",
    support_cost_usd_per_seat_year: "15",
    refund_rate_pct: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      gross_ltd_usd: { type: "number" },
      refunds_usd: { type: "number" },
      net_cash_usd: { type: "number" },
      support_first_year_usd: { type: "number" },
      recurring_foregone_usd: { type: "number" },
      total_cost_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "net_cash_usd"],
  },
  outputExample: {
    gross_ltd_usd: 20700,
    refunds_usd: 3105,
    net_cash_usd: 17595,
    support_first_year_usd: 4500,
    recurring_foregone_usd: 21600,
    total_cost_usd: 26100,
    verdict: "cap_ltd",
    money_note:
      "lifetime-deal fit: LTD cash roughly breaks even against the recurring revenue and support it consumes - worth running only as a bounded cash grab",
    headline:
      "lifetime-deal fit: 300 seats at 69 USD nets 17595 USD after 15% refunds; those seats cost 26100 USD in foregone recurring revenue and first-year support",
    action:
      "hard-cap the LTD tier (seats and campaign window), gate it away from your core audience, and re-run this tool with the capped seats before launch",
    formula_note:
      "gross_ltd_usd = seats_sold * price_ltd_usd; refunds_usd = gross_ltd_usd * refund_rate_pct/100; net_cash_usd = gross_ltd_usd - refunds_usd; support_first_year_usd = seats_sold * support_cost_usd_per_seat_year; recurring_foregone_usd = seats_sold * avg_monthly_value_usd * avg_lifetime_months; total_cost_usd = recurring_foregone_usd + support_first_year_usd; verdict = avoid_ltd if total_cost_usd >= 2*net_cash_usd, cap_ltd if total_cost_usd >= net_cash_usd, else run_ltd.",
  },
  validate(q) {
    const seats_sold = Number(q?.seats_sold);
    if (!Number.isInteger(seats_sold) || seats_sold < 0) return { ok: false, error: "SEATS_SOLD_INVALID (integer >= 0)" };
    const price_ltd_usd = Number(q?.price_ltd_usd);
    if (!Number.isFinite(price_ltd_usd) || price_ltd_usd < 0) return { ok: false, error: "PRICE_LTD_USD_INVALID (number >= 0)" };
    const avg_monthly_value_usd = Number(q?.avg_monthly_value_usd);
    if (!Number.isFinite(avg_monthly_value_usd) || avg_monthly_value_usd < 0) return { ok: false, error: "AVG_MONTHLY_VALUE_USD_INVALID (number >= 0)" };
    const avg_lifetime_months = Number(q?.avg_lifetime_months);
    if (!Number.isFinite(avg_lifetime_months) || avg_lifetime_months < 0) return { ok: false, error: "AVG_LIFETIME_MONTHS_INVALID (number >= 0)" };
    const support_cost_usd_per_seat_year = Number(q?.support_cost_usd_per_seat_year);
    if (!Number.isFinite(support_cost_usd_per_seat_year) || support_cost_usd_per_seat_year < 0) return { ok: false, error: "SUPPORT_COST_USD_PER_SEAT_YEAR_INVALID (number >= 0)" };
    const refund_rate_pct = Number(q?.refund_rate_pct);
    if (!Number.isFinite(refund_rate_pct) || refund_rate_pct < 0 || refund_rate_pct > 100) return { ok: false, error: "REFUND_RATE_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        seats_sold,
        price_ltd_usd,
        avg_monthly_value_usd,
        avg_lifetime_months,
        support_cost_usd_per_seat_year,
        refund_rate_pct,
      },
    };
  },
  run(v) {
    const check = lifetimeDealFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return lifetimeDealFit(check.value);
  },
};
