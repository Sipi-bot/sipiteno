// x402-fanout-cost: parallel agent fanout tax. When an agent spawns N
// subagents, every one carries the same context, so input is billed N
// times per step; sequential work in one context reads each result once.
// Nobody prices the duplication. This tool prices fanout vs sequential
// per step, the duplication premium percent, and verdicts: premium over
// 50 percent so batch the tasks into one prompt, 0 to 50 percent so
// parallelism is acceptable, or negative so fanout is cheaper and keep
// it. Offline arithmetic. Send subagents=, context_tokens=,
// output_tokens_per_sub=, price_in_per_M=, price_out_per_M=. $0.002
// USDC on Base. Preview at /api/x402/x402-fanout-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const fanoutCostTool = {
  slug: "x402-fanout-cost",
  path: "/api/x402/x402-fanout-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Fanout Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Parallel agent fanout tax: when an agent spawns N subagents, each carries the same context, so input is billed N times per step while sequential work reads each result once. Offline arithmetic, JSON, no API key, free preview endpoint. Send subagents=, context_tokens=, output_tokens_per_sub=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-fanout-cost-preview.",
  params: {
    subagents: { description: "parallel subagents per fanout step, whole number, 2 or more" },
    context_tokens: { description: "shared context tokens each subagent receives" },
    output_tokens_per_sub: { description: "output tokens each subagent produces" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["subagents", "context_tokens", "output_tokens_per_sub", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { subagents: "5", context_tokens: "8000", output_tokens_per_sub: "500", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { fanout_cost_usd: { type: "number" }, "sequential_cost_usd": { "type": "number" }, "dup_input_cost_usd": { "type": "number" }, "premium_pct": { "type": "number" }, "fanout_premium_usd": { "type": "number" }, "fanout_premium_100_steps_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "fanout_cost_usd": 0.1575,
      "sequential_cost_usd": 0.069,
      "dup_input_cost_usd": 0.12,
      "premium_pct": 128.3,
      "fanout_premium_usd": 0.0885,
      "fanout_premium_100_steps_usd": 8.85,
      "money_note": "5 subagents x 8000 ctx tokens duplicate $0.12 of input per step; premium 128.3% vs sequential",
      "headline": "batch the fanout: 5 subagents each re-reading 8000 tokens of context cost $0.1575 per step vs $0.069 sequential, a 128.3% duplication premium, of which $0.12 is pure repeated input",
      "action": "ship one prompt with all 5 tasks listed (or ship each subagent only its slice of context, not the full session) and pay $0.0885 per step less; at 100 steps that is $8.85/mo"
    },
  validate(q) {
    const out = {};
    for (const k of ["subagents", "context_tokens", "output_tokens_per_sub", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.subagents) || out.subagents < 2) return { ok: false, error: "subagents_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6, pout = v.price_out_per_M / 1e6;
    const n = v.subagents, ctx = v.context_tokens, out = v.output_tokens_per_sub;
    const fanout = n * (ctx * pin + out * pout);
    const seq = (ctx + n * out) * pin + n * out * pout;
    const premiumPct = seq > 0 ? Math.round(((fanout - seq) / seq) * 1000) / 10 : 0;
    const dupInput = r4(n * ctx * pin);
    let headline, action;
    if (premiumPct > 50) {
      headline = `batch the fanout: ${n} subagents each re-reading ${ctx} tokens of context cost $${r4(fanout)} per step vs $${r4(seq)} sequential, a ${premiumPct}% duplication premium, of which $${dupInput} is pure repeated input`;
      action = `ship one prompt with all ${n} tasks listed (or ship each subagent only its slice of context, not the full session) and pay $${r4(fanout - seq)} per step less; at 100 steps that is $${r2((fanout - seq) * 100)}/mo`;
    } else if (premiumPct >= 0) {
      headline = `parallelism is acceptable: ${n} subagents cost $${r4(fanout)} per step vs $${r4(seq)} sequential, only a ${premiumPct}% premium, and wall-clock savings usually beat it`;
      action = `keep the fanout, but cap subagent output tokens: outputs re-read later are the part of this bill that grows with every following turn`;
    } else {
      headline = `fanout is cheaper: heavy outputs (${out} tokens each) make sequential work re-read $${r4(seq)} while fanout pays $${r4(fanout)} once, a ${Math.abs(premiumPct)}% saving`;
      action = `keep the fanout and consider raising it: results land in context once instead of being re-billed through later turns`;
    }
    return { ok: true, result: {
      fanout_cost_usd: r4(fanout),
      sequential_cost_usd: r4(seq),
      dup_input_cost_usd: dupInput,
      premium_pct: premiumPct,
      fanout_premium_usd: r4(fanout - seq),
      fanout_premium_100_steps_usd: r2((fanout - seq) * 100),
      money_note: `${n} subagents x ${ctx} ctx tokens duplicate $${dupInput} of input per step; premium ${premiumPct}% vs sequential`,
      headline,
      action,
    } };
  },
};
