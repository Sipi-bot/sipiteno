// x402-history-reread-cost: the history re-read tax. An agent that
// re-reads 8k tokens of chat history on every one of 3000 turns bills
// 24M tokens a month, when a running summary at 10 percent of the
// history covers the same recall. This tool prices the full-reread
// month, the summary month, savings, and verdicts: history past 20k
// tokens so summarize per session, 5k to 20k so compact every few
// turns, or under 5k so the history is cheap enough to re-read. This
// differs from prompt-cache-economics: that tool prices caching a
// static prefix; this one prices cutting the re-read itself. Offline
// arithmetic. Send turns_per_month=, history_tokens=, summary_pct=,
// price_in_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-history-reread-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const historyRereadTool = {
  slug: "x402-history-reread-cost",
  path: "/api/x402/x402-history-reread-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno History Reread Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "History re-read tax: re-reading 8k tokens of chat history on every one of 3000 turns bills 24M tokens a month, when a running summary at 10 percent of the history covers the same recall. Prices the full-reread month, the summary month, savings, verdicts: history past 20k tokens so summarize per session, 5k to 20k so compact every few turns, under 5k so the history is cheap enough to re-read. $0.002 USDC on Base. Preview at /api/x402/x402-history-reread-cost-preview.",
  params: {
    turns_per_month: { description: "agent turns per month, whole number" },
    history_tokens: { description: "tokens of chat history re-read on every turn" },
    summary_pct: { description: "tokens a running summary costs, percent of the history" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
  },
  required: ["turns_per_month", "history_tokens", "summary_pct", "price_in_per_M"],
  exampleQuery: { turns_per_month: "3000", history_tokens: "8000", summary_pct: "10", price_in_per_M: "3" },
  outputSchema: { type: "object", properties: { reread_month_usd: { type: "number" }, "summary_month_usd": { "type": "number" }, "savings_summary_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "history_per_turn_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "reread_month_usd": 72,
      "summary_month_usd": 7.2,
      "savings_summary_usd": 64.8,
      "savings_share_pct": 90,
      "history_per_turn_usd": 0.024,
      "money_note": "3000 turns x 8000 tokens = $72/mo; 10% summary = $7.2 (90% saved)",
      "headline": "compact every few turns: 8000 tokens re-read per turn cost $72/mo across 3000 turns, mid-size enough that folding history every ten turns keeps the recall",
      "action": "fold the transcript into a summary every 10 turns: savings up to $64.8/mo with no re-summarize churn"
    },
  validate(q) {
    const out = {};
    for (const k of ["turns_per_month", "history_tokens", "summary_pct", "price_in_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.turns_per_month) || out.turns_per_month < 1) return { ok: false, error: "turns_per_month_invalid" };
    if (out.summary_pct > 100) return { ok: false, error: "summary_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const reread = v.turns_per_month * v.history_tokens * pin;
    const summary = v.turns_per_month * v.history_tokens * (v.summary_pct / 100) * pin;
    const savings = Math.max(0, r4(reread - summary));
    const share = reread > 0 ? Math.round(((reread - summary) / reread) * 1000) / 10 : 0;
    let headline, action;
    if (v.history_tokens > 20000) {
      headline = `summarize per session: ${v.turns_per_month} turns re-reading ${v.history_tokens} tokens of history bill $${r4(reread)}/mo, with recall a summary covers`;
      action = `keep one running summary at ${v.summary_pct}% and fetch raw history only on demand: the month drops to $${r4(summary)} and saves $${savings} (${share}% of the history bill)`;
    } else if (v.history_tokens >= 5000) {
      headline = `compact every few turns: ${v.history_tokens} tokens re-read per turn cost $${r4(reread)}/mo across ${v.turns_per_month} turns, mid-size enough that folding history every ten turns keeps the recall`;
      action = `fold the transcript into a summary every 10 turns: savings up to $${savings}/mo with no re-summarize churn`;
    } else {
      headline = `history is cheap: ${v.history_tokens} tokens re-read per turn cost $${r4(reread)}/mo, under the threshold where summaries pay for their drift risk`;
      action = `no change needed; revisit when the transcript passes 5000 tokens or turns multiply, a summary drifts and a small history does not`;
    }
    return { ok: true, result: {
      reread_month_usd: r4(reread),
      summary_month_usd: r4(summary),
      savings_summary_usd: savings,
      savings_share_pct: share,
      history_per_turn_usd: r4(v.history_tokens * pin),
      money_note: `${v.turns_per_month} turns x ${v.history_tokens} tokens = $${r4(reread)}/mo; ${v.summary_pct}% summary = $${r4(summary)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
