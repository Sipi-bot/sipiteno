// x402-memory-bloat-cost: the memory bloat tax. An agent whose
// persistent memory grows every session re-reads a bigger file each
// time, so 30 sessions with 500 growth tokens read ~50 percent more
// than the base file by month end. This tool prices unbounded memory
// spend, the same month with a size cap, savings, and verdicts: memory
// past the cap so trim to a cap, over 50 percent above base so prune
// periodically, or within 50 percent so growth is fine. Offline
// arithmetic. Send sessions_per_month=, base_memory_tokens=,
// growth_tokens_per_session=, cap_tokens=, price_in_per_M=.
// $0.002 USDC on Base. Preview at
// /api/x402/x402-memory-bloat-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const memoryBloatTool = {
  slug: "x402-memory-bloat-cost",
  path: "/api/x402/x402-memory-bloat-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Memory Bloat Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Memory bloat tax: an agent whose persistent memory grows every session re-reads a bigger file each time, so 30 sessions with 500 growth tokens read about 50 percent more than the base file by month end. Offline arithmetic, JSON, no API key, free preview endpoint. Send sessions_per_month=, base_memory_tokens=, growth_tokens_per_session=, cap_tokens=, price_in_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-memory-bloat-cost-preview.",
  params: {
    sessions_per_month: { description: "agent sessions per month, whole number" },
    base_memory_tokens: { description: "tokens of persistent memory at month start" },
    growth_tokens_per_session: { description: "tokens added to memory every session" },
    cap_tokens: { description: "size cap for a trimmed policy, tokens" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
  },
  required: ["sessions_per_month", "base_memory_tokens", "growth_tokens_per_session", "cap_tokens", "price_in_per_M"],
  exampleQuery: { sessions_per_month: "30", base_memory_tokens: "2000", growth_tokens_per_session: "500", cap_tokens: "8000", price_in_per_M: "3" },
  outputSchema: { type: "object", properties: { bloat_month_usd: { type: "number" }, "capped_month_usd": { "type": "number" }, "savings_cap_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "end_memory_tokens": { "type": "number" }, "avg_read_tokens": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "bloat_month_usd": 0.8775,
      "capped_month_usd": 0.621,
      "savings_cap_usd": 0.2565,
      "savings_share_pct": 29.2,
      "end_memory_tokens": 17000,
      "avg_read_tokens": 9750,
      "money_note": "30 sessions x avg 9750 tokens = $0.8775/mo; capped at 8000 tokens it is $0.621 (29.2% saved)",
      "headline": "trim to a cap: memory grows to 17000 tokens by month end, so later sessions read about 9750 tokens on average and the month costs $0.8775",
      "action": "cap memory at 8000 tokens and drop stale entries when it fills: the same month costs $0.621 and saves $0.2565 (29.2% of the re-read bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["sessions_per_month", "base_memory_tokens", "growth_tokens_per_session", "cap_tokens", "price_in_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.sessions_per_month) || out.sessions_per_month < 1) return { ok: false, error: "sessions_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const N = v.sessions_per_month;
    const memAt = (i) => v.base_memory_tokens + v.growth_tokens_per_session * i;
    const bloatMonth = pin * Array.from({ length: N }, (_, i) => memAt(i + 1)).reduce((a, b) => a + b, 0);
    const cappedMonth = pin * Array.from({ length: N }, (_, i) => Math.min(memAt(i + 1), v.cap_tokens)).reduce((a, b) => a + b, 0);
    const savings = Math.max(0, r4(bloatMonth - cappedMonth));
    const share = bloatMonth > 0 ? Math.round(((bloatMonth - cappedMonth) / bloatMonth) * 1000) / 10 : 0;
    const endMemory = memAt(N);
    const avgMemory = Math.round(bloatMonth / (N * pin));
    let headline, action;
    if (endMemory > v.cap_tokens) {
      headline = `trim to a cap: memory grows to ${endMemory} tokens by month end, so later sessions read about ${avgMemory} tokens on average and the month costs $${r4(bloatMonth)}`;
      action = `cap memory at ${v.cap_tokens} tokens and drop stale entries when it fills: the same month costs $${r4(cappedMonth)} and saves $${savings} (${share}% of the re-read bill)`;
    } else if (endMemory > v.base_memory_tokens * 1.5) {
      headline = `prune periodically: memory still under the ${v.cap_tokens}-token cap but ${endMemory} tokens is ${Math.round((endMemory / v.base_memory_tokens) * 10) / 10}x the start of month, costing $${r4(bloatMonth)} in re-reads`;
      action = `prune stale entries every ${Math.max(1, Math.floor(N / 4))} sessions instead of a hard cap: keeps the bill near $${r4(cappedMonth)} without losing fresh facts, saving up to $${savings}/mo`;
    } else {
      headline = `growth is fine: memory ends at ${endMemory} tokens, within 50 percent of base, costing $${r4(bloatMonth)}/mo in re-reads`;
      action = `no trim needed; re-check when sessions multiply or memory grows past ${Math.round(v.base_memory_tokens * 1.5)} tokens, that is where the re-read bill starts compounding`;
    }
    return { ok: true, result: {
      bloat_month_usd: r4(bloatMonth),
      capped_month_usd: r4(cappedMonth),
      savings_cap_usd: savings,
      savings_share_pct: share,
      end_memory_tokens: endMemory,
      avg_read_tokens: avgMemory,
      money_note: `${N} sessions x avg ${avgMemory} tokens = $${r4(bloatMonth)}/mo; capped at ${v.cap_tokens} tokens it is $${r4(cappedMonth)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
