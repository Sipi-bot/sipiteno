// x402-plan-churn-cost: the replanning tax. An agent that rewrites its
// full plan again and again pays a full write and read bill for every
// rewrite, and sessions that replan on half their turns are planning,
// not executing. This tool prices total replan spend per session, the
// spend with a plan-once policy, savings, the replan ratio, and
// verdicts: ratio over 40 percent so plan once and execute, 10 to 40
// percent so replan only at milestones, or under 10 percent so the
// replanning is fine. Offline arithmetic. Send turns=, plan_tokens=,
// replans=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base.
// Preview at /api/x402/x402-plan-churn-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const planChurnTool = {
  slug: "x402-plan-churn-cost",
  path: "/api/x402/x402-plan-churn-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Plan Churn Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Replanning tax: an agent that rewrites its full plan again and again pays a full write and read bill for every rewrite, and sessions that replan on half their turns are planning, not executing. Offline arithmetic, JSON, no API key, free preview endpoint. Send turns=, plan_tokens=, replans=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-plan-churn-cost-preview.",
  params: {
    turns: { description: "turns in the session, whole number, 1 or more" },
    plan_tokens: { description: "tokens of the plan document, one rewrite is about one plan read plus one plan write" },
    replans: { description: "times the plan is rewritten during the session, whole number" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["turns", "plan_tokens", "replans", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { turns: "20", plan_tokens: "1500", replans: "8", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { replan_spend_usd: { type: "number" }, "plan_once_spend_usd": { "type": "number" }, "savings_plan_once_usd": { "type": "number" }, "replan_ratio_pct": { "type": "number" }, "cost_per_rewrite_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "replan_spend_usd": 0.216,
      "plan_once_spend_usd": 0.027,
      "savings_plan_once_usd": 0.189,
      "replan_ratio_pct": 40,
      "cost_per_rewrite_usd": 0.027,
      "money_note": "8 rewrites x $0.027 = $0.216 per session; plan-once caps it at $0.027 (40% of turns replanning)",
      "headline": "plan once and execute: 8 rewrites in 20 turns (40% of turns are replanning) burn $0.216 where one plan costs $0.027, the session is planning, not working",
      "action": "write the plan once, then only milestone replans (after a failure or a scope change): a plan-once policy caps this spend at $0.027 and saves $0.189 per session like this one"
    },
  validate(q) {
    const out = {};
    for (const k of ["turns", "plan_tokens", "replans", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.turns) || out.turns < 1) return { ok: false, error: "turns_invalid" };
    if (!Number.isInteger(out.replans) || out.replans < 0) return { ok: false, error: "replans_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6, pout = v.price_out_per_M / 1e6;
    const kRewrite = v.plan_tokens * (pin + pout);
    const replanSpend = v.replans * kRewrite;
    const onceSpend = v.replans > 0 ? kRewrite : 0;
    const savings = Math.max(0, r4(replanSpend - onceSpend));
    const ratioPct = Math.round((v.replans / v.turns) * 1000) / 10;
    const perRewrite = r4(kRewrite);
    let headline, action;
    if (ratioPct >= 40) {
      headline = `plan once and execute: ${v.replans} rewrites in ${v.turns} turns (${ratioPct}% of turns are replanning) burn $${r4(replanSpend)} where one plan costs $${perRewrite}, the session is planning, not working`;
      action = `write the plan once, then only milestone replans (after a failure or a scope change): a plan-once policy caps this spend at $${r4(onceSpend)} and saves $${savings} per session like this one`;
    } else if (ratioPct >= 10) {
      headline = `replan at milestones only: ${v.replans} rewrites in ${v.turns} turns (${ratioPct}%) cost $${r4(replanSpend)} in rewrite bills, still inside reason`;
      action = `keep replans tied to milestones (step done, budget hit, deadline moved), not to every turn; each avoided rewrite saves $${perRewrite}`;
    } else {
      headline = `replanning is fine: ${v.replans} rewrites in ${v.turns} turns (${ratioPct}%) cost $${r4(replanSpend)}, the agent adapts without burning the session`;
      action = `no change needed; watch it if replans start arriving every other turn, each one costs $${perRewrite}`;
    }
    return { ok: true, result: {
      replan_spend_usd: r4(replanSpend),
      plan_once_spend_usd: r4(onceSpend),
      savings_plan_once_usd: savings,
      replan_ratio_pct: ratioPct,
      cost_per_rewrite_usd: perRewrite,
      money_note: `${v.replans} rewrites x $${perRewrite} = $${r4(replanSpend)} per session; plan-once caps it at $${r4(onceSpend)} (${ratioPct}% of turns replanning)`,
      headline,
      action,
    } };
  },
};
