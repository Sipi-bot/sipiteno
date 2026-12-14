// x402-session-growth-cost: the session history tax. In a long agent
// session every turn re-reads all prior turns, so the bill grows with
// the square of session length while output stays linear. This tool
// prices total session cost, the average cost per turn, the share that
// is pure history re-read, the same session with a compact cap, and
// verdicts: history share over 80 percent so compact or summarize, 40
// to 80 percent so watch it, or under 40 percent so the session is
// lean. Offline arithmetic. Send turns=, new_tokens_per_turn=,
// output_tokens_per_turn=, price_in_per_M=, price_out_per_M=,
// compact_cap_tokens= (optional, default 6000). $0.002 USDC on Base.
// Preview at /api/x402/x402-session-growth-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const sessionGrowthTool = {
  slug: "x402-session-growth-cost",
  path: "/api/x402/x402-session-growth-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Session Growth Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Session history tax: in a long agent session every turn re-reads all prior turns, so the bill grows with the square of session length while output stays linear. Offline arithmetic, JSON, no API key, free preview endpoint. Send turns=, new_tokens_per_turn=, output_tokens_per_turn=, price_in_per_M=, price_out_per_M=, compact_cap_tokens= (optional, default 6000). $0.002 USDC on Base. Preview at /api/x402/x402-session-growth-cost-preview.",
  params: {
    turns: { description: "turns in the agent session, whole number, 1 or more" },
    new_tokens_per_turn: { description: "new context tokens each turn adds to the history" },
    output_tokens_per_turn: { description: "output tokens the model produces per turn" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
    compact_cap_tokens: { description: "optional, history cap after compacting, default 6000" },
  },
  required: ["turns", "new_tokens_per_turn", "output_tokens_per_turn", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { turns: "40", new_tokens_per_turn: "3000", output_tokens_per_turn: "400", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { total_session_usd: { type: "number" }, "avg_cost_per_turn_usd": { "type": "number" }, "history_cost_usd": { "type": "number" }, "history_share_pct": { "type": "number" }, "compacted_total_usd": { "type": "number" }, "savings_compact_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "total_session_usd": 7.26,
      "avg_cost_per_turn_usd": 0.1815,
      "history_cost_usd": 7.02,
      "history_share_pct": 96.7,
      "compacted_total_usd": 0.933,
      "savings_compact_usd": 6.33,
      "money_note": "40 turns re-read 2340k history tokens (96.7% of bill); capping at 6000 saves $6.33",
      "headline": "compact the session: 40 turns cost $7.26, and $7.02 of that (96.7%) is re-reading history that the model has already seen, growing with the square of session length",
      "action": "cap history at 6000 tokens with a running summary and pay $0.93 for the same session, saving $6.33 (87.2%)"
    },
  validate(q) {
    const out = {};
    for (const k of ["turns", "new_tokens_per_turn", "output_tokens_per_turn", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.turns) || out.turns < 1) return { ok: false, error: "turns_invalid" };
    if (out.turns > 10000) return { ok: false, error: "turns_invalid" };
    if (q?.compact_cap_tokens !== undefined) {
      const c = Number(q.compact_cap_tokens);
      if (!Number.isInteger(c) || c < 0) return { ok: false, error: "compact_cap_tokens_invalid" };
      out.compact_cap_tokens = c;
    } else out.compact_cap_tokens = 6000;
    return { ok: true, value: out };
  },
  async run(v) {
    const turns = Math.floor(Number(v.turns));
    const newTok = Number(v.new_tokens_per_turn);
    const outTok = Number(v.output_tokens_per_turn);
    const cap = v.compact_cap_tokens !== undefined && v.compact_cap_tokens !== "" ? Number(v.compact_cap_tokens) : 6000;
    const pin = Number(v.price_in_per_M) / 1e6, pout = Number(v.price_out_per_M) / 1e6;
    let histTokens = 0, cappedTokens = 0, lastHist = 0;
    for (let t = 1; t <= turns; t++) {
      histTokens += lastHist;
      cappedTokens += Math.min(lastHist, cap);
      lastHist += newTok;
    }
    const histUsd = histTokens * pin;
    const outUsd = turns * outTok * pout;
    const total = histUsd + outUsd;
    const cappedTotal = cappedTokens * pin + outUsd;
    const share = total > 0 ? Math.round((histUsd / total) * 1000) / 10 : 0;
    const savings = r2(total - cappedTotal);
    let headline, action;
    if (share > 80) {
      headline = `compact the session: ${turns} turns cost $${r4(total)}, and $${r4(histUsd)} of that (${share}%) is re-reading history that the model has already seen, growing with the square of session length`;
      action = `cap history at ${cap} tokens with a running summary and pay $${r2(cappedTotal)} for the same session, saving $${savings} (${Math.round((savings / Math.max(total, 1e-9)) * 1000) / 10}%)`;
    } else if (share >= 40) {
      headline = `watch the session length: ${turns} turns cost $${r4(total)}, history re-read is ${share}% of the bill, past the tipping point where long sessions quietly multiply input costs`;
      action = `split the work at around ${Math.max(1, Math.floor(cap / Math.max(newTok, 1)) + Math.floor((cap / Math.max(newTok, 1)) * 0.5))} turns per session or start compacting now to stay ahead`;
    } else {
      headline = `session is lean: ${turns} turns cost $${r4(total)} and history re-read is only ${share}% of it, output is doing the spending`;
      action = `no change needed; re-check if the session or new_tokens_per_turn doubles`;
    }
    return { ok: true, result: {
      total_session_usd: r4(total),
      avg_cost_per_turn_usd: r4(total / turns),
      history_cost_usd: r4(histUsd),
      history_share_pct: share,
      compacted_total_usd: r4(cappedTotal),
      savings_compact_usd: savings,
      money_note: `${turns} turns re-read ${Math.round(histTokens / 1000)}k history tokens (${share}% of bill); capping at ${cap} saves $${savings}`,
      headline,
      action,
    } };
  },
};
