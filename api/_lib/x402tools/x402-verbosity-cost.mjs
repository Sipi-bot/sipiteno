// x402-verbosity-cost: the verbosity tax. Output tokens bill 3 to 4
// times the input price, and an agent whose answers are 30 percent
// padding pays for re-explaining things the user never asked to hear
// again on every single turn. This tool prices the padded month, the
// same month with tight answers, savings, and verdicts: padding past
// 50 percent so cut the style, 20 to 50 so trim the examples, or under
// 20 percent so the voice is already tight. Offline arithmetic. Send
// turns_per_month=, avg_tokens_out=, verbose_pct=, price_out_per_M=.
// $0.002 USDC on Base. Preview at /api/x402/x402-verbosity-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const verbosityTool = {
  slug: "x402-verbosity-cost",
  path: "/api/x402/x402-verbosity-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Verbosity Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Verbosity tax: output tokens bill 3 to 4 times the input price, and an agent whose answers are 30 percent padding pays for re-explaining things the user never asked to hear again on every single turn. Offline arithmetic, JSON, no API key, free preview endpoint. Send turns_per_month=, avg_tokens_out=, verbose_pct=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-verbosity-cost-preview.",
  params: {
    turns_per_month: { description: "agent answer turns per month, whole number" },
    avg_tokens_out: { description: "output tokens per answer, average" },
    verbose_pct: { description: "share of output that is padding the user did not need, percent" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["turns_per_month", "avg_tokens_out", "verbose_pct", "price_out_per_M"],
  exampleQuery: { turns_per_month: "2000", avg_tokens_out: "600", verbose_pct: "30", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { padding_usd: { type: "number" }, "tight_month_usd": { "type": "number" }, "total_month_usd": { "type": "number" }, "savings_trim_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "padding_per_turn_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "padding_usd": 5.4,
      "tight_month_usd": 12.6,
      "total_month_usd": 18,
      "savings_trim_usd": 5.4,
      "savings_share_pct": 30,
      "padding_per_turn_usd": 0.0027,
      "money_note": "2000 turns x 600 tokens = $18/mo; 30% padding = $5.4 billable to nobody",
      "headline": "trim the examples: 30% padding across 2000 turns costs $5.4/mo at 600 tokens per answer, worth a style pass instead of a full rewrite",
      "action": "drop repeated summaries and second examples from the voice: savings $5.4/mo while the first example and the answer stay"
    },
  validate(q) {
    const out = {};
    for (const k of ["turns_per_month", "avg_tokens_out", "verbose_pct", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.turns_per_month) || out.turns_per_month < 1) return { ok: false, error: "turns_per_month_invalid" };
    if (out.verbose_pct > 100) return { ok: false, error: "verbose_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pout = v.price_out_per_M / 1e6;
    const month = v.turns_per_month * v.avg_tokens_out * pout;
    const padding = month * (v.verbose_pct / 100);
    const tight = month - padding;
    const share = v.verbose_pct;
    let headline, action;
    if (v.verbose_pct > 50) {
      headline = `cut the style: ${v.turns_per_month} turns x ${v.avg_tokens_out} tokens with ${v.verbose_pct}% padding bill $${r4(month)}/mo, half of it repeating what the user already knows`;
      action = `rewrite the voice to answer-only: the month drops to $${r4(tight)} and saves $${r4(padding)} (${share}% of the output bill) with no information lost`;
    } else if (v.verbose_pct >= 20) {
      headline = `trim the examples: ${v.verbose_pct}% padding across ${v.turns_per_month} turns costs $${r4(padding)}/mo at ${v.avg_tokens_out} tokens per answer, worth a style pass instead of a full rewrite`;
      action = `drop repeated summaries and second examples from the voice: savings $${r4(padding)}/mo while the first example and the answer stay`;
    } else {
      headline = `voice is already tight: ${v.verbose_pct}% padding costs $${r4(padding)}/mo across ${v.turns_per_month} turns, close to the floor for a readable answer`;
      action = `no change needed; revisit when turns multiply or padding grows past 20 percent, output tokens are the expensive side of the bill so padding compounds fast`;
    }
    return { ok: true, result: {
      padding_usd: r4(padding),
      tight_month_usd: r4(tight),
      total_month_usd: r4(month),
      savings_trim_usd: r4(padding),
      savings_share_pct: share,
      padding_per_turn_usd: r4(v.avg_tokens_out * (v.verbose_pct / 100) * pout),
      money_note: `${v.turns_per_month} turns x ${v.avg_tokens_out} tokens = $${r4(month)}/mo; ${v.verbose_pct}% padding = $${r4(padding)} billable to nobody`,
      headline,
      action,
    } };
  },
};
