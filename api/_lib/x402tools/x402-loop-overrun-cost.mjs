// x402-loop-overrun-cost: the runaway loop tax. An agent without a
// per-task call cap keeps issuing calls after the job is done, and a
// loop that runs 3x over budget burns 3x the bill for the same result.
// This tool prices budgeted spend, actual spend at the overrun factor,
// the overrun bill, and verdicts: factor over 2 so add a hard call cap,
// 1.2 to 2 so add a duplicate-result guard, or at or under 1.2 so the
// loop is disciplined. Offline arithmetic. Send calls_needed=,
// overrun_factor=, tokens_in=, tokens_out=, price_in_per_M=,
// price_out_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-loop-overrun-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const loopOverrunTool = {
  slug: "x402-loop-overrun-cost",
  path: "/api/x402/x402-loop-overrun-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Loop Overrun Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Runaway loop tax: an agent without a per-task call cap keeps issuing calls after the job is done, and a loop that runs 3x over budget burns 3x the bill for the same result. 2 to 2 so add a duplicate-result guard, or at or under 1.2 so the loop is disciplined. Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_needed=, overrun_factor=, tokens_in=, tokens_out=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-loop-overrun-cost-preview.",
  params: {
    calls_needed: { description: "calls the task actually needs, whole number" },
    overrun_factor: { description: "how many times the loop actually ran versus needed, like 1, 1.5, 3" },
    tokens_in: { description: "input tokens per call" },
    tokens_out: { description: "output tokens per call" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["calls_needed", "overrun_factor", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { calls_needed: "200", overrun_factor: "3", tokens_in: "4000", tokens_out: "500", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { overrun_bill_usd: { type: "number" }, "budget_usd": { "type": "number" }, "actual_spend_usd": { "type": "number" }, "overrun_pct": { "type": "number" }, "cost_per_call_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "budget_usd": 3.9,
      "actual_spend_usd": 11.7,
      "overrun_bill_usd": 7.8,
      "overrun_pct": 200,
      "cost_per_call_usd": 0.0195,
      "money_note": "3x of 200 calls = $7.8 wasted on top of the $3.9 budget ($0.0195 per call)",
      "headline": "add a hard call cap: the loop ran 3x over the 200 calls the task needed, burning $7.8 on top of a $3.9 budget for the same result",
      "action": "cap the task at 200 calls in code and fail loud instead of looping: this task class then costs $3.9 flat, and every 10 tasks save $78/run"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_needed", "overrun_factor", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_needed) || out.calls_needed < 1) return { ok: false, error: "calls_needed_invalid" };
    if (out.overrun_factor <= 0) return { ok: false, error: "overrun_factor_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const K = (v.tokens_in * v.price_in_per_M + v.tokens_out * v.price_out_per_M) / 1e6;
    const budget = v.calls_needed * K;
    const actual = budget * v.overrun_factor;
    const bill = actual - budget;
    const perCall = r4(K);
    let headline, action;
    if (v.overrun_factor > 2) {
      headline = `add a hard call cap: the loop ran ${v.overrun_factor}x over the ${v.calls_needed} calls the task needed, burning $${r2(bill)} on top of a $${r2(budget)} budget for the same result`;
      action = `cap the task at ${v.calls_needed} calls in code and fail loud instead of looping: this task class then costs $${r2(budget)} flat, and every 10 tasks save $${r2(bill * 10)}/run`;
    } else if (v.overrun_factor > 1.2) {
      headline = `add a duplicate-result guard: the loop ran ${v.overrun_factor}x over budget for $${r2(bill)} extra, the pattern of small overruns points at calls that repeat work already done`;
      action = `skip a call when its inputs match a result already in hand (or cache last result) and the factor drops toward 1: at ${v.calls_needed} calls per task that is $${r2(bill)} back per task`;
    } else {
      headline = `loop is disciplined: ${v.overrun_factor}x of budget is $${r2(bill)} of overrun on a $${r2(budget)} task, normal variance`;
      action = `no cap needed; if tasks start landing past ${Math.ceil(v.overrun_factor * 1.5 * 100) / 100}x, come back and price a hard cap`;
    }
    return { ok: true, result: {
      budget_usd: r2(budget),
      actual_spend_usd: r2(actual),
      overrun_bill_usd: r2(bill),
      overrun_pct: cleanPct(v.overrun_factor),
      cost_per_call_usd: perCall,
      money_note: `${v.overrun_factor}x of ${v.calls_needed} calls = $${r2(bill)} wasted on top of the $${r2(budget)} budget ($${perCall} per call)`,
      headline,
      action,
    } };
  },
};
function cleanPct(f) { return Math.round((f - 1) * 1000) / 10; }
