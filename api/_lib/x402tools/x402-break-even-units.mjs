// x402-break-even-units: how many sales you must make just to keep
// the lights on. Every product has a contribution margin: price minus
// what the unit itself costs. From monthly fixed costs, price, unit
// cost and a profit target it returns the margin per unit, units to
// break even, units to hit the target profit, and a verdict. Offline
// arithmetic. Send fixed_costs_usd_monthly=, price_per_unit=,
// variable_cost_per_unit=, target_profit_usd_monthly=. $0.002 USDC
// on Base. Preview at /api/x402/x402-break-even-units-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const breakEvenUnitsTool = {
  slug: "x402-break-even-units",
  path: "/api/x402/x402-break-even-units",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Break-Even Units",
  tags: ["business", "pricing", "unit-economics"],
  description:
    "x402 break even units calculator: How many sales you must make just to keep the lights on: contribution margin per unit (price minus unit cost), break-even units and revenue per month, units for a target profit, margin share of price, and a verdict including a warning when every sale loses money. Offline arithmetic. Send fixed_costs_usd_monthly=, price_per_unit=, variable_cost_per_unit=, target_profit_usd_monthly=. $0.002 USDC on Base. Preview at /api/x402/x402-break-even-units-preview.",
  params: {
    fixed_costs_usd_monthly: { description: "rent, salaries, software: costs that exist even at zero sales, USD/month" },
    price_per_unit: { description: "selling price of one unit, USD" },
    variable_cost_per_unit: { description: "cost of goods + fees per unit, USD" },
    target_profit_usd_monthly: { description: "profit you want per month, USD" },
  },
  required: ["fixed_costs_usd_monthly", "price_per_unit", "variable_cost_per_unit", "target_profit_usd_monthly"],
  exampleQuery: { fixed_costs_usd_monthly: "4000", price_per_unit: "49", variable_cost_per_unit: "11", target_profit_usd_monthly: "3000" },
  outputSchema: { type: "object", properties: { break_even_units: { type: "integer" }, "contribution_margin_usd": { "type": "number" }, "break_even_revenue_usd": { "type": "number" }, "target_profit_units": { "type": "number" }, "margin_pct_of_price": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "contribution_margin_usd": 38,
      "break_even_units": 106,
      "break_even_revenue_usd": 5194,
      "target_profit_units": 185,
      "margin_pct_of_price": 77.55,
      "money_note": "margin $38/unit (77.55% of $49): 106 units ($5194/mo) to break even, 185 for the $3000 profit target",
      "action": "strong margin: each unit keeps $38 of the $49 price (77.55%); 106 units ($5194/mo) just cover $4000 of fixed costs, and unit 4029 onward is nearly pure profit; your $3000 profit goal takes 185 units, so every sale above that is yours"
    },
  validate(q) {
    for (const k of ["fixed_costs_usd_monthly", "price_per_unit", "variable_cost_per_unit", "target_profit_usd_monthly"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const fixed = Number(q.fixed_costs_usd_monthly);
    const price = Number(q.price_per_unit);
    const varCost = Number(q.variable_cost_per_unit);
    const target = Number(q.target_profit_usd_monthly);
    if (!Number.isFinite(fixed) || fixed < 0) return { ok: false, error: "fixed_costs_usd_monthly_invalid" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_per_unit_invalid" };
    if (!Number.isFinite(varCost) || varCost < 0) return { ok: false, error: "variable_cost_per_unit_invalid" };
    if (!Number.isFinite(target) || target < 0) return { ok: false, error: "target_profit_usd_monthly_invalid" };
    return { ok: true, value: { fixed, price, varCost, target } };
  },
  async run(v) {
    const margin = r2(v.price - v.varCost);
    if (margin <= 0) {
      return { ok: true, result: {
        contribution_margin_usd: margin,
        break_even_units: null,
        break_even_revenue_usd: null,
        target_profit_units: null,
        margin_pct_of_price: 0,
        money_note: `every sale loses $${r2(Math.abs(margin))}: price $${v.price} vs unit cost $${v.varCost}`,
        action: `impossible until the unit economics change: each sale loses $${r2(Math.abs(margin))} because the unit costs $${v.varCost} against a $${v.price} price, so selling more only speeds up the loss; raise the price past $${r2(v.varCost)}, cut the unit cost, or stop selling this product, and only then does a break-even number exist`,
      } };
    }
    const breakEven = Math.ceil(v.fixed / margin);
    const breakEvenRevenue = r2(breakEven * v.price);
    const targetUnits = Math.ceil((v.fixed + v.target) / margin);
    const marginPct = r2(margin * 100 / v.price);
    let action;
    if (marginPct >= 60) {
      action = `strong margin: each unit keeps $${margin} of the $${v.price} price (${marginPct}%); ${breakEven} units ($${breakEvenRevenue}/mo) just cover $${v.fixed} of fixed costs, and unit ${Math.ceil((breakEven * margin + 1) / 1)} onward is nearly pure profit; your ${v.target === 0 ? "profit goal" : `$${v.target} profit goal`} takes ${targetUnits} units, so every sale above that is yours`;
    } else if (marginPct >= 30) {
      action = `workable margin: $${margin} per unit on a $${v.price} price (${marginPct}%); ${breakEven} units ($${breakEvenRevenue}/mo) pay the $${v.fixed} fixed costs and ${targetUnits} units hit the $${v.target} profit target; the fastest lever is price: +$${r2(v.price * 0.1)} on the price removes roughly ${Math.max(1, Math.round(breakEven * (1 - v.price / (v.price + v.price * 0.1))))} units from the break-even count`;
    } else {
      action = `thin margin, treadmill risk: only $${margin} of every $${v.price} sale stays (${marginPct}%); you need ${breakEven} units ($${breakEvenRevenue}/mo) before a single dollar is profit and ${targetUnits} for the $${v.target} target; thin margins die on one refund wave or price war, so raise price, cut unit cost from $${v.varCost}, or add a higher-margin offer before pushing volume`;
    }
    return { ok: true, result: {
      contribution_margin_usd: margin,
      break_even_units: breakEven,
      break_even_revenue_usd: breakEvenRevenue,
      target_profit_units: targetUnits,
      margin_pct_of_price: marginPct,
      money_note: `margin $${margin}/unit (${marginPct}% of $${v.price}): ${breakEven} units ($${breakEvenRevenue}/mo) to break even, ${targetUnits} for the $${v.target} profit target`,
      action,
    } };
  },
};
