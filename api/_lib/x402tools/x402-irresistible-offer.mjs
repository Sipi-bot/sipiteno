// x402-irresistible-offer: score your offer the way Alex Hormozi prices
// one. Dream outcome times perceived likelihood of the buyer, divided by
// the cost of waiting and the effort the buyer must invest: an offer
// strength score, the single biggest leak to fix, and whether the offer
// can carry a premium price. Offline arithmetic. Send
// dream_outcome_score=, likelihood_score=, time_delay_days=,
// effort_score=. $0.002 USDC on Base.
// Preview at /api/x402/x402-irresistible-offer-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const irresistibleOfferTool = {
  slug: "x402-irresistible-offer",
  path: "/api/x402/x402-irresistible-offer",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Irresistible Offer",
  tags: ["offers", "pricing", "value-equation"],
  description:
    "Score an offer with the Hormozi value equation: dream outcome times perceived likelihood, divided by time delay and buyer effort. Offer strength score, the biggest leak to fix first, and a verdict on premium-price headroom. Offline arithmetic. Send dream_outcome_score=, likelihood_score=, time_delay_days=, effort_score=. $0.002 USDC on Base. Preview at /api/x402/x402-irresistible-offer-preview.",
  params: {
    dream_outcome_score: { description: "how big the result is for the buyer, 1-10" },
    likelihood_score: { description: "how certain the buyer feels it will work, 1-10" },
    time_delay_days: { description: "days from purchase to the result" },
    effort_score: { description: "effort and sacrifice the buyer must invest, 1-10 (10 = heavy)" },
  },
  required: ["dream_outcome_score", "likelihood_score", "time_delay_days", "effort_score"],
  exampleQuery: { dream_outcome_score: "8", likelihood_score: "7", time_delay_days: "3", effort_score: "2" },
  outputSchema: { type: "object", properties: { strength_score: { type: "number" }, "delay_weight": { "type": "number" }, "effort_weight": { "type": "number" }, "biggest_leak": { "type": "string" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "strength_score": 73,
      "delay_weight": 1.1,
      "effort_weight": 1.4,
      "biggest_leak": "buyer_effort",
      "money_note": "dream 8 x likelihood 7 over delay x1.1 and effort x1.4 = strength 73 of 100",
      "action": "offer strength 73: strong, this offer carries a premium price, stop discounting and sell the certainty"
    },
  validate(q) {
    for (const k of ["dream_outcome_score", "likelihood_score", "time_delay_days", "effort_score"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const dream = Number(q.dream_outcome_score);
    const likelihood = Number(q.likelihood_score);
    const delay = Number(q.time_delay_days);
    const effort = Number(q.effort_score);
    for (const [name, v] of [["dream_outcome_score", dream], ["likelihood_score", likelihood], ["effort_score", effort]]) {
      if (!Number.isFinite(v) || v < 1 || v > 10) return { ok: false, error: `${name}_must_be_1_to_10` };
    }
    if (!Number.isFinite(delay) || delay < 0) return { ok: false, error: "time_delay_days_invalid" };
    return { ok: true, value: { dream, likelihood, delay, effort } };
  },
  async run(v) {
    const delayWeight = r2(1 + v.delay / 30);
    const effortWeight = r2(1 + v.effort / 5);
    const strength = Math.min(100, Math.round((v.dream * v.likelihood * 2) / (delayWeight * effortWeight)));
    let action;
    if (strength >= 60) {
      action = `offer strength ${strength}: strong, this offer carries a premium price, stop discounting and sell the certainty`;
    } else if (strength >= 35) {
      const lever = delayWeight >= effortWeight
        ? `cut the wait first: every week of delay is worth more than a point of effort, promise a milestone in ${Math.max(1, Math.round(v.delay / 4))} days`
        : `remove the work first: hand-holding, done-for-you steps and templates beat a bigger promise at this effort level`;
      action = `offer strength ${strength}: solid but leaky, ${lever}`;
    } else {
      action = `offer strength ${strength}: weak, no price change can save it, raise the dream outcome or add proof that lifts perceived likelihood before you spend a cent on traffic`;
    }
    return { ok: true, result: {
      strength_score: strength,
      delay_weight: delayWeight,
      effort_weight: effortWeight,
      biggest_leak: delayWeight >= effortWeight ? "time_delay" : "buyer_effort",
      money_note: `dream ${v.dream} x likelihood ${v.likelihood} over delay x${delayWeight} and effort x${effortWeight} = strength ${strength} of 100`,
      action,
    } };
  },
};
