// x402-prompt-cache-economics: the quietest cost lever in the agent economy
// is the prompt cache. Agent calls repeat huge static prefixes (system
// prompts, tool schemas, pasted context) every call, and providers bill
// cached input at a fraction of full input price. Most teams never turn
// caching on because nobody priced it. This tool prices the no-cache
// setup, prices the cached setup using your real cache-hit share and the
// provider's cache-read discount, and returns savings per month and year,
// savings percent, and verdicts: no repeatable prefix to cache (nothing
// shared across calls), savings under 10 percent not worth the plumbing,
// or turn caching on now with the token budget you should mark as
// cacheable. Offline arithmetic. Send calls_per_month=, avg_tokens_in=,
// avg_tokens_out=, price_in_per_M=, price_out_per_M=, cache_read_pct=,
// cache_hit_share_pct=, cache_write_markup_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-prompt-cache-economics-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const promptCacheTool = {
  slug: "x402-prompt-cache-economics",
  path: "/api/x402/x402-prompt-cache-economics",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Prompt Cache Economics",
  tags: ["apis", "economics", "llm-cost"],
  description: "Prompt cache economics: price your agent calls without caching against the cached setup (cache-hit share of input tokens billed at the provider cache-read discount) and get cost both ways per month, savings monthly and annual, and verdicts: no repeatable prefix worth caching, savings under 10 percent not worth the plumbing, or turn caching on now with the exact cacheable token budget per call. $0.002 USDC on Base. Preview at /api/x402/x402-prompt-cache-economics-preview.",
  params: {
    calls_per_month: { description: "model calls per month, whole number, 1 or more" },
    avg_tokens_in: { description: "average input tokens per call" },
    avg_tokens_out: { description: "average output tokens per call" },
    price_in_per_M: { description: "model price per 1M uncached input tokens, USD" },
    price_out_per_M: { description: "model price per 1M output tokens, USD" },
    cache_read_pct: { description: "cache-read price as percent of full input price, e.g. 10 for 10 percent" },
    cache_hit_share_pct: { description: "share of input tokens that hit the cache, percent" },
    cache_write_markup_pct: { description: "optional cache-write markup over input price, percent, default 25" },
  },
  required: ["calls_per_month", "avg_tokens_in", "avg_tokens_out", "price_in_per_M", "price_out_per_M", "cache_read_pct", "cache_hit_share_pct"],
  exampleQuery: { calls_per_month: "100000", avg_tokens_in: "12000", avg_tokens_out: "800", price_in_per_M: "3", price_out_per_M: "15", cache_read_pct: "10", cache_hit_share_pct: "70", cache_write_markup_pct: "25" },
  outputSchema: { type: "object", properties: { savings_pct: { type: "number" }, "cost_no_cache_monthly_usd": { "type": "number" }, "cost_cached_monthly_usd": { "type": "number" }, "savings_monthly_usd": { "type": "number" }, "savings_annual_usd": { "type": "number" }, "cacheable_tokens_per_call": { "type": "number" }, "cache_read_pct": { "type": "number" }, "cache_hit_share_pct": { "type": "number" }, "min_hit_share_to_halve_input_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "cost_no_cache_monthly_usd": 4800,
      "cost_cached_monthly_usd": 2802,
      "savings_monthly_usd": 1998,
      "savings_annual_usd": 23976,
      "savings_pct": 41.6,
      "cacheable_tokens_per_call": 8400,
      "cache_read_pct": 10,
      "cache_hit_share_pct": 70,
      "min_hit_share_to_halve_input_pct": 65.2,
      "money_note": "$0.048 per call uncached vs $0.028 cached, 70% hit share at 10% cache-read saves $1998/mo (41.6%)",
      "headline": "turn caching on: $4800/mo drops to $2802/mo, saving $1998/mo (41.6%) or $23976/yr with 8400 of 12000 input tokens marked cacheable per call",
      "action": "mark the stable prefix (8400 tokens: system prompt, tool schemas, shared context) as the cacheable block, keep per-call data outside it, and watch the provider cache-hit rate for a week; at your 10% discount you need roughly 65.2% hit share to halve the input bill"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "avg_tokens_in", "avg_tokens_out", "price_in_per_M", "price_out_per_M", "cache_read_pct", "cache_hit_share_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (out.cache_read_pct <= 0 || out.cache_read_pct >= 100) return { ok: false, error: "cache_read_pct_invalid" };
    if (out.cache_hit_share_pct > 100) return { ok: false, error: "cache_hit_share_pct_invalid" };
    if (q?.cache_write_markup_pct !== undefined) {
      const w = Number(q.cache_write_markup_pct);
      if (!Number.isFinite(w) || w < 0) return { ok: false, error: "cache_write_markup_pct_invalid" };
      out.cache_write_markup_pct = w;
    } else out.cache_write_markup_pct = 25;
    return { ok: true, value: out };
  },
  async run(v) {
    const cachedShare = v.cache_hit_share_pct / 100;
    // no-cache: every input token at full price
    const inCostNoCache = (v.avg_tokens_in * v.price_in_per_M) / 1e6;
    const outCost = (v.avg_tokens_out * v.price_out_per_M) / 1e6;
    const perCallNoCache = inCostNoCache + outCost;
    const costNoCache = r2(v.calls_per_month * perCallNoCache);
    // cached: hit share billed at cache-read price, miss share billed at
    // input price plus the write markup on the tokens written to cache
    const hitCost = (v.avg_tokens_in * cachedShare * v.price_in_per_M * (v.cache_read_pct / 100)) / 1e6;
    const missCost = (v.avg_tokens_in * (1 - cachedShare) * v.price_in_per_M * (1 + v.cache_write_markup_pct / 100)) / 1e6;
    const perCallCached = hitCost + missCost + outCost;
    const costCached = r2(v.calls_per_month * perCallCached);
    const savings = r2(costNoCache - costCached);
    const savingsPct = costNoCache > 0 ? Math.round((savings / costNoCache) * 1000) / 10 : 0;
    const cacheableTokens = Math.round(v.avg_tokens_in * cachedShare);
    // minimum hit share to halve the input bill at this discount
    let minHitToHalve;
    if (v.cache_read_pct > 0) {
      // input cost per call = in * p * (h * rd + (1-h) * wm) with wm = 1+markup
      const rd = v.cache_read_pct / 100;
      const wm = 1 + v.cache_write_markup_pct / 100;
      if (wm - rd > 0) minHitToHalve = Math.round(((wm - 0.5) / (wm - rd)) * 1000) / 10;
      else minHitToHalve = null;
    } else minHitToHalve = null;
    let headline, action;
    if (cachedShare <= 0.05) {
      headline = `nothing to cache: only ${v.cache_hit_share_pct}% of your input tokens repeat across calls, so a ${v.cache_read_pct}% cache-read discount has almost nothing to bite on and caching stays flat at $${costNoCache}/mo`;
      action = "first restructure the calls: pull the system prompt, tool schemas and any pasted reference out of the per-call payload into a stable prefix, then re-run this math with a real hit share";
    } else if (savingsPct < 10) {
      headline = `caching saves only ${savingsPct}% ($${savings}/mo): your hit share is small or the discount is thin, and the cache plumbing (stable prefixes, invalidation, monitoring) will cost more than it saves`;
      action = "skip caching for now, revisit when the hit share or the provider discount moves; keep the call payload unchanged";
    } else {
      headline = `turn caching on: $${costNoCache}/mo drops to $${costCached}/mo, saving $${savings}/mo (${savingsPct}%) or $${r2(savings * 12)}/yr with ${cacheableTokens} of ${v.avg_tokens_in} input tokens marked cacheable per call`;
      action = `mark the stable prefix (${cacheableTokens} tokens: system prompt, tool schemas, shared context) as the cacheable block, keep per-call data outside it, and watch the provider cache-hit rate for a week; at your ${v.cache_read_pct}% discount you need roughly ${minHitToHalve ?? "n/a"}% hit share to halve the input bill${minHitToHalve !== null && v.cache_hit_share_pct < minHitToHalve ? ` and you are at ${v.cache_hit_share_pct}%` : ""}`;
    }
    return { ok: true, result: {
      cost_no_cache_monthly_usd: costNoCache,
      cost_cached_monthly_usd: costCached,
      savings_monthly_usd: savings,
      savings_annual_usd: r2(savings * 12),
      savings_pct: savingsPct,
      cacheable_tokens_per_call: cacheableTokens,
      cache_read_pct: v.cache_read_pct,
      cache_hit_share_pct: v.cache_hit_share_pct,
      min_hit_share_to_halve_input_pct: minHitToHalve,
      money_note: `$${r4(perCallNoCache)} per call uncached vs $${r4(perCallCached)} cached, ${v.cache_hit_share_pct}% hit share at ${v.cache_read_pct}% cache-read saves $${savings}/mo (${savingsPct}%)`,
      headline,
      action,
    } };
  },
};
