// x402-model-escalation-cost: the model escalation tax. Routing all
// 5000 calls to the flagship at $15/1M when a mid-tier at $0.60/1M
// handles 70 percent of them bills $300 a month where $98 does the
// job. This tool prices the all-flagship month, the routed month,
// savings, and verdicts: savings past 50 percent so default to the
// cheap model and escalate on demand, 25 to 50 so escalate only
// flagged hard tasks, or under 25 percent so the flagship everywhere
// is worth its simplicity. Offline arithmetic. Send calls_per_month=,
// tokens_per_call=, flagship_price_per_M=, cheap_price_per_M=,
// cheap_pct=. $0.002 USDC on Base. Preview at
// /api/x402/x402-model-escalation-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const modelEscalationTool = {
  slug: "x402-model-escalation-cost",
  path: "/api/x402/x402-model-escalation-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Model Escalation Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Model escalation tax: routing all 5000 calls to the flagship at $15/1M when a mid-tier at $0.60/1M handles 70 percent of them bills $300 a month where $98 does the job. Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_per_month=, tokens_per_call=, flagship_price_per_M=, cheap_price_per_M=, cheap_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-model-escalation-cost-preview.",
  params: {
    calls_per_month: { description: "model calls per month, whole number" },
    tokens_per_call: { description: "billed tokens per call, input plus output combined" },
    flagship_price_per_M: { description: "flagship model price per 1M tokens, USD" },
    cheap_price_per_M: { description: "mid-tier model price per 1M tokens, USD" },
    cheap_pct: { description: "share of calls the mid-tier handles fine, percent" },
  },
  required: ["calls_per_month", "tokens_per_call", "flagship_price_per_M", "cheap_price_per_M", "cheap_pct"],
  exampleQuery: { calls_per_month: "5000", tokens_per_call: "4000", flagship_price_per_M: "15", cheap_price_per_M: "0.6", cheap_pct: "70" },
  outputSchema: { type: "object", properties: { flagship_month_usd: { type: "number" }, "routed_month_usd": { "type": "number" }, "savings_routing_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "flagship_per_call_usd": { "type": "number" }, "cheap_per_call_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "flagship_month_usd": 300,
      "routed_month_usd": 98.4,
      "savings_routing_usd": 201.6,
      "savings_share_pct": 67.2,
      "flagship_per_call_usd": 0.06,
      "cheap_per_call_usd": 0.0024,
      "money_note": "5000 calls x 4000 tokens all-flagship = $300/mo; 70% to mid-tier = $98.4 (67.2% saved)",
      "headline": "default cheap: all 5000 calls on the flagship bill $300/mo, while the mid-tier handles 70% of them",
      "action": "route every call to the mid-tier and escalate to the flagship on demand: the month drops to $98.4 and saves $201.6 (67.2% of the model bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "tokens_per_call", "flagship_price_per_M", "cheap_price_per_M", "cheap_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (out.cheap_pct > 100) return { ok: false, error: "cheap_pct_invalid" };
    if (out.cheap_price_per_M > out.flagship_price_per_M) return { ok: false, error: "cheap_price_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const fat = v.calls_per_month * v.tokens_per_call * (v.flagship_price_per_M / 1e6);
    const perCallFlag = v.tokens_per_call * (v.flagship_price_per_M / 1e6);
    const perCallCheap = v.tokens_per_call * (v.cheap_price_per_M / 1e6);
    const mix = v.calls_per_month * (v.cheap_pct / 100 * perCallCheap + (1 - v.cheap_pct / 100) * perCallFlag);
    const savings = Math.max(0, r4(fat - mix));
    const share = fat > 0 ? Math.round(((fat - mix) / fat) * 1000) / 10 : 0;
    let headline, action;
    if (share > 50) {
      headline = `default cheap: all ${v.calls_per_month} calls on the flagship bill $${r4(fat)}/mo, while the mid-tier handles ${v.cheap_pct}% of them`;
      action = `route every call to the mid-tier and escalate to the flagship on demand: the month drops to $${r4(mix)} and saves $${savings} (${share}% of the model bill)`;
    } else if (share >= 25) {
      headline = `escalate flagged tasks only: ${v.cheap_pct}% of calls qualify for the mid-tier, worth a task flag instead of a full routing layer`;
      action = `mark the routine ${v.cheap_pct}% of calls for the mid-tier and leave the rest on the flagship: savings $${savings}/mo with no routing service`;
    } else {
      headline = `flagship is fine: routing would only save $${savings}/mo (${share}%) across ${v.calls_per_month} calls, under the threshold that pays for escalation logic`;
      action = `no change needed; revisit when calls multiply or the mid-tier quality gap closes, each percent routed off the flagship is worth $${r4(v.calls_per_month * (perCallFlag - perCallCheap) / 100)}/mo`;
    }
    return { ok: true, result: {
      flagship_month_usd: r4(fat),
      routed_month_usd: r4(mix),
      savings_routing_usd: savings,
      savings_share_pct: share,
      flagship_per_call_usd: r4(perCallFlag),
      cheap_per_call_usd: r4(perCallCheap),
      money_note: `${v.calls_per_month} calls x ${v.tokens_per_call} tokens all-flagship = $${r4(fat)}/mo; ${v.cheap_pct}% to mid-tier = $${r4(mix)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
