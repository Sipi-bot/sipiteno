// x402-loyalty-points-fit: before an ecommerce CFO signs for Smile.io/Yotpo
// Loyalty, price the points liability like the liability line it is - repeat
// orders from the repeat rate, extra orders from the claimed repeat-purchase
// lift, points issued at points_back_pct of order value, then only the
// redeemed slice (redemption_rate_pct) plus the flat platform cost actually
// burn cash. If lift revenue does not clear redeemed points + program cost
// with margin, the answer is a plain cashback or no program at all:
// fund_loyalty / cashback_instead / skip_program. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function loyaltyVerdict(net_usd, roi_pct, total_spend_usd) {
  if (net_usd <= 0) return "skip_program";
  if (total_spend_usd <= 0 || roi_pct >= 25) return "fund_loyalty";
  return "cashback_instead";
}

export function loyaltyPointsFit({ customers, repeat_rate_pct, points_back_pct, avg_order_value_usd, redemption_rate_pct, program_cost_usd, lift_on_repeat_pct } = {}) {
  const custs = Number(customers);
  const repeatRate = Number(repeat_rate_pct);
  const pointsBack = Number(points_back_pct);
  const aov = Number(avg_order_value_usd);
  const redemption = Number.isFinite(Number(redemption_rate_pct)) ? Number(redemption_rate_pct) : 60;
  const programCost = Number.isFinite(Number(program_cost_usd)) ? Number(program_cost_usd) : 0;
  const lift = Number.isFinite(Number(lift_on_repeat_pct)) ? Number(lift_on_repeat_pct) : 10;

  const base_repeat_orders = r2((custs * repeatRate) / 100);
  const base_repeat_revenue = r2(base_repeat_orders * aov);
  const lift_orders = r2((base_repeat_orders * lift) / 100);
  const lift_revenue_usd = r2(lift_orders * aov);
  const points_liability_usd = r2(((base_repeat_revenue + lift_revenue_usd) * pointsBack) / 100);
  const redeemed_cost_usd = r2((points_liability_usd * redemption) / 100);
  const total_spend_usd = r2(redeemed_cost_usd + programCost);
  const net_usd = r2(lift_revenue_usd - total_spend_usd);
  const roi = total_spend_usd > 0 ? r2((net_usd / total_spend_usd) * 100) : 0;
  const verdict = loyaltyVerdict(net_usd, roi, total_spend_usd);

  const copy = {
    fund_loyalty: {
      money_note: "loyalty points fit: the repeat-purchase lift clears redeemed points plus platform cost with real margin - the program pays for itself, so fund it and treat the unredeemed liability as deferred upside, not profit",
      headline: `fund_loyalty: ${base_repeat_orders} repeat orders + ${lift_orders} lift orders (${lift}% lift) issue ${points_liability_usd.toFixed(2)} USD points liability, ${redeemed_cost_usd.toFixed(2)} USD redeemed after ${redemption}% redemption - lift revenue ${lift_revenue_usd.toFixed(2)} USD vs spend ${total_spend_usd.toFixed(2)} USD, net ${net_usd.toFixed(2)} USD (roi ${roi.toFixed(2)}%)`,
      action: "fund the program; re-quarterly, track real redemption against the assumption - if redemption climbs past plan, the liability line grows faster than the lift and the fit flips",
    },
    cashback_instead: {
      money_note: "loyalty points fit: the lift barely covers redeemed points plus platform cost - margin this thin does not justify a points liability on the balance sheet, so pay the same spend as flat cashback and keep the accounting simple",
      headline: `cashback_instead: ${base_repeat_orders} repeat orders + ${lift_orders} lift orders (${lift}% lift) issue ${points_liability_usd.toFixed(2)} USD points liability, ${redeemed_cost_usd.toFixed(2)} USD redeemed after ${redemption}% redemption - lift revenue ${lift_revenue_usd.toFixed(2)} USD vs spend ${total_spend_usd.toFixed(2)} USD, net ${net_usd.toFixed(2)} USD (roi ${roi.toFixed(2)}%, under 25%)`,
      action: "replace points with a flat cashback worth the same ${S} USD per period - same incentive, no liability accrual, no redemption-rate forecast risk",
    },
    skip_program: {
      money_note: net_usd === 0
        ? "loyalty points fit: lift revenue exactly equals redeemed points plus platform cost - the program buys zero incremental dollars, so there is nothing to fund"
        : "loyalty points fit: the repeat-purchase lift cannot cover redeemed points plus platform cost - every period the program runs it burns cash, so skip it and fix the repeat rate first",
      headline: `skip_program: ${base_repeat_orders} repeat orders + ${lift_orders} lift orders (${lift}% lift) issue ${points_liability_usd.toFixed(2)} USD points liability, ${redeemed_cost_usd.toFixed(2)} USD redeemed after ${redemption}% redemption - lift revenue ${lift_revenue_usd.toFixed(2)} USD vs spend ${total_spend_usd.toFixed(2)} USD, net ${net_usd.toFixed(2)} USD`,
      action: "skip the program; re-run only if the repeat rate, AOV, or achievable lift moves enough that lift revenue clears total spend with margin",
    },
  };

  const chosen = copy[verdict];
  const action = chosen.action.replace("${S}", total_spend_usd.toFixed(2));

  return {
    repeat_orders: base_repeat_orders,
    lift_orders,
    lift_revenue_usd,
    points_liability_usd,
    redeemed_cost_usd,
    program_cost_usd: r2(programCost),
    total_spend_usd,
    net_usd,
    roi,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action,
  };
}

// --- tool object ---

export const loyaltyPointsFitTool = {
  slug: "x402-loyalty-points-fit",
  path: "/api/x402/x402-loyalty-points-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Loyalty Points Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-loyalty-points-fit stress-tests a Smile.io/Yotpo-style loyalty program before the CFO signs: repeat orders, lift orders, points liability, redeemed cost, program cost vs lift revenue. Verdict fund_loyalty / cashback_instead / skip_program. Pure math, no network. $0.002 on Base. Params: customers= (required), repeat_rate_pct= (required), points_back_pct= (required), avg_order_value_usd= (required), redemption_rate_pct=, program_cost_usd=, lift_on_repeat_pct=.",
  params: {
    customers: { description: "active customers eligible for the program, required, integer >= 1" },
    repeat_rate_pct: { description: "share of customers placing a repeat order per period in %, required, 0 < x <= 100" },
    points_back_pct: { description: "points issued as % of order value in USD-equivalent, required, 0..100" },
    avg_order_value_usd: { description: "average repeat order value in USD, required, > 0" },
    redemption_rate_pct: { description: "share of issued points ever redeemed in %, default 60" },
    program_cost_usd: { description: "flat platform/subscription cost per period in USD, default 0" },
    lift_on_repeat_pct: { description: "claimed incremental repeat orders from the program in %, default 10" },
  },
  required: ["customers", "repeat_rate_pct", "points_back_pct", "avg_order_value_usd"],
  exampleQuery: {
    customers: "2000",
    repeat_rate_pct: "30",
    points_back_pct: "5",
    avg_order_value_usd: "60",
    redemption_rate_pct: "60",
    program_cost_usd: "150",
    lift_on_repeat_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      repeat_orders: { type: "number" },
      lift_orders: { type: "number" },
      lift_revenue_usd: { type: "number" },
      points_liability_usd: { type: "number" },
      redeemed_cost_usd: { type: "number" },
      program_cost_usd: { type: "number" },
      total_spend_usd: { type: "number" },
      net_usd: { type: "number" },
      roi: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["repeat_orders", "lift_orders", "lift_revenue_usd", "points_liability_usd", "redeemed_cost_usd", "program_cost_usd", "total_spend_usd", "net_usd", "roi", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "repeat_orders": 600,
      "lift_orders": 60,
      "lift_revenue_usd": 3600,
      "points_liability_usd": 1980,
      "redeemed_cost_usd": 1188,
      "program_cost_usd": 150,
      "total_spend_usd": 1338,
      "net_usd": 2262,
      "roi": 169.06,
      "verdict": "fund_loyalty",
      "money_note": "loyalty points fit: the repeat-purchase lift clears redeemed points plus platform cost with real margin - the program pays for itself, so fund it and treat the unredeemed liability as deferred upside, not profit",
      "headline": "fund_loyalty: 600 repeat orders + 60 lift orders (10% lift) issue 1980.00 USD points liability, 1188.00 USD redeemed after 60% redemption - lift revenue 3600.00 USD vs spend 1338.00 USD, net 2262.00 USD (roi 169.06%)",
      "action": "fund the program; re-quarterly, track real redemption against the assumption - if redemption climbs past plan, the liability line grows faster than the lift and the fit flips"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.repeat_rate_pct === undefined || String(q.repeat_rate_pct).trim() === "") return { ok: false, error: "REPEAT_RATE_PCT_REQUIRED" };
    const repeatRate = Number(q.repeat_rate_pct);
    if (!Number.isFinite(repeatRate) || repeatRate <= 0 || repeatRate > 100) return { ok: false, error: "REPEAT_RATE_PCT_INVALID (NUMBER 0 < x <= 100)" };
    if (q?.points_back_pct === undefined || String(q.points_back_pct).trim() === "") return { ok: false, error: "POINTS_BACK_PCT_REQUIRED" };
    const pointsBack = Number(q.points_back_pct);
    if (!Number.isFinite(pointsBack) || pointsBack < 0 || pointsBack > 100) return { ok: false, error: "POINTS_BACK_PCT_INVALID (NUMBER 0..100)" };
    if (q?.avg_order_value_usd === undefined || String(q.avg_order_value_usd).trim() === "") return { ok: false, error: "AVG_ORDER_VALUE_USD_REQUIRED" };
    const aov = Number(q.avg_order_value_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    const redemptionRaw = q.redemption_rate_pct;
    if (redemptionRaw !== undefined && String(redemptionRaw).trim() !== "") {
      const redemption = Number(redemptionRaw);
      if (!Number.isFinite(redemption) || redemption < 0 || redemption > 100) return { ok: false, error: "REDEMPTION_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const programRaw = q.program_cost_usd;
    if (programRaw !== undefined && String(programRaw).trim() !== "") {
      const programCost = Number(programRaw);
      if (!Number.isFinite(programCost) || programCost < 0) return { ok: false, error: "PROGRAM_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const liftRaw = q.lift_on_repeat_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0 || lift > 100) return { ok: false, error: "LIFT_ON_REPEAT_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      customers,
      repeat_rate_pct: repeatRate,
      points_back_pct: pointsBack,
      avg_order_value_usd: aov,
      redemption_rate_pct: redemptionRaw === undefined || String(redemptionRaw).trim() === "" ? 60 : Number(redemptionRaw),
      program_cost_usd: programRaw === undefined || String(programRaw).trim() === "" ? 0 : Number(programRaw),
      lift_on_repeat_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 10 : Number(liftRaw),
    } };
  },
  async run(v) {
    return loyaltyPointsFit(v);
  },
};

export default loyaltyPointsFitTool;
