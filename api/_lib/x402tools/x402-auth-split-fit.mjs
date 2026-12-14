// x402-auth-split-fit: does an x402 seller need the two-stage auth-then-settle
// flow (Coinbase x402 Checkouts style) or is direct settlement fine? Compares
// the money lost to refunds that settle first in direct mode against the extra
// per-call cost of running the split. Returns monthly volume, direct refund
// loss, split overhead, breakeven refund rate, and verdicts: split_wins /
// wash / direct_wins. Offline arithmetic, no network. Send price_per_call=,
// calls_per_month=, refund_rate_pct=, unrecoverable_fee_pct=, split_fee_per_call=.
// $0.002 USDC on Base. Preview at /api/x402/x402-auth-split-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const authSplitFitTool = {
  slug: "x402-auth-split-fit",
  path: "/api/x402/x402-auth-split-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Auth Split Fit",
  tags: ["x402", "scheme-fit", "payments"],
  description:
    "auth-split-fit for x402 sellers: two-stage authorization-then-settlement (Coinbase x402 Checkouts style) vs direct settle. Monthly volume, money lost to settled-then-refunded calls in direct mode, extra per-call split overhead, breakeven refund rate. Verdicts: split_wins / wash / direct_wins. Send price_per_call=, calls_per_month=, refund_rate_pct=, unrecoverable_fee_pct=, split_fee_per_call=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    price_per_call: { description: "x402-auth-split-fit: price per paid call, USDC" },
    calls_per_month: { description: "paid calls per month, whole number" },
    refund_rate_pct: { description: "percent of paid calls refunded after settlement" },
    unrecoverable_fee_pct: { description: "share of a refunded call's amount permanently lost in direct mode, percent" },
    split_fee_per_call: { description: "extra per-call cost of running the split, USDC" },
  },
  required: ["price_per_call", "calls_per_month", "refund_rate_pct", "unrecoverable_fee_pct", "split_fee_per_call"],
  exampleQuery: { price_per_call: "0.05", calls_per_month: "10000", refund_rate_pct: "5", unrecoverable_fee_pct: "3", split_fee_per_call: "0.001" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "monthly_volume_usd": { "type": "number" }, "refunded_calls_per_month": { "type": "number" }, "direct_refund_loss_usd": { "type": "number" }, "split_overhead_usd": { "type": "number" }, "delta_usd": { "type": "number" }, "breakeven_refund_rate_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "verdict": "direct_wins",
      "monthly_volume_usd": 500,
      "refunded_calls_per_month": 500,
      "direct_refund_loss_usd": 0.75,
      "split_overhead_usd": 10,
      "delta_usd": -9.25,
      "breakeven_refund_rate_pct": 66.6667,
      "money_note": "10000 calls x $0.05 = $500/month volume; 500 refunded calls at 5%; direct mode permanently loses 3% of each = $0.75/month; split overhead 10000 x $0.001 = $10/month; breakeven refund rate 66.6667%; verdict direct_wins",
      "headline": "direct_wins: refund loss is only $0.75/month while the split would cost $10/month in extra per-call overhead",
      "action": "keep direct settlement; the split only pays at a refund rate of 66.6667% or higher, so revisit if refunds climb or your per-call price rises"
    },
  validate(q) {
    const out = {};
    for (const k of ["price_per_call", "calls_per_month", "refund_rate_pct", "unrecoverable_fee_pct", "split_fee_per_call"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    out.price_per_call = Number(q.price_per_call);
    if (!Number.isFinite(out.price_per_call) || out.price_per_call <= 0 || out.price_per_call > 1000) return { ok: false, error: "price_per_call_invalid" };
    out.calls_per_month = Number(q.calls_per_month);
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1 || out.calls_per_month > 1e8) return { ok: false, error: "calls_per_month_invalid" };
    out.refund_rate_pct = Number(q.refund_rate_pct);
    if (!Number.isFinite(out.refund_rate_pct) || out.refund_rate_pct < 0 || out.refund_rate_pct > 100) return { ok: false, error: "refund_rate_pct_invalid" };
    out.unrecoverable_fee_pct = Number(q.unrecoverable_fee_pct);
    if (!Number.isFinite(out.unrecoverable_fee_pct) || out.unrecoverable_fee_pct < 0 || out.unrecoverable_fee_pct > 100) return { ok: false, error: "unrecoverable_fee_pct_invalid" };
    out.split_fee_per_call = Number(q.split_fee_per_call);
    if (!Number.isFinite(out.split_fee_per_call) || out.split_fee_per_call < 0 || out.split_fee_per_call > 100) return { ok: false, error: "split_fee_per_call_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const volume = r4(v.price_per_call * v.calls_per_month);
    const refundedCalls = Math.round(v.calls_per_month * v.refund_rate_pct / 100);
    const directRefundLoss = r4(volume * (v.refund_rate_pct / 100) * (v.unrecoverable_fee_pct / 100));
    const splitOverhead = r4(v.calls_per_month * v.split_fee_per_call);
    let verdict, headline, action, breakeven;
    if (directRefundLoss > splitOverhead * 1.05) {
      verdict = "split_wins";
      breakeven = v.unrecoverable_fee_pct > 0 ? r4(splitOverhead / (volume * v.unrecoverable_fee_pct / 100) * 100) : null;
      headline = `split_wins: direct settle loses $${directRefundLoss}/month to ${refundedCalls} settled-then-refunded calls, the split costs only $${splitOverhead}/month`;
      action = `run the two-stage auth-then-settle flow for calls above $${v.price_per_call}; breakeven refund rate is ${breakeven}% so anything above that pays for the split, and voids before settlement recover the full amount`;
    } else if (splitOverhead > directRefundLoss * 1.05) {
      verdict = "direct_wins";
      breakeven = v.unrecoverable_fee_pct > 0 ? r4(splitOverhead / (volume * v.unrecoverable_fee_pct / 100) * 100) : null;
      headline = `direct_wins: refund loss is only $${directRefundLoss}/month while the split would cost $${splitOverhead}/month in extra per-call overhead`;
      action = `keep direct settlement; the split only pays at a refund rate of ${breakeven === null ? "any" : breakeven + "%"} or higher, so revisit if refunds climb or your per-call price rises`;
    } else {
      verdict = "wash";
      breakeven = v.unrecoverable_fee_pct > 0 ? r4(splitOverhead / (volume * v.unrecoverable_fee_pct / 100) * 100) : null;
      headline = `wash: refund loss $${directRefundLoss}/month vs split overhead $${splitOverhead}/month, too close to justify a migration`;
      action = `stay on direct settlement for now; the tiebreaker is buyer trust, so switch to the split only when a buyer contract demands pre-delivery verification`;
    }
    return { ok: true, result: {
      verdict,
      monthly_volume_usd: volume,
      refunded_calls_per_month: refundedCalls,
      direct_refund_loss_usd: directRefundLoss,
      split_overhead_usd: splitOverhead,
      delta_usd: r2(directRefundLoss - splitOverhead),
      breakeven_refund_rate_pct: breakeven,
      money_note: `${v.calls_per_month} calls x $${v.price_per_call} = $${volume}/month volume; ${refundedCalls} refunded calls at ${v.refund_rate_pct}%; direct mode permanently loses ${v.unrecoverable_fee_pct}% of each = $${directRefundLoss}/month; split overhead ${v.calls_per_month} x $${v.split_fee_per_call} = $${splitOverhead}/month; breakeven refund rate ${breakeven}%; verdict ${verdict}`,
      headline,
      action,
    } };
  },
};
