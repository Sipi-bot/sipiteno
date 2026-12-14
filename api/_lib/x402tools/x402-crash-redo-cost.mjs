// x402-crash-redo-cost: the crash tax. A session without checkpoints
// that dies at 60 percent done pays for 60 percent of its work again,
// and repeated crashes stack the bill for the same result. This tool
// prices total redo spend across crashes, the cost of checkpointing,
// savings, and verdicts: crashes past half-done so checkpoint every
// turn, 20 to 50 percent so checkpoint at milestones, or under 20
// percent so crashes are rare. Offline arithmetic. Send
// crashed_sessions=, work_tokens=, crash_pct=, checkpoint_tokens=,
// price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-crash-redo-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const crashRedoTool = {
  slug: "x402-crash-redo-cost",
  path: "/api/x402/x402-crash-redo-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Crash Redo Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Crash tax: a session without checkpoints that dies at 60 percent done pays for 60 percent of its work again, and repeated crashes stack the bill for the same result. Offline arithmetic, JSON, no API key, free preview endpoint. Send crashed_sessions=, work_tokens=, crash_pct=, checkpoint_tokens=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-crash-redo-cost-preview.",
  params: {
    crashed_sessions: { description: "sessions that died before finishing, whole number" },
    work_tokens: { description: "tokens of work in a full session run" },
    crash_pct: { description: "average share of work done when a session crashes, percent" },
    checkpoint_tokens: { description: "tokens of a checkpoint save, like 400" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["crashed_sessions", "work_tokens", "crash_pct", "checkpoint_tokens", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { crashed_sessions: "3", work_tokens: "40000", crash_pct: "60", checkpoint_tokens: "400", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { redo_spend_usd: { type: "number" }, "checkpoint_cost_usd": { "type": "number" }, "savings_checkpoint_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "cost_per_crash_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "redo_spend_usd": 0.216,
      "checkpoint_cost_usd": 0.0216,
      "savings_checkpoint_usd": 0.1944,
      "savings_share_pct": 90,
      "cost_per_crash_usd": 0.072,
      "money_note": "3 crashes x 60% of 40000 tokens = $0.216 replayed; checkpoint saves cost $0.0216 (90% net saved)",
      "headline": "checkpoint every turn: sessions crash 60% done, so each crash replays 3 x 40000 x 60% of tokens for $0.216 of pure redo",
      "action": "save a 400-token checkpoint after every turn and resume from it: all crashes cost $0.0216 to cover instead of $0.216 to replay, saving $0.1944 (90% of the crash bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["crashed_sessions", "work_tokens", "crash_pct", "checkpoint_tokens", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.crashed_sessions) || out.crashed_sessions < 0) return { ok: false, error: "crashed_sessions_invalid" };
    if (out.crash_pct > 100) return { ok: false, error: "crash_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6, pout = v.price_out_per_M / 1e6;
    const redo = v.crashed_sessions * v.work_tokens * (v.crash_pct / 100) * pin;
    const ckptCost = v.crashed_sessions * v.checkpoint_tokens * (pin + pout);
    const savings = Math.max(0, r4(redo - ckptCost));
    const savedShare = redo > 0 ? Math.round(((redo - ckptCost) / redo) * 1000) / 10 : 0;
    let headline, action;
    if (v.crash_pct > 50) {
      headline = `checkpoint every turn: sessions crash ${v.crash_pct}% done, so each crash replays ${v.crashed_sessions} x ${v.work_tokens} x ${v.crash_pct}% of tokens for $${r4(redo)} of pure redo`;
      action = `save a ${v.checkpoint_tokens}-token checkpoint after every turn and resume from it: all crashes cost $${r4(ckptCost)} to cover instead of $${r4(redo)} to replay, saving $${savings} (${savedShare}% of the crash bill)`;
    } else if (v.crash_pct >= 20) {
      headline = `checkpoint at milestones: crashes land ${v.crash_pct}% in, costing $${r4(redo)} across ${v.crashed_sessions} crashes, worth covering without much engineering`;
      action = `checkpoint only at milestone steps: $${r4(ckptCost)} of saves kills the replay bill and frees $${savings} per crash window`;
    } else {
      headline = `crashes are rare: ${v.crash_pct}% average progress at crash means $${r4(redo)} of redo across ${v.crashed_sessions} sessions, close to noise`;
      action = `no checkpointing needed; add it when crashes start landing past 20 percent done, each one costs $${r4(v.work_tokens * pin)} to replay in full`;
    }
    return { ok: true, result: {
      redo_spend_usd: r4(redo),
      checkpoint_cost_usd: r4(ckptCost),
      savings_checkpoint_usd: savings,
      savings_share_pct: savedShare,
      cost_per_crash_usd: r4(v.work_tokens * (v.crash_pct / 100) * pin),
      money_note: `${v.crashed_sessions} crashes x ${v.crash_pct}% of ${v.work_tokens} tokens = $${r4(redo)} replayed; checkpoint saves cost $${r4(ckptCost)} (${savedShare}% net saved)`,
      headline,
      action,
    } };
  },
};
