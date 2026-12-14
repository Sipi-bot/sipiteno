// x402-usage-based-pricing-fit: before a SaaS or API owner copies the
// Snowflake/Twilio usage-based pricing playbook, price the switch like a CFO -
// flat margin vs usage margin when the heavy tail (top % of customers at Nx
// average usage) quietly eats the flat price, usage parity pricing captures
// the tail, but metering costs money every month and 10% of light users churn
// on bill-shock once their bill stops being predictable. One call answers
// "should we switch, go hybrid tiers, or stay flat":
// go_usage_based / hybrid_tiers / stay_flat. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

// Fixed model constant: under pure usage pricing the average light user's bill
// shrinks but becomes unpredictable, and a fixed 10% of light users churn on
// bill-shock (they will not trade a predictable invoice for a variable one).
const LIGHT_USER_CHURN_PCT = 10;

export function usagePricingVerdict(usage_margin_usd, flat_margin_usd, heavy_users_loss_usd) {
  if (usage_margin_usd > flat_margin_usd) return "go_usage_based";
  if (flat_margin_usd > 0 && heavy_users_loss_usd < 0) return "hybrid_tiers";
  return "stay_flat";
}

export function usageBasedPricingFit({ customers, flat_price_usd, avg_usage_units, usage_cost_per_unit_usd, heavy_tail_pct, heavy_tail_usage_multiple, metering_cost_usd_monthly } = {}) {
  const cust = Number(customers);
  const flat = Number(flat_price_usd);
  const avg = Number(avg_usage_units);
  const unitCost = Number(usage_cost_per_unit_usd);
  const tailPct = heavy_tail_pct === undefined || String(heavy_tail_pct).trim() === "" || !Number.isFinite(Number(heavy_tail_pct)) ? 5 : Number(heavy_tail_pct);
  const multiple = Number(heavy_tail_usage_multiple) || 10;
  const metering = metering_cost_usd_monthly === undefined || String(metering_cost_usd_monthly).trim() === "" || !Number.isFinite(Number(metering_cost_usd_monthly)) ? 0 : Number(metering_cost_usd_monthly);

  const heavyCustomers = r2((cust * tailPct) / 100);
  const lightCustomers = cust - heavyCustomers;
  const lightUnits = lightCustomers * avg;
  const heavyUnits = heavyCustomers * avg * multiple;
  const totalUnits = lightUnits + heavyUnits;

  // flat pricing world: one price, tail eats margin, no metering cost
  const servingCost = r2(totalUnits * unitCost);
  const flatRevenue = r2(cust * flat);
  const flatMargin = r2(flatRevenue - servingCost);
  const flatMarginPct = flatRevenue > 0 ? r2((flatMargin / flatRevenue) * 100) : 0;
  const heavyFlatRevenue = r2(heavyCustomers * flat);
  const heavyServingCost = r2(heavyUnits * unitCost);
  const heavyUsersLoss = r2(heavyFlatRevenue - heavyServingCost); // negative = tail eats margin

  // usage pricing world: parity rates (average user's bill equals the flat
  // price), tail pays multiples, minus metering cost and light-user churn
  const usagePrice = r2(flat / avg);
  const churnedLightUsers = r2((lightCustomers * LIGHT_USER_CHURN_PCT) / 100);
  const retainedUnits = totalUnits - churnedLightUsers * avg;
  const usageRevenue = r2(retainedUnits * usagePrice);
  const retainedServingCost = r2(retainedUnits * unitCost);
  const usageMargin = r2(usageRevenue - retainedServingCost - metering);
  const usageMarginPct = usageRevenue > 0 ? r2((usageMargin / usageRevenue) * 100) : 0;
  const marginUplift = r2(usageMargin - flatMargin);

  const verdict = usagePricingVerdict(usageMargin, flatMargin, heavyUsersLoss);

  const marginLine = `${totalUnits} units/month - flat margin ${flatMargin.toFixed(2)} USD (${flatMarginPct.toFixed(2)}%) vs usage margin ${usageMargin.toFixed(2)} USD (${usageMarginPct.toFixed(2)}%) after ${metering.toFixed(2)} USD metering and ${churnedLightUsers} churned light users - uplift ${marginUplift.toFixed(2)} USD/month`;

  const copy = {
    go_usage_based: {
      money_note: flatMargin > 0
        ? "usage pricing fit: metering cost and the 10% light-user churn bill are cheaper than what the heavy tail drains from flat pricing - under usage rates the top users finally pay for what they consume, so margin expands and the switch clears the bar"
        : "usage pricing fit: flat pricing is underwater at current unit costs and parity usage pricing at least turns the heavy tail into paying volume - fix serving cost next, a pricing model cannot rescue a negative gross margin alone",
      headline: `go_usage_based: ${marginLine}`,
      action: "migrate to usage-based pricing at average-user parity, grandfather annual flat contracts, and re-run once real metering quotes land - the uplift shown is the ceiling, metering vendors always quote higher",
    },
    hybrid_tiers: {
      money_note: "usage pricing fit: pure metering gives back less than it captures once metering cost and churned light users are priced, but the heavy tail is still unprofitable under flat - tiered caps (price bands with overage) charge the tail without a full metering rollout or bill anxiety for light users",
      headline: `hybrid_tiers: ${marginLine}`,
      action: "keep flat as the base tier and add usage tiers or overage caps above the heavy-user threshold - you cap the tail loss without metering every light user, then re-run with tier prices instead of parity rates",
    },
    stay_flat: {
      money_note: flatMargin > 0
        ? "usage pricing fit: the heavy tail is profitable enough under flat pricing that metering cost and light-user churn would destroy more margin than the tail drains - keep flat pricing and spend the metering budget on acquisition"
        : "usage pricing fit: neither model clears the serving cost at current prices - unit cost is the problem, not the pricing model; cut serving cost per unit or raise both prices before touching metering",
      headline: `stay_flat: ${marginLine}`,
      action: "stay flat; revisit when heavy_tail_usage_multiple, the tail share, or unit costs move - a 2x shift in any of them flips this verdict",
    },
  };
  const chosen = copy[verdict];

  return {
    total_units: r2(totalUnits),
    usage_price_per_unit_usd: usagePrice,
    serving_cost_usd: servingCost,
    flat_revenue_usd: flatRevenue,
    flat_margin_usd: flatMargin,
    flat_margin_pct: flatMarginPct,
    heavy_users_loss_usd: heavyUsersLoss,
    churned_light_users: churnedLightUsers,
    usage_revenue_usd: usageRevenue,
    usage_margin_usd: usageMargin,
    usage_margin_pct: usageMarginPct,
    margin_uplift_usd: marginUplift,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const usageBasedPricingFitTool = {
  slug: "x402-usage-based-pricing-fit",
  path: "/api/x402/x402-usage-based-pricing-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Usage-Based Pricing Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-usage-based-pricing-fit prices the flat-to-usage switch like a CFO: flat margin vs usage margin when the heavy tail (top % of users at Nx usage) eats flat pricing, parity usage rates capture the tail, minus metering cost and 10% bill-shock churn of light users. Verdict go_usage_based / hybrid_tiers / stay_flat. $0.002 on Base. Params: customers=, flat_price_usd=, avg_usage_units=, usage_cost_per_unit_usd= required; heavy_tail_pct=, heavy_tail_usage_multiple=, metering_cost_usd_monthly=.",
  params: {
    customers: { description: "paying customers on the current flat plan, required, integer >= 1" },
    flat_price_usd: { description: "current flat monthly price per customer in USD, required, > 0" },
    avg_usage_units: { description: "average monthly usage units per customer (API calls, GB, compute minutes), required, > 0" },
    usage_cost_per_unit_usd: { description: "your serving cost per usage unit in USD, required, > 0" },
    heavy_tail_pct: { description: "share of customers in the heavy tail (top users) in %, default 5" },
    heavy_tail_usage_multiple: { description: "heavy-tail users' usage as a multiple of average usage, default 10" },
    metering_cost_usd_monthly: { description: "total monthly metering/billing infrastructure cost in USD under usage pricing, default 0" },
  },
  required: ["customers", "flat_price_usd", "avg_usage_units", "usage_cost_per_unit_usd"],
  exampleQuery: {
    customers: "500",
    flat_price_usd: "100",
    avg_usage_units: "1000",
    usage_cost_per_unit_usd: "0.03",
    heavy_tail_pct: "5",
    heavy_tail_usage_multiple: "10",
    metering_cost_usd_monthly: "400",
  },
  outputSchema: {
    type: "object",
    properties: {
      total_units: { type: "number" },
      usage_price_per_unit_usd: { type: "number" },
      serving_cost_usd: { type: "number" },
      flat_revenue_usd: { type: "number" },
      flat_margin_usd: { type: "number" },
      flat_margin_pct: { type: "number" },
      heavy_users_loss_usd: { type: "number" },
      churned_light_users: { type: "number" },
      usage_revenue_usd: { type: "number" },
      usage_margin_usd: { type: "number" },
      usage_margin_pct: { type: "number" },
      margin_uplift_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["total_units", "usage_price_per_unit_usd", "serving_cost_usd", "flat_revenue_usd", "flat_margin_usd", "flat_margin_pct", "heavy_users_loss_usd", "churned_light_users", "usage_revenue_usd", "usage_margin_usd", "usage_margin_pct", "margin_uplift_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "total_units": 725000,
      "usage_price_per_unit_usd": 0.1,
      "serving_cost_usd": 21750,
      "flat_revenue_usd": 50000,
      "flat_margin_usd": 28250,
      "flat_margin_pct": 56.5,
      "heavy_users_loss_usd": -5000,
      "churned_light_users": 47.5,
      "usage_revenue_usd": 67750,
      "usage_margin_usd": 47025,
      "usage_margin_pct": 69.41,
      "margin_uplift_usd": 18775,
      "verdict": "go_usage_based",
      "money_note": "usage pricing fit: metering cost and the 10% light-user churn bill are cheaper than what the heavy tail drains from flat pricing - under usage rates the top users finally pay for what they consume, so margin expands and the switch clears the bar",
      "headline": "go_usage_based: 725000 units/month - flat margin 28250.00 USD (56.50%) vs usage margin 47025.00 USD (69.41%) after 400.00 USD metering and 47.5 churned light users - uplift 18775.00 USD/month",
      "action": "migrate to usage-based pricing at average-user parity, grandfather annual flat contracts, and re-run once real metering quotes land - the uplift shown is the ceiling, metering vendors always quote higher"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.flat_price_usd === undefined || String(q.flat_price_usd).trim() === "") return { ok: false, error: "FLAT_PRICE_USD_REQUIRED" };
    const flat = Number(q.flat_price_usd);
    if (!Number.isFinite(flat) || flat <= 0) return { ok: false, error: "FLAT_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.avg_usage_units === undefined || String(q.avg_usage_units).trim() === "") return { ok: false, error: "AVG_USAGE_UNITS_REQUIRED" };
    const avg = Number(q.avg_usage_units);
    if (!Number.isFinite(avg) || avg <= 0) return { ok: false, error: "AVG_USAGE_UNITS_INVALID (POSITIVE NUMBER)" };
    if (q?.usage_cost_per_unit_usd === undefined || String(q.usage_cost_per_unit_usd).trim() === "") return { ok: false, error: "USAGE_COST_PER_UNIT_USD_REQUIRED" };
    const unitCost = Number(q.usage_cost_per_unit_usd);
    if (!Number.isFinite(unitCost) || unitCost <= 0) return { ok: false, error: "USAGE_COST_PER_UNIT_USD_INVALID (POSITIVE NUMBER)" };
    const tailRaw = q.heavy_tail_pct;
    if (tailRaw !== undefined && String(tailRaw).trim() !== "") {
      const tail = Number(tailRaw);
      if (!Number.isFinite(tail) || tail < 0 || tail > 100) return { ok: false, error: "HEAVY_TAIL_PCT_INVALID (NUMBER 0..100)" };
    }
    const multRaw = q.heavy_tail_usage_multiple;
    if (multRaw !== undefined && String(multRaw).trim() !== "") {
      const mult = Number(multRaw);
      if (!Number.isFinite(mult) || mult < 1) return { ok: false, error: "HEAVY_TAIL_USAGE_MULTIPLE_INVALID (NUMBER >= 1)" };
    }
    const meterRaw = q.metering_cost_usd_monthly;
    if (meterRaw !== undefined && String(meterRaw).trim() !== "") {
      const meter = Number(meterRaw);
      if (!Number.isFinite(meter) || meter < 0) return { ok: false, error: "METERING_COST_USD_MONTHLY_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      customers,
      flat_price_usd: flat,
      avg_usage_units: avg,
      usage_cost_per_unit_usd: unitCost,
      heavy_tail_pct: tailRaw === undefined || String(tailRaw).trim() === "" ? 5 : Number(tailRaw),
      heavy_tail_usage_multiple: multRaw === undefined || String(multRaw).trim() === "" ? 10 : Number(multRaw),
      metering_cost_usd_monthly: meterRaw === undefined || String(meterRaw).trim() === "" ? 0 : Number(meterRaw),
    } };
  },
  async run(v) {
    return usageBasedPricingFit(v);
  },
};

export default usageBasedPricingFitTool;
