// x402-batch-cost-compare: agents pay full price for N
// identical paid calls without checking if a batch or a
// cheaper plan would cut the bill. Compare pay-per-call,
// batch, and monthly plan for your volume. Offline
// arithmetic. Send calls=, call_cost=, batch_discount=
// (0..1 price cut on batched calls, default 0.5),
// batch_min= (min calls per batch, default 10),
// plan_fee= (monthly plan fee, default 0),
// plan_rate_m= (per-call price under the plan, default 0).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-batch-cost-compare-preview.

export const batchCostCompareTool = {
  slug: "x402-batch-cost-compare",
  path: "/api/x402/x402-batch-cost-compare",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Batch Cost Compare",
  tags: ["agents", "payments", "cost"],
  description:
    "Pricing-plan compare for agent spend: pay-per-call vs batch vs monthly plan for your call volume, with the winner and monthly savings. Offline arithmetic. Send calls=, call_cost=. $0.002 USDC on Base. Preview at /api/x402/x402-batch-cost-compare-preview.",
  params: {
    calls: { description: "paid calls per month" },
    call_cost: { description: "price per call, default 0.002" },
    batch_discount: { description: "price cut on batched calls, 0..1, default 0.5" },
    batch_min: { description: "min calls per batch, default 10" },
    plan_fee: { description: "monthly plan fee, default 0" },
    plan_rate_m: { description: "per-call price under the plan (plan_rate_m alone enables the plan comparison)" },
  },
  required: ["calls"],
  exampleQuery: { calls: "5000", call_cost: "0.002", batch_discount: "0.5" },
  outputSchema: { type: "object", properties: { winner: { type: "string" }, "calls": { "type": "number" }, "call_cost": { "type": "number" }, "costs": { "type": "object" }, "saved_vs_pay_per_call": { "type": "number" }, "saved_pct": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "calls": 5000,
      "call_cost": 0.002,
      "costs": {
        "pay-per-call": 10,
        "batch": 5
      },
      "winner": "batch",
      "saved_vs_pay_per_call": 5,
      "saved_pct": 50,
      "money_note": "5000 calls: pay-per-call $10, winner batch $5, saves $5",
      "action": "switch to batch"
    },
  validate(q) {
    if (q?.calls === undefined) return { ok: false, error: "calls_required" };
    const calls = Number(q.calls);
    if (!Number.isFinite(calls) || calls < 0) return { ok: false, error: "calls_invalid" };
    return { ok: true, value: {
      calls,
      call_cost: Math.max(0, Number(q?.call_cost) || 0.002),
      batch_discount: Math.min(1, Math.max(0, Number(q?.batch_discount) || 0.5)),
      batch_min: Math.max(1, Math.round(Number(q?.batch_min) || 10)),
      plan_fee: Math.max(0, Number(q?.plan_fee) || 0),
      plan_rate_m: q?.plan_rate_m === undefined ? null : Math.max(0, Number(q.plan_rate_m)),
    } };
  },
  async run(v) {
    const per_call = Math.round(v.calls * v.call_cost * 100000) / 100000;
    const batchable = Math.max(0, v.calls - (v.calls % v.batch_min));
    const batch_cost = batchable * v.call_cost * (1 - v.batch_discount) + (v.calls - batchable) * v.call_cost;
    const opts = [{ name: "pay-per-call", cost: per_call }];
    if (batchable >= v.batch_min) opts.push({ name: "batch", cost: Math.round(batch_cost * 100000) / 100000, note: batchable === v.calls ? null : `${v.calls - batchable} calls left at full price below batch_min ${v.batch_min}` });
    if (v.plan_rate_m !== null) opts.push({ name: "monthly-plan", cost: Math.round((v.plan_fee + v.calls * v.plan_rate_m) * 100000) / 100000 });
    const winner = opts.reduce((a, b) => (b.cost < a.cost ? b : a));
    const saved = Math.round((per_call - winner.cost) * 100000) / 100000;
    return { ok: true, result: {
      calls: v.calls,
      call_cost: v.call_cost,
      costs: Object.fromEntries(opts.map(o => [o.name, o.cost])),
      winner: winner.name,
      saved_vs_pay_per_call: saved,
      saved_pct: per_call > 0 ? Math.round((saved / per_call) * 100) : 0,
      money_note: `${v.calls} calls: pay-per-call $${per_call}, winner ${winner.name} $${winner.cost}, saves $${saved}`,
      action: `switch to ${winner.name}${winner.note ? ` (${winner.note})` : ""}`,
    } };
  },
};
