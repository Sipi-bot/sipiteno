// x402-tool-response-cost: the sticker price of a tool call is the
// cheapest part of it. In an agent loop a tool response is injected into
// the context window, and LLM APIs re-bill the whole context on every
// later turn, so a chatty 2000-token JSON response on a 20-turn session
// costs 60x its $0.002 sticker before the next call happens. Nobody in
// the niche prices this tax. This tool prices the sticker-only view,
// prices the true cost with the context tax, and prices a trimmed
// response, then returns the tax ratio, savings per month and year, and
// verdicts: the response dies with the call (no tax), the tax is 10x or
// more of the sticker (trim the response or drop the tool), trim now at
// this reduction, or keep as is. Offline arithmetic. Send
// calls_per_month=, tool_price=, response_tokens=, turns_after=,
// price_in_per_M=, response_reduction_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-tool-response-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const toolResponseCostTool = {
  slug: "x402-tool-response-cost",
  path: "/api/x402/x402-tool-response-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Tool Response Cost",
  tags: ["apis", "economics", "agent-cost"],
  description: "True cost of a tool call inside an agent loop: the sticker price plus the context tax (the response rides in the context window and is re-billed on every later LLM turn). Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_per_month=, tool_price=, response_tokens=, turns_after=, price_in_per_M=, response_reduction_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-tool-response-cost-preview.",
  params: {
    calls_per_month: { description: "tool calls per month, whole number, 1 or more" },
    tool_price: { description: "tool sticker price per call, USD (e.g. 0.002)" },
    response_tokens: { description: "tokens the tool response adds to the context window" },
    turns_after: { description: "average LLM turns after the tool call that re-bill the context, whole number, 0 or more" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    response_reduction_pct: { description: "share of the response you could cut by trimming or summarizing, percent" },
  },
  required: ["calls_per_month", "tool_price", "response_tokens", "turns_after", "price_in_per_M", "response_reduction_pct"],
  exampleQuery: { calls_per_month: "10000", tool_price: "0.002", response_tokens: "2000", turns_after: "20", price_in_per_M: "3", response_reduction_pct: "80" },
  outputSchema: { type: "object", properties: { tax_ratio: { type: "number" }, "sticker_monthly_usd": { "type": "number" }, "true_monthly_usd": { "type": "number" }, "context_tax_per_call_usd": { "type": "number" }, "true_cost_per_call_usd": { "type": "number" }, "trimmed_cost_per_call_usd": { "type": "number" }, "trimmed_monthly_usd": { "type": "number" }, "savings_monthly_usd": { "type": "number" }, "savings_annual_usd": { "type": "number" }, "savings_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "sticker_monthly_usd": 20,
      "true_monthly_usd": 1220,
      "context_tax_per_call_usd": 0.12,
      "true_cost_per_call_usd": 0.122,
      "tax_ratio": 60,
      "trimmed_cost_per_call_usd": 0.026,
      "trimmed_monthly_usd": 260,
      "savings_monthly_usd": 960,
      "savings_annual_usd": 11520,
      "savings_pct": 78.7,
      "money_note": "sticker $0.002 vs true $0.122 per call (tax 60x), trimming 80% saves $960/mo (78.7%)",
      "headline": "the context tax is 60x the sticker: a $0.002 call really costs $0.122, $1220/mo across 10000 calls, and the response (not the tool) is 98% of it",
      "action": "trim the response or drop the tool: cutting 80% of the response drops true cost to $0.026/call, saving $960/mo (78.7%) or $11520/yr; keep the fields the agent actually reads and summarize the rest"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "tool_price", "response_tokens", "turns_after", "price_in_per_M", "response_reduction_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (!Number.isInteger(out.turns_after)) return { ok: false, error: "turns_after_invalid" };
    if (out.tool_price <= 0) return { ok: false, error: "tool_price_invalid" };
    if (out.response_reduction_pct <= 0 || out.response_reduction_pct >= 100) return { ok: false, error: "response_reduction_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const calls_per_month = Math.floor(Number(v.calls_per_month));
    const stickerPerCall = Number(v.tool_price);
    const response_tokens = Number(v.response_tokens);
    const turns_after = Math.floor(Number(v.turns_after));
    const price_in_per_M = Number(v.price_in_per_M);
    const response_reduction_pct = Number(v.response_reduction_pct);
    // context tax: response tokens re-billed on each later turn
    const taxPerCall = (response_tokens * turns_after * price_in_per_M) / 1e6;
    const truePerCall = stickerPerCall + taxPerCall;
    const stickerMonthly = r2(calls_per_month * stickerPerCall);
    const trueMonthly = r2(calls_per_month * truePerCall);
    const taxRatio = taxPerCall / stickerPerCall;
    // trimmed response scenario
    const trim = response_reduction_pct / 100;
    const trimmedTokens = response_tokens * (1 - trim);
    const trimmedPerCall = stickerPerCall + (trimmedTokens * turns_after * price_in_per_M) / 1e6;
    const trimmedMonthly = r2(calls_per_month * trimmedPerCall);
    const savings = r2(trueMonthly - trimmedMonthly);
    const savingsPct = trueMonthly > 0 ? Math.round((savings / trueMonthly) * 1000) / 10 : 0;
    let headline, action;
    if (turns_after === 0) {
      headline = `sticker is the whole cost: the session ends with the call, so ${calls_per_month} calls cost exactly the sticker $${stickerMonthly}/mo and the ${response_tokens}-token response never gets re-billed`;
      action = "no trim needed, keep the response as is; the context tax only exists while later turns re-bill it";
    } else if (taxRatio >= 10) {
      headline = `the context tax is ${Math.round(taxRatio)}x the sticker: a $${stickerPerCall} call really costs $${r4(truePerCall)}, $${trueMonthly}/mo across ${calls_per_month} calls, and the response (not the tool) is ${Math.round((taxPerCall / truePerCall) * 100)}% of it`;
      action = `trim the response or drop the tool: cutting ${response_reduction_pct}% of the response drops true cost to $${r4(trimmedPerCall)}/call, saving $${savings}/mo (${savingsPct}%) or $${r2(savings * 12)}/yr; keep the fields the agent actually reads and summarize the rest`;
    } else if (savingsPct >= 10) {
      headline = `trim is worth it: true cost is $${r4(truePerCall)}/call ($${trueMonthly}/mo) and cutting ${response_reduction_pct}% of the response saves $${savings}/mo (${savingsPct}%) or $${r2(savings * 12)}/yr`;
      action = `trim to the fields the agent reads, target ${Math.round(trimmedTokens)} tokens per response, and keep the sticker price unchanged`;
    } else {
      headline = `keep as is: the context tax adds only $${r4(taxPerCall)} per call (${Math.round(taxRatio * 10) / 10}x sticker), true cost $${r4(truePerCall)}, and a ${response_reduction_pct}% trim would save just ${savingsPct}%`;
      action = "the response is already lean relative to the sticker, spend the effort elsewhere";
    }
    return { ok: true, result: {
      sticker_monthly_usd: stickerMonthly,
      true_monthly_usd: trueMonthly,
      context_tax_per_call_usd: r4(taxPerCall),
      true_cost_per_call_usd: r4(truePerCall),
      tax_ratio: Math.round(taxRatio * 100) / 100,
      trimmed_cost_per_call_usd: r4(trimmedPerCall),
      trimmed_monthly_usd: trimmedMonthly,
      savings_monthly_usd: savings,
      savings_annual_usd: r2(savings * 12),
      savings_pct: savingsPct,
      money_note: `sticker $${stickerPerCall} vs true $${r4(truePerCall)} per call (tax ${Math.round(taxRatio)}x), trimming ${response_reduction_pct}% saves $${savings}/mo (${savingsPct}%)`,
      headline,
      action,
    } };
  },
};
