// x402-price-elasticity: what happens to revenue when you change your price.
// It compares two price points you already ran: how much demand moved when
// price moved. Demand that barely moves when price rises (inelastic) is the
// Hormozi green light to raise prices more; demand that collapses (elastic)
// means a raise will cost you money. Uses the arc (midpoint) elasticity
// formula so it works for any direction of change. Offline arithmetic.
// Send baseline_price_usd=, baseline_units_sold=, new_price_usd=,
// new_units_sold=. $0.002 USDC on Base. Preview at
// /api/x402/x402-price-elasticity-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

export const priceElasticityTool = {
  slug: "x402-price-elasticity",
  path: "/api/x402/x402-price-elasticity",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Elasticity",
  tags: ["saas", "pricing", "unit-economics"],
  description: "Price elasticity of demand from a real A/B or price change: arc elasticity = units change pct over price change pct, verdict elastic, inelastic, or unit elastic, revenue delta between the two price points, and the action: inelastic plus a raise so keep raising, inelastic plus a cut so raise back, elastic plus a cut worked, elastic plus a raise so roll back. Also the unit count at the new price to match old revenue. $0.002 USDC on Base. Preview at /api/x402/x402-price-elasticity-preview.",
  params: {
    baseline_price_usd: { description: "the price you charged before, USD, positive number" },
    baseline_units_sold: { description: "units sold at the old price in the period, positive number" },
    new_price_usd: { description: "the price you charged after the change, USD, positive number" },
    new_units_sold: { description: "units sold at the new price over the same-length period, positive number" },
  },
  required: ["baseline_price_usd", "baseline_units_sold", "new_price_usd", "new_units_sold"],
  exampleQuery: { baseline_price_usd: "19", baseline_units_sold: "1000", new_price_usd: "24", new_units_sold: "880" },
  outputSchema: { type: "object", properties: { elasticity: { type: "number" }, "band": { "type": "string" }, "revenue_change": { "type": "object" }, "units_needed_at_new_price_for_same_revenue": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "elasticity": -0.549,
      "band": "inelastic",
      "revenue_change": {
        "baseline": 19000,
        "new": 21120,
        "delta_usd": 2120,
        "delta_pct": 11.16
      },
      "units_needed_at_new_price_for_same_revenue": 792,
      "money_note": "elasticity -0.549: price moved 23.26%, demand moved -12.77%, revenue $19000 to $21120 (11.16%)",
      "action": "raise more: demand dropped only 12.77% while price rose 23.26%, so buyers barely flinch and revenue is up $2120 (11.16%); this is the strongest pricing signal there is, so step the price up again (10 to 20% each step) until elasticity starts moving above 1, and reinvest the margin into the product so the price feels deserved"
    },
  validate(q) {
    for (const k of ["baseline_price_usd", "baseline_units_sold", "new_price_usd", "new_units_sold"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const p1 = Number(q.baseline_price_usd);
    const q1 = Number(q.baseline_units_sold);
    const p2 = Number(q.new_price_usd);
    const q2 = Number(q.new_units_sold);
    for (const [name, v] of [["baseline_price_usd", p1], ["new_price_usd", p2]]) {
      if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${name}_invalid` };
    }
    for (const [name, v] of [["baseline_units_sold", q1], ["new_units_sold", q2]]) {
      if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${name}_invalid` };
    }
    return { ok: true, value: { p1, q1, p2, q2 } };
  },
  async run(v) {
    const pctQ = (v.q2 - v.q1) / ((v.q1 + v.q2) / 2);
    const pctP = (v.p2 - v.p1) / ((v.p1 + v.p2) / 2);
    const elasticity = r3(pctQ / pctP);
    const abs = Math.abs(elasticity);
    const rev1 = r2(v.p1 * v.q1);
    const rev2 = r2(v.p2 * v.q2);
    const revDelta = r2(rev2 - rev1);
    const revPct = r2(((rev2 / rev1) - 1) * 100);
    const band = abs < 1 ? "inelastic" : Math.abs(abs - 1) < 0.05 ? "unit elastic" : "elastic";
    const unitsForSameRev = Math.ceil(rev1 / v.p2);
    const raised = v.p2 > v.p1;
    let action;
    if (band === "inelastic" && raised) {
      action = `raise more: demand dropped only ${Math.abs(r2(pctQ * 100))}% while price rose ${r2(pctP * 100)}%, so buyers barely flinch and revenue is up $${revDelta} (${revPct}%); this is the strongest pricing signal there is, so step the price up again (10 to 20% each step) until elasticity starts moving above 1, and reinvest the margin into the product so the price feels deserved`;
    } else if (band === "inelastic" && !raised) {
      action = `raise prices back: you cut price ${Math.abs(r2(pctP * 100))}% and demand grew only ${r2(pctQ * 100)}%, so the discount bought almost nothing and revenue fell $${Math.abs(revDelta)}; your offer is not price-sensitive, put the price back to $${v.p1} or higher and win buyers with value instead of discounts`;
    } else if (band === "unit elastic") {
      action = `price is neutral: demand moved almost exactly with price (${elasticity}), so revenue stayed near flat ($${revDelta}); stop price experiments at this point and grow by differentiating instead: better offer, bundles, or a premium tier, because percent-for-percent price moves just churn the same revenue`;
    } else if (band === "elastic" && raised) {
      action = `roll back: demand fell ${Math.abs(r2(pctQ * 100))}% against a ${r2(pctP * 100)}% raise and revenue is down $${Math.abs(revDelta)} (${revPct}%); buyers are price-sensitive at this level, so return to $${v.p1}, then try raising only the premium tier or adding value before raising the core price again`;
    } else {
      action = `cut worked: demand jumped ${r2(pctQ * 100)}% against a ${Math.abs(r2(pctP * 100))}% cut, revenue up $${revDelta} (${revPct}%), and each future buyer costs less to win; but do not keep cutting forever, capture the volume with a light price floor (test small raises above the new price) and move buyers toward annual plans so the volume sticks`;
    }
    return { ok: true, result: {
      elasticity,
      band,
      revenue_change: { baseline: rev1, new: rev2, delta_usd: revDelta, delta_pct: revPct },
      units_needed_at_new_price_for_same_revenue: unitsForSameRev,
      money_note: `elasticity ${elasticity}: price moved ${r2(pctP * 100)}%, demand moved ${r2(pctQ * 100)}%, revenue $${rev1} to $${rev2} (${revPct}%)`,
      action,
    } };
  },
};
