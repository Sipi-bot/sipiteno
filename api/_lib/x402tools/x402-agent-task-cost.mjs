// x402-agent-task-cost: what ONE agent task actually costs to run, and the
// price you must charge to keep a target margin. Agent labor is a real cost
// center: model tokens at per-million rates, API and tool calls at per-call
// prices, a retry overhead multiplier because agents fail and re-run, and a
// success rate that decides your true cost per delivered task. Offline
// arithmetic, works for any model and any API mix. Send input_tokens=,
// output_tokens=, input_price_per_m=, output_price_per_m=, api_calls=,
// api_price_per_call=, success_rate_pct=. $0.002 USDC on Base. Preview at
// /api/x402/x402-agent-task-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const agentTaskCostTool = {
  slug: "x402-agent-task-cost",
  path: "/api/x402/x402-agent-task-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Task Cost",
  tags: ["agents", "economics", "pricing"],
  description: "Unit economics of one AI agent task: token cost at per-million prices, API call cost, a retry multiplier, and true cost per delivered task after the success rate, then the price per task to hold a target margin. Verdicts: cost per delivered task above your sell price means every task loses money, retry rate over 30 percent means failure not tokens costs most, thin margins mean sell multi-task bundles. $0.002 USDC on Base. Preview at /api/x402/x402-agent-task-cost-preview.",
  params: {
    input_tokens: { description: "input tokens per task attempt, whole number" },
    output_tokens: { description: "output tokens per task attempt, whole number" },
    input_price_per_m: { description: "model input price per million tokens, USD" },
    output_price_per_m: { description: "model output price per million tokens, USD" },
    api_calls: { description: "API or tool calls per task attempt, 0 or more" },
    api_price_per_call: { description: "price per API call, USD, 0 or more" },
    success_rate_pct: { description: "percent of task attempts that succeed, 1 to 100" },
    target_margin_pct: { description: "optional target gross margin percent, default 70" },
  },
  required: ["input_tokens", "output_tokens", "input_price_per_m", "output_price_per_m", "api_calls", "api_price_per_call", "success_rate_pct"],
  exampleQuery: { input_tokens: "45000", output_tokens: "3000", input_price_per_m: "0.5", output_price_per_m: "2", api_calls: "12", api_price_per_call: "0.002", success_rate_pct: "85", target_margin_pct: "70" },
  outputSchema: { type: "object", properties: { cost_per_attempt_usd: { type: "number" }, "token_cost_usd": { "type": "number" }, "api_cost_usd": { "type": "number" }, "expected_attempts_per_task": { "type": "number" }, "cost_per_delivered_task_usd": { "type": "number" }, "price_for_target_margin_usd": { "type": "number" }, "target_margin_pct": { "type": "number" }, "margin_per_delivered_task_usd": { "type": "number" }, "monthly_cost_1000_tasks": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "token_cost_usd": 0.0285,
      "api_cost_usd": 0.024,
      "cost_per_attempt_usd": 0.0525,
      "expected_attempts_per_task": 1.18,
      "cost_per_delivered_task_usd": 0.0618,
      "price_for_target_margin_usd": 0.21,
      "target_margin_pct": 70,
      "margin_per_delivered_task_usd": 0.1482,
      "monthly_cost_1000_tasks": 61.8,
      "money_note": "$0.0525/attempt x 1.18 attempts = $0.0618 per delivered task; charge $0.21 for 70% margin",
      "headline": "one delivered agent task costs $0.0618 (tokens $0.0285, APIs $0.024, 85% success): price it at $0.21 or more to hold 70% margin, under that every task quietly loses money",
      "action": "costs are balanced; the margin lever is price packaging: at $0.21 per task and 70% margin, sell bundles of 10 or 100 tasks because per-task pricing invites churn at this cost base"
    },
  validate(q) {
    const out = {};
    const ints = ["input_tokens", "output_tokens", "api_calls"];
    const nums = ["input_price_per_m", "output_price_per_m", "api_price_per_call", "success_rate_pct"];
    for (const k of [...ints, ...nums]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    for (const k of ints) if (!Number.isInteger(out[k])) return { ok: false, error: `${k}_invalid` };
    if (out.success_rate_pct <= 0 || out.success_rate_pct > 100) return { ok: false, error: "success_rate_pct_invalid" };
    if (q?.target_margin_pct !== undefined) {
      const m = Number(q.target_margin_pct);
      if (!Number.isFinite(m) || m < 0 || m >= 100) return { ok: false, error: "target_margin_pct_invalid" };
      out.target_margin_pct = m;
    } else out.target_margin_pct = 70;
    return { ok: true, value: out };
  },
  async run(v) {
    const tokenCost = (v.input_tokens / 1e6) * v.input_price_per_m + (v.output_tokens / 1e6) * v.output_price_per_m;
    const apiCost = v.api_calls * v.api_price_per_call;
    const costPerAttempt = r4(tokenCost + apiCost);
    const successRate = v.success_rate_pct / 100;
    // expected attempts per delivered task = 1 / success_rate
    const costPerDelivered = r4(costPerAttempt / successRate);
    const price = r2(costPerDelivered / (1 - v.target_margin_pct / 100));
    const expectedAttempts = r2(1 / successRate);
    let verdict, lever;
    if (successRate < 0.7) {
      lever = `failure is your biggest cost: at ${v.success_rate_pct}% success every delivered task costs ${r2(expectedAttempts)} attempts, so fixing the agent's failure mode (better prompts, smaller task steps, tool timeouts) beats any price increase; a 10 point success gain cuts delivered cost ${r2((1 - successRate / (successRate + 0.1)) * 100)}%`;
    } else if (tokenCost > apiCost * 2) {
      lever = `tokens dominate: $${r4(tokenCost)} of the $${costPerAttempt} attempt cost is model tokens; cut output tokens first (they usually price ${v.output_price_per_m / (v.input_price_per_m || 1)}x input), compress context, and cache system prompts`;
    } else if (apiCost > tokenCost) {
      lever = `API calls dominate: $${r4(apiCost)} of the $${costPerAttempt} attempt cost is tool and API spend (${v.api_calls} calls); batch calls, cache results, and drop calls that do not change the answer`;
    } else {
      lever = `costs are balanced; the margin lever is price packaging: at $${price} per task and ${v.target_margin_pct}% margin, sell bundles of 10 or 100 tasks because per-task pricing invites churn at this cost base`;
    }
    return { ok: true, result: {
      token_cost_usd: r4(tokenCost),
      api_cost_usd: r4(apiCost),
      cost_per_attempt_usd: costPerAttempt,
      expected_attempts_per_task: expectedAttempts,
      cost_per_delivered_task_usd: costPerDelivered,
      price_for_target_margin_usd: price,
      target_margin_pct: v.target_margin_pct,
      margin_per_delivered_task_usd: r4(price - costPerDelivered),
      monthly_cost_1000_tasks: Math.round(costPerDelivered * 1000 * 100) / 100,
      money_note: `$${costPerAttempt}/attempt x ${expectedAttempts} attempts = $${costPerDelivered} per delivered task; charge $${price} for ${v.target_margin_pct}% margin`,
      headline: `one delivered agent task costs $${costPerDelivered} (tokens $${r4(tokenCost)}, APIs $${r4(apiCost)}, ${v.success_rate_pct}% success): price it at $${price} or more to hold ${v.target_margin_pct}% margin, under that every task quietly loses money`,
      action: lever,
    } };
  },
};
