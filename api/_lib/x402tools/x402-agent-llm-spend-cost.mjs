// x402-agent-llm-spend-cost: OpenAI/Anthropic bill analog for agentic economy -
// what does the LLM bill waste on retries and uncached prompts? Tokens x
// model price plus retry amplification, returning enable_caching / fix_retries
// / llm_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function llmSpendCost(v) {
  const input_cost_usd = round2((v.input_tokens_monthly / 1000000) * v.input_per_million_usd);
  const output_cost_usd = round2((v.output_tokens_monthly / 1000000) * v.output_per_million_usd);
  const retry_cost_usd = round2((input_cost_usd + output_cost_usd) * (v.retry_pct / 100));
  const base_cost_usd = round2(input_cost_usd + output_cost_usd);
  const total_monthly_usd = round2(base_cost_usd + retry_cost_usd);
  const cache_savings_usd = round2(input_cost_usd * 0.5 * 0.9);
  let verdict;
  if (v.retry_pct > 15) verdict = "fix_retries";
  else if (input_tokens_monthly(v) > 50000000) verdict = "enable_caching";
  else verdict = "llm_healthy";
  function input_tokens_monthly(x) { return x.input_tokens_monthly; }
  const copy = {
    fix_retries: {
      money_note: "llm: past 15 percent retry rate the bill pays twice for every answer - retries usually mean timeouts, not reasoning failures",
      action: "cap retries at two, raise the timeout, and log the retry reason before the next invoice lands",
    },
    enable_caching: {
      money_note: "llm: the same system prompt is re-billed on every call - prompt caching discounts it roughly 90 percent",
      action: "turn on provider prompt caching for the shared system prefix and move per-call context to the end of the prompt",
    },
    llm_healthy: {
      money_note: "llm: retry rate and prompt volume are inside a sane band",
      action: "no action needed; re-check when a new agent joins the fleet",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${base_cost_usd.toFixed(2)} base + ${retry_cost_usd.toFixed(2)} retry waste)`;
  return {
    base_cost_usd,
    retry_cost_usd,
    total_monthly_usd,
    cache_savings_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const llmSpendCostTool = {
  slug: "x402-agent-llm-spend-cost",
  path: "/api/x402/x402-agent-llm-spend-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent LLM Spend Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-llm-spend-cost: what does the LLM bill waste on retries and uncached prompts? Tokens x model price plus retry amplification, returning enable_caching / fix_retries / llm_healthy. Params: input_tokens_monthly=, output_tokens_monthly= (required), input_per_million_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    input_tokens_monthly: { description: "input tokens per month, required" },
    output_tokens_monthly: { description: "output tokens per month, required" },
    input_per_million_usd: { description: "USD per 1M input tokens, default 3" },
    output_per_million_usd: { description: "USD per 1M output tokens, default 15" },
    retry_pct: { description: "percent of calls that are retries, default 8" },
  },
  required: ["input_tokens_monthly", "output_tokens_monthly"],
  exampleQuery: {
    input_tokens_monthly: "80000000",
    output_tokens_monthly: "6000000",
  },
  outputSchema: { type: "object", properties: { base_cost_usd: { type: "number" }, retry_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, cache_savings_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    base_cost_usd: 330,
    retry_cost_usd: 26.4,
    total_monthly_usd: 356.4,
    cache_savings_usd: 108,
    verdict: "enable_caching",
    money_note: "llm: the same system prompt is re-billed on every call - prompt caching discounts it roughly 90 percent",
    headline: "enable_caching: 356.40 USD/month (330.00 base + 26.40 retry waste)",
    action: "turn on provider prompt caching for the shared system prefix and move per-call context to the end of the prompt",
  },
  validate(q) {
    const input_tokens_monthly = Number(q?.input_tokens_monthly);
    if (!Number.isFinite(input_tokens_monthly) || input_tokens_monthly < 1) return { ok: false, error: "INPUT_TOKENS_MONTHLY_INVALID (number >= 1)" };
    const output_tokens_monthly = Number(q?.output_tokens_monthly);
    if (!Number.isFinite(output_tokens_monthly) || output_tokens_monthly < 1) return { ok: false, error: "OUTPUT_TOKENS_MONTHLY_INVALID (number >= 1)" };
    const input_per_million_usd = q.input_per_million_usd !== undefined && q.input_per_million_usd !== "" ? Number(q.input_per_million_usd) : 3;
    if (!Number.isFinite(input_per_million_usd) || input_per_million_usd <= 0) return { ok: false, error: "INPUT_PER_MILLION_USD_INVALID (positive number)" };
    const output_per_million_usd = q.output_per_million_usd !== undefined && q.output_per_million_usd !== "" ? Number(q.output_per_million_usd) : 15;
    if (!Number.isFinite(output_per_million_usd) || output_per_million_usd <= 0) return { ok: false, error: "OUTPUT_PER_MILLION_USD_INVALID (positive number)" };
    const retry_pct = q.retry_pct !== undefined && q.retry_pct !== "" ? Number(q.retry_pct) : 8;
    if (!Number.isFinite(retry_pct) || retry_pct < 0 || retry_pct > 100) return { ok: false, error: "RETRY_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { input_tokens_monthly, output_tokens_monthly, input_per_million_usd, output_per_million_usd, retry_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return llmSpendCost(w.value);
  },
};

export default llmSpendCostTool;
