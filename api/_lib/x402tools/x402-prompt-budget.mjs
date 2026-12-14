// x402-prompt-budget: know what a prompt will cost before you
// spend on inference. Agent loops fire thousands of LLM calls;
// blowing a context window or a budget mid-run wastes paid calls.
// This tool estimates token counts from prompt text (4-chars-per-
// token heuristic, plus a word-based check), tells you whether the
// prompt fits a given context window, and prices the call from
// per-million-token rates. Pure arithmetic, offline, nothing
// stored. Send text=<prompt text> (URL-encoded, max 200000
// chars), window= context tokens (default 128000), price_in= USD
// per 1M input tokens (default 3), price_out= USD per 1M output
// tokens (default 15), expected_out= expected output tokens
// (default 1000). $0.003 USDC on Base.
// Preview at /api/x402/x402-prompt-budget-preview.

const heuristicTokens = (t) => Math.ceil(t.length / 4);
const wordTokens = (t) => Math.ceil(t.split(/\s+/).filter(Boolean).length * 1.35);

export const promptBudgetTool = {
  slug: "x402-prompt-budget",
  path: "/api/x402/x402-prompt-budget",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Prompt Budget",
  tags: ["llm", "cost", "budget"],
  description:
    "Know what a prompt will cost BEFORE you spend on inference: estimates token counts from prompt text, checks it fits a context window, and prices the call from per-million-token rates (input + expected output). Offline arithmetic, nothing stored. Send text= (URL-encoded, max 200000), window= tokens, price_in=, price_out=, expected_out=. $0.003 USDC on Base. Preview at /api/x402/x402-prompt-budget-preview.",
  params: {
    text: { description: "prompt text" },
    window: { description: "context window tokens, default 128000" },
    price_in: { description: "USD per 1M input tokens, default 3" },
    price_out: { description: "USD per 1M output tokens, default 15" },
    expected_out: { description: "expected output tokens, default 1000" },
  },
  required: ["text"],
  exampleQuery: { text: "Summarize this document for a busy founder", window: "128000", price_in: "3", price_out: "15", expected_out: "1000" },
  outputSchema: { type: "object", properties: { fits: { type: "boolean" }, est_cost_usd: { type: "number" }, "tokens_est": { "type": "number" }, "tokens_range": { "type": "array" }, "window": { "type": "number" }, "output_planned": { "type": "number" }, "margin_tokens": { "type": "number" }, "cost_breakdown": { "type": "object" }, "cost_per_1000_calls_usd": { "type": "number" }, "fits_note": { "type": "string" }, "price_note": { "type": "string" }, "char_count": { "type": "number" } }, required: ["fits"] },
  outputExample: {
      "fits": true,
      "tokens_est": 11,
      "tokens_range": [
        10,
        11
      ],
      "window": 128000,
      "output_planned": 1000,
      "margin_tokens": 126989,
      "est_cost_usd": 0.015033,
      "cost_breakdown": {
        "input": 0.000033,
        "output": 0.015
      },
      "cost_per_1000_calls_usd": 15.03,
      "fits_note": "fits with 126989 token(s) to spare",
      "price_note": "$3/1M in, $15/1M out; heuristics are approximate (no tokenizer), treat +-15%",
      "char_count": 42
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "text_required_prompt_text" };
    if (text.length > 200000) return { ok: false, error: "text_too_long_max_200000" };
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    return { ok: true, value: {
      text,
      window: num(q?.window, 128000, 1, 10000000),
      price_in: num(q?.price_in, 3, 0, 1000),
      price_out: num(q?.price_out, 15, 0, 1000),
      expected_out: num(q?.expected_out, 1000, 0, 1000000),
    } };
  },
  async run(v) {
    const tokHi = heuristicTokens(v.text);
    const tokLo = wordTokens(v.text);
    const tokens_est = Math.round((tokHi + tokLo) / 2);
    const fits = tokens_est + v.expected_out <= v.window;
    const margin = v.window - tokens_est - v.expected_out;
    const cost_in = (tokens_est / 1e6) * v.price_in;
    const cost_out = (v.expected_out / 1e6) * v.price_out;
    const est_cost_usd = Math.round((cost_in + cost_out) * 1e6) / 1e6;
    const per1000 = Math.round(est_cost_usd * 1000 * 100) / 100;
    return { ok: true, result: {
      fits,
      tokens_est,
      tokens_range: [tokLo, tokHi],
      window: v.window,
      output_planned: v.expected_out,
      margin_tokens: margin,
      est_cost_usd,
      cost_breakdown: { input: Math.round(cost_in * 1e6) / 1e6, output: Math.round(cost_out * 1e6) / 1e6 },
      cost_per_1000_calls_usd: per1000,
      fits_note: fits ? `fits with ${margin} token(s) to spare` : `over by ${-margin} token(s): shrink the prompt, raise window, or cut expected_out`,
      price_note: `$${v.price_in}/1M in, $${v.price_out}/1M out; heuristics are approximate (no tokenizer), treat +-15%`,
      char_count: v.text.length,
    } };
  },
};
