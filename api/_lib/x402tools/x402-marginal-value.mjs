// x402-marginal-value: the x402 co-author's second problem. With an API key an
// agent spams retries because it never sees a price; with 402 the price sits in
// context and the agent must reason about marginal cost before paying. This
// grades ONE buy decision: given the task's value, the tool's price and the
// agent's remaining budget, should it call? Verdicts: call / thin /
// skip_price / over_budget. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function marginalCall({ task_value_usd, price_usd, budget_remaining_usd, expected_success_pct = 90, calls_planned = 1 } = {}) {
  const value = Number(task_value_usd);
  const price = Number(price_usd);
  const budget = Number(budget_remaining_usd);
  const pct = Number(expected_success_pct);
  const calls = Number(calls_planned) || 1;

  const total_cost = price * calls;
  const ev = value * (pct / 100);
  const margin_ratio = total_cost > 0 ? ev / total_cost : 0;

  let verdict;
  if (total_cost > budget) verdict = "over_budget";
  else if (price > value || ev < total_cost) verdict = "skip_price";
  else if (ev >= 10 * total_cost) verdict = "call";
  else verdict = "thin";

  const evR = Math.round(ev * 10000) / 10000;
  const costR = Math.round(total_cost * 10000) / 10000;
  const marginR = Math.round(margin_ratio * 10) / 10;
  return { verdict, expected_value_usd: evR, total_cost_usd: costR, margin_ratio: marginR };
}

export function marginalCallCopy(v, r) {
  const copy = {
    call: {
      money_note: "marginal value: expected value clears 10x the marginal cost and fits the remaining budget - this call is a bargain, not a gamble",
      headline: `call: expected value $${r.expected_value_usd} against a cost of $${r.total_cost_usd} (${r.margin_ratio}x) - buy the call`,
      action: "make the call now; log the verdict and the cost so the budget ledger stays honest for the next buy decision",
    },
    thin: {
      money_note: "marginal value: expected value covers the cost but the margin is under 10x - defensible, not a bargain",
      headline: `thin: expected value $${r.expected_value_usd} against a cost of $${r.total_cost_usd} (${r.margin_ratio}x) - the margin does not buy the risk`,
      action: "buy only if no cheaper substitute exists; otherwise skip this call and revisit after the price or odds move",
    },
    skip_price: {
      money_note: "marginal value: the price meets or beats the task's value, or the expected value cannot cover the cost - the math says no",
      headline: `skip_price: expected value $${r.expected_value_usd} cannot justify a cost of $${r.total_cost_usd} at this price - do not buy`,
      action: "skip the call; renegotiate the price, raise the success odds, or find a task whose value clears the cost",
    },
    over_budget: {
      money_note: "marginal value: the calls cost more than the remaining budget regardless of the margin - the wallet answers before the math does",
      headline: `over_budget: cost $${r.total_cost_usd} exceeds the $${v.budget_remaining_usd} remaining - the buy fails on budget, not on value`,
      action: "cut calls_planned or raise budget_remaining_usd before buying; do not spend past the remaining budget",
    },
  };
  return copy[r.verdict];
}

export function buildMarginalValue(v) {
  const r = marginalCall(v);
  const copy = marginalCallCopy(v, r);
  const proof_lines = [
    `- task value: $${v.task_value_usd}`,
    `- price per call: $${v.price_usd}`,
    `- calls planned: ${v.calls_planned ?? 1}`,
    `- total cost: $${r.total_cost_usd}`,
    `- expected success: ${v.expected_success_pct ?? 90}%`,
    `- expected value: $${r.expected_value_usd}`,
    `- margin ratio: ${r.margin_ratio}x`,
    `- budget remaining: $${v.budget_remaining_usd}`,
  ];
  return {
    verdict: r.verdict,
    expected_value_usd: r.expected_value_usd,
    total_cost_usd: r.total_cost_usd,
    margin_ratio: r.margin_ratio,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    proof_lines,
  };
}

// --- tool object ---

export const marginalValueTool = {
  slug: "x402-marginal-value",
  path: "/api/x402/x402-marginal-value",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Marginal Value Desk",
  tags: ["agent-tools", "reasoning", "budgeting", "x402"],
  description:
    "x402 marginal value calculator: With an API key an agent spams retries because it never sees a price; with 402 the price is in context and it must reason about marginal cost. x402-marginal-value grades ONE buy decision from task value, price, remaining budget and success odds. Verdicts: call, thin, skip_price, over_budget. Pure math, no account. $0.002 on Base. Params: task_value_usd= (required), price_usd=, budget_remaining_usd=, expected_success_pct=, calls_planned=.",
  params: {
    task_value_usd: { description: "value of completing the task in USD, required, > 0" },
    price_usd: { description: "price of one call in USD, required, > 0" },
    budget_remaining_usd: { description: "agent budget still available in USD, required, >= 0" },
    expected_success_pct: { description: "chance the call succeeds, 1-100, default 90" },
    calls_planned: { description: "number of calls planned, integer >= 1, default 1" },
  },
  required: ["task_value_usd", "price_usd", "budget_remaining_usd"],
  exampleQuery: {
    task_value_usd: "120",
    price_usd: "0.005",
    budget_remaining_usd: "2.50",
    expected_success_pct: "85",
    calls_planned: "3",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      expected_value_usd: { type: "number" },
      total_cost_usd: { type: "number" },
      margin_ratio: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" }, "proof_lines": { "type": "array" } },
    required: ["verdict", "expected_value_usd", "total_cost_usd", "margin_ratio", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "call",
      "expected_value_usd": 102,
      "total_cost_usd": 0.015,
      "margin_ratio": 6800,
      "money_note": "marginal value: expected value clears 10x the marginal cost and fits the remaining budget - this call is a bargain, not a gamble",
      "headline": "call: expected value $102 against a cost of $0.015 (6800x) - buy the call",
      "action": "make the call now; log the verdict and the cost so the budget ledger stays honest for the next buy decision",
      "proof_lines": [
        "- task value: $120",
        "- price per call: $0.005",
        "- calls planned: 3",
        "- total cost: $0.015",
        "- expected success: 85%",
        "- expected value: $102",
        "- margin ratio: 6800x",
        "- budget remaining: $2.5"
      ]
    },
  validate(q) {
    if (q?.task_value_usd === undefined || String(q.task_value_usd).trim() === "") return { ok: false, error: "TASK_VALUE_USD_REQUIRED" };
    const task_value_usd = Number(q.task_value_usd);
    if (!Number.isFinite(task_value_usd) || task_value_usd <= 0) return { ok: false, error: "TASK_VALUE_USD_INVALID (positive number)" };
    if (q?.price_usd === undefined || String(q.price_usd).trim() === "") return { ok: false, error: "PRICE_USD_REQUIRED" };
    const price_usd = Number(q.price_usd);
    if (!Number.isFinite(price_usd) || price_usd <= 0) return { ok: false, error: "PRICE_USD_INVALID (positive number)" };
    if (q?.budget_remaining_usd === undefined || String(q.budget_remaining_usd).trim() === "") return { ok: false, error: "BUDGET_REMAINING_USD_REQUIRED" };
    const budget_remaining_usd = Number(q.budget_remaining_usd);
    if (!Number.isFinite(budget_remaining_usd) || budget_remaining_usd < 0) return { ok: false, error: "BUDGET_REMAINING_USD_INVALID (non-negative number)" };
    let expected_success_pct = 90;
    if (q.expected_success_pct !== undefined && q.expected_success_pct !== "") {
      expected_success_pct = Number(q.expected_success_pct);
      if (!Number.isFinite(expected_success_pct) || expected_success_pct < 1 || expected_success_pct > 100) return { ok: false, error: "EXPECTED_SUCCESS_PCT_INVALID (number 1-100)" };
    }
    let calls_planned = 1;
    if (q.calls_planned !== undefined && q.calls_planned !== "") {
      calls_planned = Number(q.calls_planned);
      if (!Number.isInteger(calls_planned) || calls_planned < 1) return { ok: false, error: "CALLS_PLANNED_INVALID (integer >= 1)" };
    }
    return { ok: true, value: { task_value_usd, price_usd, budget_remaining_usd, expected_success_pct, calls_planned } };
  },
  async run(v) {
    return buildMarginalValue(v);
  },
};

export default marginalValueTool;
