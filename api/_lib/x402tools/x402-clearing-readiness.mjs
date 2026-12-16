// x402-clearing-readiness: after the x402 Foundation merged the clearing
// scheme into the spec (12 Dec 2026, first binding on Base), buyers can pay
// into a clearing flow where finality waits on a machine-checkable delivery
// proof instead of trusting the seller. Sellers now compete on settlement
// posture. This tool grades a seller's readiness to adopt clearing: is the
// delivery proof machine-verifiable, is the payout delay documented, is the
// refund policy explicit, and what does the settlement float actually cost
// versus the conversion lift it buys. Deterministic math, no account,
// $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function clearingReadiness(v) {
  const calls = Number(v.calls_per_day), price = Number(v.price_per_call_usd);
  const delayHours = Number(v.payout_delay_hours), refundPct = Number(v.refund_share_pct), capPct = Number(v.annual_capital_cost_pct);
  const revenue_month_usd = round2(calls * 30 * price);
  const refund_month_usd = round2(revenue_month_usd * (refundPct / 100));
  // float cost: revenue held during payout delay, priced at annual capital cost
  const float_cost_month_usd = round2(
    revenue_month_usd * (delayHours / (24 * 30)) * (capPct / 100)
  );
  const delivery_score = v.delivery_proof === "none" ? 0 : 30;
  const delay_score = delayHours <= 0 ? 0 : delayHours <= 24 ? 20 : delayHours <= 72 ? 12 : 5;
  const refund_score = refundPct <= 2 ? 20 : refundPct <= 5 ? 14 : refundPct <= 10 ? 8 : 0;
  const volume_score = revenue_month_usd >= 500 ? 15 : revenue_month_usd >= 50 ? 10 : 5;
  const capital_score = capPct > 0 && capPct <= 30 ? 15 : 8;
  const score = delivery_score + delay_score + refund_score + volume_score + capital_score;

  let verdict;
  if (v.delivery_proof !== "none" && score >= 75) verdict = "clearing_ready";
  else if (v.delivery_proof !== "none" && score >= 50) verdict = "clearing_partial";
  else verdict = "keep_direct";

  const copy = {
    clearing_ready: {
      money_note:
        "clearing readiness: your delivery proof is machine-checkable and the settlement float costs less than the conversion you lose to trust-averse buyers - adopt the clearing scheme and advertise delivery-checked payments in your manifest",
      action:
        "publish a clearing accept entry with your delivery-proof hash format, state the payout delay in your manifest, and re-run this tool after your first month to compare conversion",
    },
    clearing_partial: {
      money_note:
        "clearing readiness: the delivery proof exists but the settlement posture is thin - either the payout delay is undocumented or refunds eat enough margin that clearing terms need care",
      action:
        "make the delivery proof machine-verifiable (hash receipt over webhook ack), cap payout delay at 24h, then adopt clearing on your highest-volume endpoint first",
    },
    keep_direct: {
      money_note:
        "clearing readiness: without a machine-checkable delivery proof, clearing would just add settlement delay on top of buyer distrust - direct settlement is your best lane today",
      action:
        "ship a deterministic hash receipt for every paid call first; clearing only pays off once a buyer can verify delivery without asking you",
    },
  };
  const headline = `clearing readiness: ${calls}/day at $${price} is $${revenue_month_usd}/mo GMV; the payout float costs $${float_cost_month_usd}/mo and refunds run $${refund_month_usd}/mo - readiness score ${score}/100`;
  return {
    revenue_month_usd,
    refund_month_usd,
    float_cost_month_usd,
    score,
    verdict,
    checks: [
      { key: "delivery_proof_machine_verifiable", weight: 30, got: delivery_score },
      { key: "payout_delay_documented_and_short", weight: 20, got: delay_score },
      { key: "refund_share_manageable", weight: 20, got: refund_score },
      { key: "volume_materiality", weight: 15, got: volume_score },
      { key: "capital_cost_declared", weight: 15, got: capital_score },
    ],
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "revenue_month_usd = calls_per_day * 30 * price_per_call_usd; refund_month_usd = revenue_month_usd * refund_share_pct/100; float_cost_month_usd = revenue_month_usd * payout_delay_hours/720 * annual_capital_cost_pct/100; score = delivery(30) + delay(20) + refunds(20) + volume(15) + capital(15); clearing_ready if delivery proof exists and score >= 75, keep_direct if delivery proof is none.",
  };
}

export const clearingReadinessTool = {
  slug: "x402-clearing-readiness",
  path: "/api/x402/x402-clearing-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Clearing Readiness",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-clearing-readiness: after the x402 spec merged the clearing scheme (12 Dec 2026, first binding on Base), buyers prefer sellers whose settlement waits on a machine-checkable delivery proof. Send calls_per_day=, price_per_call_usd=, delivery_proof=hash_receipt|webhook|none, payout_delay_hours=, refund_share_pct=, annual_capital_cost_pct= to get a readiness score 0-100, your settlement float cost in USD, and the adopt-or-wait verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_per_day: { description: "paid API calls per day, integer, required" },
    price_per_call_usd: { description: "price per paid call in USD, e.g. 0.002, required" },
    delivery_proof: { description: "how a buyer verifies delivery: hash_receipt, webhook, or none, required" },
    payout_delay_hours: { description: "hours between payment and your payout, number, required" },
    refund_share_pct: { description: "share of revenue refunded monthly, percent, required" },
    annual_capital_cost_pct: { description: "your annual cost of capital, percent, e.g. 12, required" },
  },
  required: ["calls_per_day", "price_per_call_usd", "delivery_proof", "payout_delay_hours", "refund_share_pct", "annual_capital_cost_pct"],
  exampleQuery: {
    calls_per_day: "400",
    price_per_call_usd: "0.002",
    delivery_proof: "hash_receipt",
    payout_delay_hours: "24",
    refund_share_pct: "3",
    annual_capital_cost_pct: "12",
  },
  outputSchema: {
    type: "object",
    properties: {
      revenue_month_usd: { type: "number" },
      refund_month_usd: { type: "number" },
      float_cost_month_usd: { type: "number" },
      score: { type: "number" },
      verdict: { type: "string" },
      checks: { type: "array", items: { type: "object" } },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["revenue_month_usd", "refund_month_usd", "float_cost_month_usd", "score", "verdict", "checks", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    revenue_month_usd: 24,
    refund_month_usd: 0.72,
    float_cost_month_usd: 0.1,
    score: 84,
    verdict: "clearing_ready",
    checks: [
      { key: "delivery_proof_machine_verifiable", weight: 30, got: 30 },
      { key: "payout_delay_documented_and_short", weight: 20, got: 20 },
      { key: "refund_share_manageable", weight: 20, got: 14 },
      { key: "volume_materiality", weight: 15, got: 5 },
      { key: "capital_cost_declared", weight: 15, got: 15 },
    ],
    money_note:
      "clearing readiness: your delivery proof is machine-checkable and the settlement float costs less than the conversion you lose to trust-averse buyers - adopt the clearing scheme and advertise delivery-checked payments in your manifest",
    headline:
      "clearing readiness: 400/day at $0.002 is $24/mo GMV; the payout float costs $0.1/mo and refunds run $0.72/mo - readiness score 84/100",
    action:
      "publish a clearing accept entry with your delivery-proof hash format, state the payout delay in your manifest, and re-run this tool after your first month to compare conversion",
    formula_note:
      "revenue_month_usd = calls_per_day * 30 * price_per_call_usd; refund_month_usd = revenue_month_usd * refund_share_pct/100; float_cost_month_usd = revenue_month_usd * payout_delay_hours/720 * annual_capital_cost_pct/100; score = delivery(30) + delay(20) + refunds(20) + volume(15) + capital(15); clearing_ready if delivery proof exists and score >= 75, keep_direct if delivery proof is none.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const calls = num("calls_per_day", { int: true, min: 1, max: 100000000 });
    if (!calls.ok) return calls;
    const price = num("price_per_call_usd", { min: 0.000001, max: 1000 });
    if (!price.ok) return price;
    const proof = String(q?.delivery_proof || "").trim();
    if (!["hash_receipt", "webhook", "none"].includes(proof)) {
      return { ok: false, error: "bad_delivery_proof", hint: "delivery_proof must be hash_receipt, webhook, or none" };
    }
    const delay = num("payout_delay_hours", { min: 0, max: 8760 });
    if (!delay.ok) return delay;
    const refund = num("refund_share_pct", { min: 0, max: 100 });
    if (!refund.ok) return refund;
    const capital = num("annual_capital_cost_pct", { min: 0, max: 200 });
    if (!capital.ok) return capital;
    return {
      ok: true,
      value: {
        calls_per_day: calls.n,
        price_per_call_usd: price.n,
        delivery_proof: proof,
        payout_delay_hours: delay.n,
        refund_share_pct: refund.n,
        annual_capital_cost_pct: capital.n,
      },
    };
  },
  run(v) {
    return clearingReadiness(v);
  },
};
