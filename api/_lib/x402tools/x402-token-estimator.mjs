// x402-token-estimator: agents send prompts to paid LLMs
// without checking the bill first. Estimate tokens and cost
// from text length, character counts per model family.
// Offline arithmetic. Send chars= (characters of text),
// model= (gpt-4o | gpt-5 | claude | gemini | sonnet, default
// gpt-4o), input_cost_m= (per million input tokens, optional),
// output_chars= (expected reply length, optional).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-token-estimator-preview.

const CHARS_PER_TOKEN = { "gpt-4o": 4, "gpt-5": 3.7, claude: 3.8, gemini: 4.0, sonnet: 3.8 };
export const tokenEstimatorTool = {
  slug: "x402-token-estimator",
  path: "/api/x402/x402-token-estimator",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Token Estimator",
  tags: ["agents", "llm", "cost"],
  description:
    "Token and cost estimator for paid LLM calls: converts your prompt length into estimated tokens and dollars before you send it, with a per-request and per-1k-requests bill. Offline arithmetic. Send chars=, model=. $0.002 USDC on Base. Preview at /api/x402/x402-token-estimator-preview.",
  params: {
    chars: { description: "characters of input text" },
    model: { description: "gpt-4o | gpt-5 | claude | gemini | sonnet" },
    input_cost_m: { description: "input cost per million tokens, default 2.5" },
    output_chars: { description: "expected output characters, default same as input" },
  },
  required: ["chars"],
  exampleQuery: { chars: "12000", model: "gpt-4o", input_cost_m: "2.5" },
  outputSchema: { type: "object", properties: { est_input_tokens: { type: "number" }, "model": { "type": "string" }, "chars_per_token": { "type": "number" }, "est_output_tokens": { "type": "number" }, "est_cost_usd": { "type": "number" }, "est_cost_per_1k_calls": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "model": "gpt-4o",
      "chars_per_token": 4,
      "est_input_tokens": 3000,
      "est_output_tokens": 3000,
      "est_cost_usd": 0.03,
      "est_cost_per_1k_calls": 30,
      "money_note": "about 3000 in + 3000 out tokens at 4 chars/token, roughly $0.03 per call, $30 per 1000 calls",
      "action": "cut the prompt below the cap or batch calls: every 4000 tokens of dead context is a full cent burned at $2.5/M"
    },
  validate(q) {
    if (q?.chars === undefined) return { ok: false, error: "chars_required" };
    const chars = Number(q.chars);
    if (!Number.isFinite(chars) || chars < 0) return { ok: false, error: "chars_invalid" };
    const model = String(q?.model || "gpt-4o").toLowerCase();
    if (!(model in CHARS_PER_TOKEN)) return { ok: false, error: "model_unknown", known: Object.keys(CHARS_PER_TOKEN) };
    return { ok: true, value: {
      chars,
      model,
      cpt: CHARS_PER_TOKEN[model],
      input_cost_m: Math.max(0, Number(q?.input_cost_m) || 2.5),
      output_chars: Math.max(0, Number(q?.output_chars) || chars),
    } };
  },
  async run(v) {
    const chars = Number(v.chars);
    const model = String(v.model || "gpt-4o").toLowerCase();
    const cpt = v.cpt !== undefined && Number.isFinite(Number(v.cpt)) ? Number(v.cpt) : (CHARS_PER_TOKEN[model] ?? 4);
    const input_cost_m = v.input_cost_m !== undefined && v.input_cost_m !== "" ? Math.max(0, Number(v.input_cost_m)) : 2.5;
    const output_chars = v.output_chars !== undefined && v.output_chars !== "" ? Math.max(0, Number(v.output_chars)) : chars;
    const in_tok = Math.ceil(chars / cpt);
    const out_tok = Math.ceil(output_chars / cpt);
    const cost = Math.round(((in_tok * input_cost_m + out_tok * input_cost_m * 3) / 1e6) * 100000) / 100000;
    return { ok: true, result: {
      model,
      chars_per_token: cpt,
      est_input_tokens: in_tok,
      est_output_tokens: out_tok,
      est_cost_usd: cost,
      est_cost_per_1k_calls: Math.round(cost * 1000 * 100) / 100,
      money_note: `about ${in_tok} in + ${out_tok} out tokens at ${cpt} chars/token, roughly $${cost} per call, $${Math.round(cost * 1000)} per 1000 calls`,
      action: "cut the prompt below the cap or batch calls: every 4000 tokens of dead context is a full cent burned at $2.5/M",
    } };
  },
};
