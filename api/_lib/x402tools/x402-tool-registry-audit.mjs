// x402-tool-registry-audit: every tool schema in an agent's registry
// rides in the system prompt of EVERY call, so a 100-tool registry with
// 800-token schemas burns 80k tokens before the user says a word, and
// gets billed on all of them. Nobody in the niche prices the static
// registry tax. This tool prices your registry overhead per call and per
// month, its share of the context window, the equivalent number of free
// tool calls it eats, a pruned scenario, and verdicts: the registry is
// lean, prune now at this target (with savings per month and year), or
// the prune target is too small to matter so find duplicates and unused
// tools first. Offline arithmetic. Send calls_per_month=, num_tools=,
// avg_schema_tokens=, price_in_per_M=, prune_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-tool-registry-audit-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const registryAuditTool = {
  slug: "x402-tool-registry-audit",
  path: "/api/x402/x402-tool-registry-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Tool Registry Audit",
  tags: ["apis", "economics", "agent-cost"],
  description: "Static registry tax on agent calls: every tool schema in the registry rides in the system prompt of every call and is billed each time. Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_per_month=, num_tools=, avg_schema_tokens=, price_in_per_M=, prune_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-tool-registry-audit-preview.",
  params: {
    calls_per_month: { description: "agent LLM calls per month, whole number, 1 or more" },
    num_tools: { description: "tools in the agent registry, whole number, 1 or more" },
    avg_schema_tokens: { description: "average tokens per tool schema (name, description, params)" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    prune_pct: { description: "share of the registry you could prune (duplicates, unused, overlapped tools), percent" },
  },
  required: ["calls_per_month", "num_tools", "avg_schema_tokens", "price_in_per_M", "prune_pct"],
  exampleQuery: { calls_per_month: "50000", num_tools: "100", avg_schema_tokens: "800", price_in_per_M: "3", prune_pct: "40" },
  outputSchema: { type: "object", properties: { registry_tokens: { type: "number" }, "context_share_pct": { "type": "number" }, "overhead_per_call_usd": { "type": "number" }, "overhead_monthly_usd": { "type": "number" }, "equivalent_free_tool_calls_monthly": { "type": "number" }, "pruned_registry_tokens": { "type": "number" }, "pruned_overhead_monthly_usd": { "type": "number" }, "savings_monthly_usd": { "type": "number" }, "savings_annual_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "registry_tokens": 80000,
      "context_share_pct": 40,
      "overhead_per_call_usd": 0.24,
      "overhead_monthly_usd": 12000,
      "equivalent_free_tool_calls_monthly": 6000000,
      "pruned_registry_tokens": 48000,
      "pruned_overhead_monthly_usd": 7200,
      "savings_monthly_usd": 4800,
      "savings_annual_usd": 57600,
      "money_note": "80000 registry tokens per call = $0.24 overhead, $12000/mo at 50000 calls; a 40% prune saves $4800/mo (57600/yr)",
      "headline": "prune now: the registry burns 80000 tokens on every call (40% of a 200k window), costing $0.24/call and $12000/mo, the same as 6000000 free tool calls a month, and pruning 40% saves $4800/mo (40%) or $57600/yr",
      "action": "cut to 48000 tokens of registry: merge overlapping tools, drop anything unused in the last 30 days, and shrink descriptions to one line each; then re-run this audit to check the new overhead"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "num_tools", "avg_schema_tokens", "price_in_per_M", "prune_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (!Number.isInteger(out.num_tools) || out.num_tools < 1) return { ok: false, error: "num_tools_invalid" };
    if (out.prune_pct <= 0 || out.prune_pct >= 100) return { ok: false, error: "prune_pct_invalid" };
    if (out.avg_schema_tokens <= 0) return { ok: false, error: "avg_schema_tokens_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const registryTokens = v.num_tools * v.avg_schema_tokens;
    const overheadPerCall = (registryTokens * v.price_in_per_M) / 1e6;
    const overheadMonthly = r2(v.calls_per_month * overheadPerCall);
    const contextShare = Math.round((registryTokens / 200000) * 1000) / 10;
    const prune = v.prune_pct / 100;
    const prunedTokens = Math.round(registryTokens * (1 - prune));
    const prunedPerCall = (prunedTokens * v.price_in_per_M) / 1e6;
    const prunedMonthly = r2(v.calls_per_month * prunedPerCall);
    const savings = r2(overheadMonthly - prunedMonthly);
    const savingsAnnual = r2(savings * 12);
    const freeToolCalls = overheadMonthly > 0 ? Math.floor(overheadMonthly / 0.002) : 0;
    let headline, action;
    if (registryTokens < 5000) {
      headline = `registry is lean: ${registryTokens} tokens across ${v.num_tools} tools costs $${r4(overheadPerCall)} per call and $${overheadMonthly}/mo at your volume, and a ${v.prune_pct}% prune would save only $${savings}/mo`;
      action = "keep the registry, spend the effort on call volume or response sizes; re-run this math when the tool count grows past roughly 12 tools at your schema size";
    } else if (prune >= 0.2) {
      headline = `prune now: the registry burns ${registryTokens} tokens on every call (${contextShare}% of a 200k window), costing $${r4(overheadPerCall)}/call and $${overheadMonthly}/mo, the same as ${freeToolCalls} free tool calls a month, and pruning ${v.prune_pct}% saves $${savings}/mo (${Math.round(prune * 100)}%) or $${savingsAnnual}/yr`;
      action = `cut to ${prunedTokens} tokens of registry: merge overlapping tools, drop anything unused in the last 30 days, and shrink descriptions to one line each; then re-run this audit to check the new overhead`;
    } else {
      headline = `the registry is heavy (${registryTokens} tokens, ${contextShare}% of a 200k window, $${overheadMonthly}/mo) but a ${v.prune_pct}% prune saves only $${savings}/mo`;
      action = "raise the prune target first: list every tool by last-use date, merge overlapping ones, and aim for 20 percent or more before re-running this audit";
    }
    return { ok: true, result: {
      registry_tokens: registryTokens,
      context_share_pct: contextShare,
      overhead_per_call_usd: r4(overheadPerCall),
      overhead_monthly_usd: overheadMonthly,
      equivalent_free_tool_calls_monthly: freeToolCalls,
      pruned_registry_tokens: prunedTokens,
      pruned_overhead_monthly_usd: prunedMonthly,
      savings_monthly_usd: savings,
      savings_annual_usd: savingsAnnual,
      money_note: `${registryTokens} registry tokens per call = $${r4(overheadPerCall)} overhead, $${overheadMonthly}/mo at ${v.calls_per_month} calls; a ${v.prune_pct}% prune saves $${savings}/mo (${savingsAnnual}/yr)`,
      headline,
      action,
    } };
  },
};
