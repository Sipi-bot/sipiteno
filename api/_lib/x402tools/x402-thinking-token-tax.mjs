// x402-thinking-token-tax: the reasoning token tax. Reasoning tokens
// bill at output rate. An agent on auto effort burns 60 percent of its
// 1200 output tokens as reasoning on every one of 2000 calls that a
// brief-effort setting handles fine: $4.32 a month billed for
// thinking nobody asked for, and trimming effort cuts the whole
// output bill from $7.20 to $3.74. This tool prices the auto-effort
// month, the trimmed month, savings, and verdicts: reasoning share
// past 50 percent so trim effort or turn it off for routine tasks,
// 20 to 50 so enable it only on flagged hard tasks, or under 20
// percent so the quality gain is worth the tokens. Offline
// arithmetic. Send calls_per_month=, output_tokens_per_call=,
// reasoning_share_pct=, trim_reduction_pct=, price_out_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-thinking-token-tax-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const thinkingTokenTool = {
  slug: "x402-thinking-token-tax",
  path: "/api/x402/x402-thinking-token-tax",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Thinking Token Tax",
  tags: ["apis", "economics", "ai-agents"],
  description: "Thinking token tax: reasoning tokens bill at output rate, so an agent on auto effort burning 60 percent of 1200 output tokens as hidden thinking on 2000 simple calls pays $4.32/mo and trimming effort cuts the month from $7.20 to $3.74. Prices both months, savings, verdicts: reasoning share past 50 percent so trim effort on routine calls, 20 to 50 so enable reasoning only on hard tasks, under 20 so keep it. $0.002 USDC on Base. Preview at /api/x402/x402-thinking-token-tax-preview.",
  params: {
    calls_per_month: { description: "model calls per month, whole number" },
    output_tokens_per_call: { description: "billed output tokens per call including reasoning, whole number" },
    reasoning_share_pct: { description: "share of output tokens spent on hidden reasoning on simple calls, percent" },
    trim_reduction_pct: { description: "reasoning-token reduction from trimmed effort or a brief setting, percent" },
    price_out_per_M: { description: "output token price per 1M tokens, USD" },
  },
  required: ["calls_per_month", "output_tokens_per_call", "reasoning_share_pct", "trim_reduction_pct", "price_out_per_M"],
  exampleQuery: { calls_per_month: "2000", output_tokens_per_call: "1200", reasoning_share_pct: "60", trim_reduction_pct: "80", price_out_per_M: "3" },
  outputSchema: { type: "object", properties: { auto_month_usd: { type: "number" }, "thinking_month_usd": { "type": "number" }, "trimmed_month_usd": { "type": "number" }, "savings_trim_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "thinking_per_call_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "auto_month_usd": 7.2,
      "thinking_month_usd": 4.32,
      "trimmed_month_usd": 3.744,
      "savings_trim_usd": 3.456,
      "savings_share_pct": 48,
      "thinking_per_call_usd": 0.0022,
      "money_note": "2000 calls x 1200 out tokens = $7.2/mo; reasoning 60% = $4.32, trim -80% = $3.744 (48% saved)",
      "headline": "trim effort on routine calls: reasoning is 60% of output tokens, billing $4.32/mo of thinking on tasks that do not need it",
      "action": "set effort to brief or off for routine calls and keep full reasoning for flagged hard ones: the month drops to $3.744 and saves $3.456 (48% of the output bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "output_tokens_per_call", "reasoning_share_pct", "trim_reduction_pct", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (out.reasoning_share_pct > 100) return { ok: false, error: "reasoning_share_pct_invalid" };
    if (out.trim_reduction_pct > 100) return { ok: false, error: "trim_reduction_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const perCallOutUsd = v.output_tokens_per_call * (v.price_out_per_M / 1e6);
    const autoMonth = v.calls_per_month * v.output_tokens_per_call * (v.price_out_per_M / 1e6);
    const thinkMonth = v.calls_per_month * v.output_tokens_per_call * (v.reasoning_share_pct / 100) * (v.price_out_per_M / 1e6);
    const trimmedMonth = v.calls_per_month * v.output_tokens_per_call * (1 - (v.reasoning_share_pct / 100) * (v.trim_reduction_pct / 100)) * (v.price_out_per_M / 1e6);
    const savings = Math.max(0, r4(autoMonth - trimmedMonth));
    const share = autoMonth > 0 ? Math.round(((autoMonth - trimmedMonth) / autoMonth) * 1000) / 10 : 0;
    const thinkPerCall = v.output_tokens_per_call * (v.reasoning_share_pct / 100) * (v.price_out_per_M / 1e6);
    let headline, action;
    if (v.reasoning_share_pct > 50) {
      headline = `trim effort on routine calls: reasoning is ${v.reasoning_share_pct}% of output tokens, billing $${r4(thinkMonth)}/mo of thinking on tasks that do not need it`;
      action = `set effort to brief or off for routine calls and keep full reasoning for flagged hard ones: the month drops to $${r4(trimmedMonth)} and saves $${savings} (${share}% of the output bill)`;
    } else if (v.reasoning_share_pct >= 20) {
      headline = `flag hard tasks only: reasoning costs $${r4(thinkPerCall)} per call (${v.reasoning_share_pct}% of output), a task flag is cheaper than a blanket setting`;
      action = `enable extended reasoning only on marked hard tasks: savings $${savings}/mo while simple calls keep the fast path`;
    } else {
      headline = `keep reasoning on: it burns only $${r4(thinkMonth)}/mo (${v.reasoning_share_pct}% of output tokens) across ${v.calls_per_month} calls, under the threshold that pays for effort routing`;
      action = `no change needed; revisit when call volume multiplies, each reasoning point trimmed on this volume is worth $${r4(v.calls_per_month * v.output_tokens_per_call * 0.01 * (v.price_out_per_M / 1e6))}/mo`;
    }
    return { ok: true, result: {
      auto_month_usd: r4(autoMonth),
      thinking_month_usd: r4(thinkMonth),
      trimmed_month_usd: r4(trimmedMonth),
      savings_trim_usd: savings,
      savings_share_pct: share,
      thinking_per_call_usd: r4(thinkPerCall),
      money_note: `${v.calls_per_month} calls x ${v.output_tokens_per_call} out tokens = $${r4(autoMonth)}/mo; reasoning ${v.reasoning_share_pct}% = $${r4(thinkMonth)}, trim -${v.trim_reduction_pct}% = $${r4(trimmedMonth)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
