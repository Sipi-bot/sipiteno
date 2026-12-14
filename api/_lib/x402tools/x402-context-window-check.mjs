// x402-context-window-check: agents stuff prompts past the
// model's context window, get silently truncated, and pay to
// rerun. Check fit and cost before you send. Offline
// arithmetic. Send chars= (characters of the prompt), model=
// (gpt-4o 128k | gpt-5 200k | claude 200k | sonnet 200k |
// gemini 1m), max_output_chars= (expected reply length,
// default 4000).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-context-window-check-preview.

const WINDOWS = {
  "gpt-4o": { tok: 128000, cpt: 4 },
  "gpt-5": { tok: 200000, cpt: 3.7 },
  claude: { tok: 200000, cpt: 3.8 },
  sonnet: { tok: 200000, cpt: 3.8 },
  gemini: { tok: 1000000, cpt: 4.0 },
};
export const contextWindowCheckTool = {
  slug: "x402-context-window-check",
  path: "/api/x402/x402-context-window-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Context Window Check",
  tags: ["agents", "llm", "cost"],
  description:
    "Context-window fit check for paid LLM calls: tells you if your prompt plus the expected reply fits the model's window, how much headroom is left, and what a rerun costs if it overflows. Offline arithmetic. Send chars=, model=. $0.002 USDC on Base. Preview at /api/x402/x402-context-window-check-preview.",
  params: {
    chars: { description: "characters of prompt text" },
    model: { description: "gpt-4o | gpt-5 | claude | sonnet | gemini" },
    max_output_chars: { description: "expected reply characters, default 4000" },
  },
  required: ["chars"],
  exampleQuery: { chars: "400000", model: "gpt-4o" },
  outputSchema: { type: "object", properties: { fits: { type: "boolean" }, "model": { "type": "string" }, "window_tokens": { "type": "number" }, "est_tokens_needed": { "type": "number" }, "headroom_tokens": { "type": "number" }, "overflow_rerun_cost_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "model": "gpt-4o",
      "window_tokens": 128000,
      "est_tokens_needed": 101000,
      "headroom_tokens": 27000,
      "fits": true,
      "overflow_rerun_cost_usd": 0,
      "money_note": "fits with 27000 tokens of headroom, no rerun bill",
      "action": "send it, but watch headroom above 90%: truncation is silent, the model never warns"
    },
  validate(q) {
    if (q?.chars === undefined) return { ok: false, error: "chars_required" };
    const chars = Number(q.chars);
    if (!Number.isFinite(chars) || chars < 0) return { ok: false, error: "chars_invalid" };
    const model = String(q?.model || "gpt-4o").toLowerCase();
    if (!(model in WINDOWS)) return { ok: false, error: "model_unknown", known: Object.keys(WINDOWS) };
    return { ok: true, value: {
      chars,
      model,
      w: WINDOWS[model],
      out_chars: Math.max(0, Number(q?.max_output_chars) || 4000),
    } };
  },
  async run(v) {
    const need_tok = Math.ceil((v.chars + v.out_chars) / v.w.cpt);
    const headroom = v.w.tok - need_tok;
    const fits = headroom >= 0;
    const rerun_cost = Math.round((need_tok / 1e6) * 2.5 * 100000) / 100000;
    return { ok: true, result: {
      model: v.model,
      window_tokens: v.w.tok,
      est_tokens_needed: need_tok,
      headroom_tokens: headroom,
      fits,
      overflow_rerun_cost_usd: fits ? 0 : rerun_cost,
      money_note: fits
        ? `fits with ${headroom} tokens of headroom, no rerun bill`
        : `overflows by ${-headroom} tokens: the reply gets silently truncated and a rerun costs about $${rerun_cost}`,
      action: fits
        ? "send it, but watch headroom above 90%: truncation is silent, the model never warns"
        : `split the prompt into ${Math.ceil(need_tok / (v.w.tok * 0.9))} chunks under 90% of the window, or switch to a bigger window`,
    } };
  },
};
