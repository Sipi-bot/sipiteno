// x402-exit-valuation: what your MRR business is actually worth to
// a buyer. Buyers pay a multiple of monthly profit, and the multiple
// depends on how well the base holds: churn decides whether they pay
// 1x or 4x. From MRR and profit margin it returns monthly profit, the
// multiple your churn earns, the asking price range, and what to fix
// before selling. Offline arithmetic. Send mrr_usd=,
// profit_margin_pct=, monthly_churn_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-exit-valuation-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const exitValuationTool = {
  slug: "x402-exit-valuation",
  path: "/api/x402/x402-exit-valuation",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Exit Valuation",
  tags: ["saas", "exit", "valuation"],
  description:
    "x402 exit valuation calculator: What your MRR business is actually worth to a buyer: monthly profit, the multiple your churn earns (low churn pays 4x, high churn barely 1x), the asking price range, and what to fix before selling. Offline arithmetic. Send mrr_usd=, profit_margin_pct=, monthly_churn_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-exit-valuation-preview.",
  params: {
    mrr_usd: { description: "monthly recurring revenue now, USD" },
    profit_margin_pct: { description: "profit margin of the business, percent" },
    monthly_churn_pct: { description: "customers lost per month, percent" },
  },
  required: ["mrr_usd", "profit_margin_pct", "monthly_churn_pct"],
  exampleQuery: { mrr_usd: "8000", profit_margin_pct: "50", monthly_churn_pct: "2" },
  outputSchema: { type: "object", properties: { multiple_x: { type: "number" }, "monthly_profit_usd": { "type": "number" }, "churn_band": { "type": "string" }, "fair_ask_usd": { "type": "number" }, "ask_range_low_usd": { "type": "number" }, "ask_range_high_usd": { "type": "number" }, "next_band_churn_threshold_pct": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "monthly_profit_usd": 4000,
      "churn_band": "strong",
      "multiple_x": 3,
      "fair_ask_usd": 12000,
      "ask_range_low_usd": 9600,
      "ask_range_high_usd": 14400,
      "next_band_churn_threshold_pct": 3,
      "money_note": "$4000/mo profit at 3x (churn 2%, strong) = fair ask $12000, range $9600-14400",
      "action": "strong base: 2% churn earns 3x, a fair ask is $12000 (range $9600 to $14400); cutting churn under 1% moves you to the 4x band and adds $4000 to the price without another customer"
    },
  validate(q) {
    for (const k of ["mrr_usd", "profit_margin_pct", "monthly_churn_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const mrr = Number(q.mrr_usd);
    const margin = Number(q.profit_margin_pct);
    const churn = Number(q.monthly_churn_pct);
    if (!Number.isFinite(mrr) || mrr <= 0) return { ok: false, error: "mrr_usd_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "profit_margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(churn) || churn < 0 || churn >= 100) return { ok: false, error: "monthly_churn_pct_must_be_0_to_99" };
    return { ok: true, value: { mrr, margin, churn } };
  },
  async run(v) {
    const profit = r2(v.mrr * v.margin / 100);
    // churn bands: <=1% elite 4x, <=3% strong 3x, <=6% fair 2x, <=10% weak 1.5x, else 1x
    let multiple, band;
    if (v.churn <= 1) { multiple = 4; band = "elite"; }
    else if (v.churn <= 3) { multiple = 3; band = "strong"; }
    else if (v.churn <= 6) { multiple = 2; band = "fair"; }
    else if (v.churn <= 10) { multiple = 1.5; band = "weak"; }
    else { multiple = 1; band = "leaky"; }
    const midpoint = r2(profit * multiple);
    const low = r2(profit * multiple * 0.8);
    const high = r2(profit * multiple * 1.2);
    const nextBandAt = v.churn <= 1 ? null : { elite: 1, strong: 3, fair: 6, weak: 10 }[band];
    let action;
    if (band === "elite") {
      action = `elite retention, top multiple: ${r2(v.churn)}% churn earns ${multiple}x monthly profit, so a fair ask is $${midpoint} (range $${low} to $${high}); a buyer checks documents for a month, not promises, so clean books and a self-serve onboarding are what they pay extra for`;
    } else if (band === "strong") {
      action = `strong base: ${r2(v.churn)}% churn earns ${multiple}x, a fair ask is $${midpoint} (range $${low} to $${high}); cutting churn under 1% moves you to the 4x band and adds $${r2(profit)} to the price without another customer`;
    } else if (band === "fair") {
      action = `fair but priced down: ${r2(v.churn)}% churn only earns ${multiple}x, a fair ask is $${midpoint} (range $${low} to $${high}); every point of churn under 6% is worth $${r2(profit * 0.25)} on the price, so retention work pays twice: monthly and at exit`;
    } else if (band === "weak") {
      action = `weak base, cheap price: ${r2(v.churn)}% churn earns just ${multiple}x, a fair ask is $${midpoint} (range $${low} to $${high}); a buyer sees a business that shrinks without the owner, sell only after churn is under 6% or accept the discount`;
    } else {
      action = `buyers will barely bid: ${r2(v.churn)}% churn means the product is a bucket with a hole, so expect around 1x or no sale; fix churn below 10% first, because $${r2(profit)} of monthly profit at 2x is $${r2(profit * 2)} versus $${profit} now, and that gap dwarfs any new feature`;
    }
    return { ok: true, result: {
      monthly_profit_usd: profit,
      churn_band: band,
      multiple_x: multiple,
      fair_ask_usd: midpoint,
      ask_range_low_usd: low,
      ask_range_high_usd: high,
      next_band_churn_threshold_pct: nextBandAt,
      money_note: `$${profit}/mo profit at ${multiple}x (churn ${r2(v.churn)}%, ${band}) = fair ask $${midpoint}, range $${low}-${high}`,
      action,
    } };
  },
};
