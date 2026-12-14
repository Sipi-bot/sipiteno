// x402-fee-erosion: on micropayments, settlement fees quietly eat your
// revenue. A $0.002 sale that pays $0.0005 of gas plus a facilitator cut
// loses a quarter of its value before it reaches your wallet. This tool
// computes the fee share of each settlement, net revenue per call, monthly
// and annual net, the minimum sale price that keeps fees under 10 percent,
// and how many calls to batch per settlement to get there at your current
// price. Verdicts: facilitator fee alone at or above 10 percent can never
// reach the target, fees eat a quarter or more means raise price or batch,
// and under 10 percent means the settlement mechanics are fine and volume
// is the lever. Offline arithmetic. Send sale_price_usd=, calls_per_month=,
// gas_usd_per_settlement=, facilitator_fee_pct=, calls_per_settlement=.
// $0.002 USDC on Base. Preview at /api/x402/x402-fee-erosion-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;
const r2 = (x) => Math.round(x * 100) / 100;

export const feeErosionTool = {
  slug: "x402-fee-erosion",
  path: "/api/x402/x402-fee-erosion",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Fee Erosion",
  tags: ["apis", "economics", "pricing"],
  description: "x402 fee erosion calculator: What settlement fees take from your x402 revenue: fee share of each settlement, net revenue per call after gas and facilitator cut, monthly and annual net, the minimum sale price keeping fees under 10 percent, and the batch size that gets you there. Verdicts: facilitator fee at 10 percent or more can never hit the target, fees at 25 percent or more mean raise price or batch calls, fees under 10 percent mean volume is the lever. $0.002 USDC on Base. Preview at /api/x402/x402-fee-erosion-preview.",
  params: {
    sale_price_usd: { description: "what a customer pays per call, USD" },
    calls_per_month: { description: "calls per month, whole number, 1 or more" },
    gas_usd_per_settlement: { description: "gas cost per settlement, USD, 0 or more" },
    facilitator_fee_pct: { description: "optional facilitator fee, percent of sale, default 0" },
    calls_per_settlement: { description: "optional calls batched into one settlement, whole number, default 1" },
  },
  required: ["sale_price_usd", "calls_per_month", "gas_usd_per_settlement"],
  exampleQuery: { sale_price_usd: "0.002", calls_per_month: "50000", gas_usd_per_settlement: "0.0005", facilitator_fee_pct: "1", calls_per_settlement: "1" },
  outputSchema: { type: "object", properties: { fee_share_pct: { type: "number" }, "fee_per_settlement_usd": { "type": "number" }, "gross_per_settlement_usd": { "type": "number" }, "net_per_settlement_usd": { "type": "number" }, "net_per_call_usd": { "type": "number" }, "settlements_per_month": { "type": "number" }, "monthly_gross_usd": { "type": "number" }, "monthly_net_usd": { "type": "number" }, "annual_net_usd": { "type": "number" }, "min_price_under_10pct_usd": { "type": "number" }, "batch_calls_for_10pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "fee_share_pct": 25,
      "fee_per_settlement_usd": 0.0005,
      "gross_per_settlement_usd": 0.002,
      "net_per_settlement_usd": 0.0015,
      "net_per_call_usd": 0.0015,
      "settlements_per_month": 50000,
      "monthly_gross_usd": 100,
      "monthly_net_usd": 75,
      "annual_net_usd": 900,
      "min_price_under_10pct_usd": 0.0057,
      "batch_calls_for_10pct": 3,
      "money_note": "$0.002 x 1 = $0.002 per settlement, fees $0.0005 (25%), net $0.0015 per call, $75/mo",
      "headline": "fees take 25% of each settlement: $0.0005 on $0.002 leaves $0.0015 per call, so you are working a quarter of every sale for the network; raise the price to $0.0057 per call or batch 3 calls per settlement to pull fees under 10 percent",
      "action": "at this fee load batching to 3 calls per settlement converts $25/mo of fee loss into revenue without touching the price"
    },
  validate(q) {
    const out = {};
    for (const k of ["sale_price_usd", "calls_per_month", "gas_usd_per_settlement"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (q?.facilitator_fee_pct !== undefined) {
      const f = Number(q.facilitator_fee_pct);
      if (!Number.isFinite(f) || f < 0) return { ok: false, error: "facilitator_fee_pct_invalid" };
      out.facilitator_fee_pct = f;
    } else out.facilitator_fee_pct = 0;
    if (q?.calls_per_settlement !== undefined) {
      const c = Number(q.calls_per_settlement);
      if (!Number.isInteger(c) || c < 1) return { ok: false, error: "calls_per_settlement_invalid" };
      out.calls_per_settlement = c;
    } else out.calls_per_settlement = 1;
    return { ok: true, value: out };
  },
  async run(v) {
    const cps = v.calls_per_settlement;
    const f = v.facilitator_fee_pct / 100;
    const grossPerSettle = r4(v.sale_price_usd * cps);
    const facilitatorFee = r4(grossPerSettle * f);
    const feePerSettle = r4(v.gas_usd_per_settlement + facilitatorFee);
    const feeSharePct = grossPerSettle > 0 ? r2((feePerSettle / grossPerSettle) * 100) : 0;
    const netPerSettle = r4(grossPerSettle - feePerSettle);
    const netPerCall = r4(netPerSettle / cps);
    const settlementsPerMonth = Math.ceil(v.calls_per_month / cps);
    const monthlyGross = r2(grossPerSettle * settlementsPerMonth);
    const monthlyNet = r2(netPerSettle * settlementsPerMonth);
    const annualNet = Math.round(monthlyNet * 12 * 100) / 100;
    const minPrice10 = f < 0.10 ? Math.ceil((v.gas_usd_per_settlement / (cps * (0.10 - f))) * 10000 + 1) / 10000 : null;
    const batchFor10 = v.sale_price_usd > 0 && f < 0.10 ? Math.floor(v.gas_usd_per_settlement / (v.sale_price_usd * (0.10 - f))) + 1 : null;
    let headline, lever;
    if (f >= 0.10) {
      headline = `facilitator alone takes ${r2(f * 100)}% of every sale: no price and no batch size reaches the 10 percent target, the fee schedule itself is the problem; renegotiate the facilitator cut or switch facilitators before optimizing anything else`;
      lever = "fee schedule change first: every other optimization is capped by a cut you cannot batch away";
    } else if (feeSharePct >= 25) {
      headline = `fees take ${feeSharePct}% of each settlement: $${r4(feePerSettle)} on $${grossPerSettle} leaves $${netPerCall} per call, so you are working a quarter of every sale for the network; raise the price to $${minPrice10} per call or batch ${batchFor10} calls per settlement to pull fees under 10 percent`;
      lever = `at this fee load batching to ${batchFor10} calls per settlement converts $${r2(monthlyGross - monthlyNet)}/mo of fee loss into revenue without touching the price`;
    } else if (feeSharePct >= 10) {
      headline = `fees take ${feeSharePct}% of each settlement: $${r4(feePerSettle)} on $${grossPerSettle}, net $${netPerCall} per call and $${monthlyNet}/mo after fees; the cheapest fix is batching ${batchFor10} calls per settlement, the cleaner one is pricing at $${minPrice10} per call`;
      lever = `batching ${batchFor10} calls per settlement is free to implement and moves fees from ${feeSharePct}% to under 10 percent at the same price`;
    } else {
      headline = `fees take only ${feeSharePct}% of each settlement: net $${netPerCall} per call, $${monthlyNet}/mo, about $${annualNet}/yr; settlement mechanics are fine, every extra dollar now comes from volume, not fee math`;
      lever = `fee share is not your constraint: at ${v.calls_per_month} calls/mo doubling volume adds $${r2(monthlyNet)}/mo net, so distribution work pays more than any fee optimization`;
    }
    return { ok: true, result: {
      fee_share_pct: feeSharePct,
      fee_per_settlement_usd: feePerSettle,
      gross_per_settlement_usd: grossPerSettle,
      net_per_settlement_usd: netPerSettle,
      net_per_call_usd: netPerCall,
      settlements_per_month: settlementsPerMonth,
      monthly_gross_usd: monthlyGross,
      monthly_net_usd: monthlyNet,
      annual_net_usd: annualNet,
      min_price_under_10pct_usd: minPrice10,
      batch_calls_for_10pct: batchFor10,
      money_note: `$${r4(v.sale_price_usd)} x ${cps} = $${grossPerSettle} per settlement, fees $${feePerSettle} (${feeSharePct}%), net $${netPerCall} per call, $${monthlyNet}/mo`,
      headline,
      action: lever,
    } };
  },
};
