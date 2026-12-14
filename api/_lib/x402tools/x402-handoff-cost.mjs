// x402-handoff-cost: the handoff tax. Passing a task to another agent
// re-reads the brief and all work done so far, and a chain of agents
// re-bills the whole file at every hop. This tool prices full-history
// handoffs, the same chain with checkpoint summaries, savings, and
// verdicts: chain longer than 3 handoffs so cut the chain, 2 to 3 so
// checkpoint each handoff, or at most 1 so the chain is short. Offline
// arithmetic. Send handoffs=, brief_tokens=, work_tokens=,
// summary_tokens=, price_in_per_M=, price_out_per_M=. $0.002 USDC on
// Base. Preview at /api/x402/x402-handoff-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const handoffTool = {
  slug: "x402-handoff-cost",
  path: "/api/x402/x402-handoff-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Handoff Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Handoff tax: passing a task to another agent re-reads the brief and all work done so far, and a chain of agents re-bills the whole file at every hop. Prices full-history handoffs, the same chain with checkpoint summaries, savings, and verdicts: chain longer than 3 handoffs so cut the chain, 2 to 3 so checkpoint each handoff, or at most 1 so the chain is short. Offline arithmetic, JSON, no API key, free preview endpoint. $0.002 USDC on Base. Preview at /api/x402/x402-handoff-cost-preview.",
  params: {
    handoffs: { description: "times the task changes hands, whole number" },
    brief_tokens: { description: "tokens of the task brief, re-read at every handoff either way" },
    work_tokens: { description: "tokens of work done so far, re-read in full without checkpoints" },
    summary_tokens: { description: "tokens of the checkpoint summary passed instead, like 800" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["handoffs", "brief_tokens", "work_tokens", "summary_tokens", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { handoffs: "4", brief_tokens: "2000", work_tokens: "12000", summary_tokens: "800", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { full_handoff_usd: { type: "number" }, "checkpoint_handoff_usd": { "type": "number" }, "savings_checkpoint_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "full_handoff_usd": 0.168,
      "checkpoint_handoff_usd": 0.0336,
      "savings_checkpoint_usd": 0.1344,
      "savings_share_pct": 80,
      "money_note": "4 handoffs x (2000+12000) tokens = $0.168; checkpoint summaries cut it to $0.0336 (80% saved)",
      "headline": "cut the chain: 4 handoffs re-read the brief plus all 12000 tokens of work every hop, costing $0.168 where the raw work once cost a fraction of that",
      "action": "keep a chain at 3 hops or fewer and hand off a checkpoint summary (800 tokens) at each hop: the same chain costs $0.0336 and saves $0.1344 (80% of the handoff bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["handoffs", "brief_tokens", "work_tokens", "summary_tokens", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.handoffs) || out.handoffs < 0) return { ok: false, error: "handoffs_invalid" };
    if (out.summary_tokens > out.work_tokens) return { ok: false, error: "summary_tokens_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const full = v.handoffs * (v.brief_tokens + v.work_tokens) * pin;
    const ckpt = v.handoffs * (v.brief_tokens + v.summary_tokens) * pin;
    const savings = Math.max(0, r4(full - ckpt));
    const savedShare = full > 0 ? Math.round(((full - ckpt) / full) * 1000) / 10 : 0;
    let headline, action;
    if (v.handoffs > 3) {
      headline = `cut the chain: ${v.handoffs} handoffs re-read the brief plus all ${v.work_tokens} tokens of work every hop, costing $${r4(full)} where the raw work once cost a fraction of that`;
      action = `keep a chain at 3 hops or fewer and hand off a checkpoint summary (${v.summary_tokens} tokens) at each hop: the same chain costs $${r4(ckpt)} and saves $${savings} (${savedShare}% of the handoff bill)`;
    } else if (v.handoffs >= 2) {
      headline = `checkpoint each handoff: ${v.handoffs} hops re-reading full work cost $${r4(full)}, still a sane chain but paying for history the next agent does not need`;
      action = `pass a ${v.summary_tokens}-token checkpoint summary with the brief instead of the full transcript: the chain drops to $${r4(ckpt)}, saving $${savings} per task`;
    } else {
      headline = `chain is short: ${v.handoffs} handoff at full history costs $${r4(full)}, no chain tax worth engineering against`;
      action = `no change needed; re-check if the task starts bouncing between agents, each extra hop re-bills brief plus work`;
    }
    return { ok: true, result: {
      full_handoff_usd: r4(full),
      checkpoint_handoff_usd: r4(ckpt),
      savings_checkpoint_usd: savings,
      savings_share_pct: savedShare,
      money_note: `${v.handoffs} handoffs x (${v.brief_tokens}+${v.work_tokens}) tokens = $${r4(full)}; checkpoint summaries cut it to $${r4(ckpt)} (${savedShare}% saved)`,
      headline,
      action,
    } };
  },
};
