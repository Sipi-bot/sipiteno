// x402-free-shipping-threshold-fit: before an agent advising a store owner
// flips on "free shipping over $X", run the CFO math - which orders clear the
// threshold, what the shipping subsidy costs on those orders, how much extra
// basket (AOV lift) they bring, and whether the margin on that lift covers the
// subsidy. One call answers "should this store set a threshold, test one, or
// keep flat shipping": set_threshold / free_shipping_over_x_test /
// keep_flat_ship. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function thresholdVerdict(net, subsidy_cost) {
  if (net >= r2(subsidy_cost * 0.05)) return "set_threshold";
  if (net >= -r2(subsidy_cost * 0.10)) return "free_shipping_over_x_test";
  return "keep_flat_ship";
}

export function freeShippingThresholdFit({ orders_monthly, aov_usd, current_ship_cost_usd, threshold_usd, aov_lift_pct, take_rate_pct, margin_pct } = {}) {
  const orders = Number(orders_monthly);
  const aov = Number(aov_usd);
  const ship = Number(current_ship_cost_usd);
  const threshold = Number(threshold_usd) || 75;
  const lift = Number(aov_lift_pct);
  const liftPct = Number.isFinite(lift) ? lift : 15;
  const take = Number(take_rate_pct);
  const takePct = Number.isFinite(take) ? take : 30;
  const margin = Number(margin_pct);
  const marginPct = Number.isFinite(margin) ? margin : 40;

  const orders_hitting = Math.round(orders * (takePct / 100));
  const subsidy_cost = r2(orders_hitting * ship);
  const lift_revenue = r2(orders_hitting * aov * (liftPct / 100));
  const lift_margin = r2(lift_revenue * (marginPct / 100));
  const net = r2(lift_margin - subsidy_cost);
  const verdict = thresholdVerdict(net, subsidy_cost);

  const copy = {
    set_threshold: {
      money_note: "free shipping threshold: the incremental margin on lifted baskets clears the shipping subsidy with room to spare - the threshold pays for itself, so ship it",
      headline: `set_threshold: ${orders_hitting.toLocaleString("en-US")} of ${orders.toLocaleString("en-US")} monthly orders clear the ${threshold.toFixed(2)} USD threshold - subsidy ${subsidy_cost.toFixed(2)} USD/month vs ${lift_margin.toFixed(2)} USD incremental margin at ${marginPct}% = net ${net.toFixed(2)} USD/month`,
      action: "set the free-shipping threshold and re-run after 30 days with observed take rate and AOV lift; if real numbers beat the model, consider raising the threshold another step",
    },
    free_shipping_over_x_test: {
      money_note: "free shipping threshold: the subsidy and the incremental margin land within a rounding error of each other - this is breakeven, so run it as a time-boxed A/B before committing margin",
      headline: `free_shipping_over_x_test: ${orders_hitting.toLocaleString("en-US")} of ${orders.toLocaleString("en-US")} monthly orders clear the ${threshold.toFixed(2)} USD threshold - subsidy ${subsidy_cost.toFixed(2)} USD/month vs ${lift_margin.toFixed(2)} USD incremental margin at ${marginPct}% = net ${net.toFixed(2)} USD/month (breakeven band)`,
      action: "A/B the threshold against flat shipping for one order cycle with a clean control group; kill it if net stays at or under zero on observed data",
    },
    keep_flat_ship: {
      money_note: "free shipping threshold: the subsidy buys more shipping than the lifted baskets return in margin - it is a pure margin donation, so keep charging flat shipping",
      headline: `keep_flat_ship: ${orders_hitting.toLocaleString("en-US")} of ${orders.toLocaleString("en-US")} monthly orders clear the ${threshold.toFixed(2)} USD threshold - subsidy ${subsidy_cost.toFixed(2)} USD/month vs only ${lift_margin.toFixed(2)} USD incremental margin at ${marginPct}% = net ${net.toFixed(2)} USD/month`,
      action: "keep flat shipping; revisit only if product margin, ship cost per order, or the take rate materially changes - re-run with those new numbers first",
    },
  };

  const chosen = copy[verdict];

  return {
    orders_hitting,
    subsidy_cost,
    lift_revenue,
    lift_margin,
    net,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const freeShippingThresholdFitTool = {
  slug: "x402-free-shipping-threshold-fit",
  path: "/api/x402/x402-free-shipping-threshold-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Free Shipping Threshold Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-free-shipping-threshold-fit prices a free-shipping threshold before a store turns it on: orders clearing the threshold, shipping subsidy cost, AOV lift revenue, incremental margin, net. Verdict set_threshold / free_shipping_over_x_test / keep_flat_ship. Pure math, no network. $0.002 on Base. Params: orders_monthly= (required), aov_usd= (required), current_ship_cost_usd= (required), threshold_usd=, aov_lift_pct=, take_rate_pct=, margin_pct=.",
  params: {
    orders_monthly: { description: "orders per month, required, integer >= 1" },
    aov_usd: { description: "current average order value in USD, required, > 0" },
    current_ship_cost_usd: { description: "shipping cost per order the store would subsidize in USD, required, > 0" },
    threshold_usd: { description: "free-shipping threshold in USD, default 75" },
    aov_lift_pct: { description: "AOV lift on orders that clear the threshold in %, default 15" },
    take_rate_pct: { description: "share of orders that clear the threshold in %, default 30" },
    margin_pct: { description: "gross product margin in %, default 40" },
  },
  required: ["orders_monthly", "aov_usd", "current_ship_cost_usd"],
  exampleQuery: {
    orders_monthly: "4000",
    aov_usd: "60",
    current_ship_cost_usd: "2.5",
    threshold_usd: "75",
    aov_lift_pct: "15",
    take_rate_pct: "30",
    margin_pct: "60",
  },
  outputSchema: {
    type: "object",
    properties: {
      orders_hitting: { type: "number" },
      subsidy_cost: { type: "number" },
      lift_revenue: { type: "number" },
      lift_margin: { type: "number" },
      net: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["orders_hitting", "subsidy_cost", "lift_revenue", "lift_margin", "net", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "orders_hitting": 1200,
      "subsidy_cost": 3000,
      "lift_revenue": 10800,
      "lift_margin": 6480,
      "net": 3480,
      "verdict": "set_threshold",
      "money_note": "free shipping threshold: the incremental margin on lifted baskets clears the shipping subsidy with room to spare - the threshold pays for itself, so ship it",
      "headline": "set_threshold: 1,200 of 4,000 monthly orders clear the 75.00 USD threshold - subsidy 3000.00 USD/month vs 6480.00 USD incremental margin at 60% = net 3480.00 USD/month",
      "action": "set the free-shipping threshold and re-run after 30 days with observed take rate and AOV lift; if real numbers beat the model, consider raising the threshold another step"
    },
  validate(q) {
    if (q?.orders_monthly === undefined || String(q.orders_monthly).trim() === "") return { ok: false, error: "ORDERS_MONTHLY_REQUIRED" };
    const orders = Number(q.orders_monthly);
    if (!Number.isInteger(orders) || orders < 1) return { ok: false, error: "ORDERS_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.aov_usd === undefined || String(q.aov_usd).trim() === "") return { ok: false, error: "AOV_USD_REQUIRED" };
    const aov = Number(q.aov_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AOV_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.current_ship_cost_usd === undefined || String(q.current_ship_cost_usd).trim() === "") return { ok: false, error: "CURRENT_SHIP_COST_USD_REQUIRED" };
    const ship = Number(q.current_ship_cost_usd);
    if (!Number.isFinite(ship) || ship <= 0) return { ok: false, error: "CURRENT_SHIP_COST_USD_INVALID (POSITIVE NUMBER)" };
    const thresholdRaw = q.threshold_usd;
    if (thresholdRaw !== undefined && String(thresholdRaw).trim() !== "") {
      const threshold = Number(thresholdRaw);
      if (!Number.isFinite(threshold) || threshold <= 0) return { ok: false, error: "THRESHOLD_USD_INVALID (POSITIVE NUMBER)" };
    }
    const liftRaw = q.aov_lift_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0) return { ok: false, error: "AOV_LIFT_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const takeRaw = q.take_rate_pct;
    if (takeRaw !== undefined && String(takeRaw).trim() !== "") {
      const take = Number(takeRaw);
      if (!Number.isFinite(take) || take < 0 || take > 100) return { ok: false, error: "TAKE_RATE_PCT_INVALID (NUMBER 0..100)" };
    }
    const marginRaw = q.margin_pct;
    if (marginRaw !== undefined && String(marginRaw).trim() !== "") {
      const margin = Number(marginRaw);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) return { ok: false, error: "MARGIN_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      orders_monthly: orders,
      aov_usd: aov,
      current_ship_cost_usd: ship,
      threshold_usd: thresholdRaw === undefined || String(thresholdRaw).trim() === "" ? 75 : Number(thresholdRaw),
      aov_lift_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 15 : Number(liftRaw),
      take_rate_pct: takeRaw === undefined || String(takeRaw).trim() === "" ? 30 : Number(takeRaw),
      margin_pct: marginRaw === undefined || String(marginRaw).trim() === "" ? 40 : Number(marginRaw),
    } };
  },
  async run(v) {
    return freeShippingThresholdFit(v);
  },
};

export default freeShippingThresholdFitTool;
