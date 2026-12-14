// x402-tool-schema-cost: the tool list tax. An agent that loads 50
// tool definitions into every request pays for 50 x 800 tokens on each
// call even when it uses 8, so the unused schemas are most of the
// context bill. This tool prices the fat tool list, the same month
// loading only the used schemas, savings, and verdicts: more than 30
// tools loaded so load on demand, 10 to 30 so trim unused, or under 10
// so the list is lean. Offline arithmetic. Send calls_per_month=,
// tools_loaded=, tokens_per_schema=, tools_used_avg=, price_in_per_M=.
// $0.002 USDC on Base. Preview at /api/x402/x402-tool-schema-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const toolSchemaTool = {
  slug: "x402-tool-schema-cost",
  path: "/api/x402/x402-tool-schema-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Tool Schema Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Tool list tax: an agent that loads 50 tool definitions into every request pays for 50 x 800 tokens on each call even when it uses 8, so the unused schemas are most of the context bill. Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_per_month=, tools_loaded=, tokens_per_schema=, tools_used_avg=, price_in_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-tool-schema-cost-preview.",
  params: {
    calls_per_month: { description: "model calls per month, whole number" },
    tools_loaded: { description: "tool definitions injected into every call, whole number" },
    tokens_per_schema: { description: "tokens each tool definition costs in context, like 800" },
    tools_used_avg: { description: "tools actually used per call, average" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
  },
  required: ["calls_per_month", "tools_loaded", "tokens_per_schema", "tools_used_avg", "price_in_per_M"],
  exampleQuery: { calls_per_month: "1000", tools_loaded: "50", tokens_per_schema: "800", tools_used_avg: "8", price_in_per_M: "3" },
  outputSchema: { type: "object", properties: { fat_list_usd: { type: "number" }, "lean_list_usd": { "type": "number" }, "savings_lazy_load_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "schema_cost_per_call_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "fat_list_usd": 120,
      "lean_list_usd": 19.2,
      "savings_lazy_load_usd": 100.8,
      "savings_share_pct": 84,
      "schema_cost_per_call_usd": 0.12,
      "money_note": "1000 calls x 50 schemas x 800 tokens = $120/mo; 8 used per call = $19.2 (84% saved)",
      "headline": "load on demand: 50 tool schemas ride every one of 1000 calls for $120/mo, while calls touch 8 on average",
      "action": "inject only the schemas a call is likely to touch (8 here) and fetch the rest when needed: the month drops to $19.2 and saves $100.8 (84% of the schema bill)"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "tools_loaded", "tokens_per_schema", "tools_used_avg", "price_in_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (!Number.isInteger(out.tools_loaded) || out.tools_loaded < 0) return { ok: false, error: "tools_loaded_invalid" };
    if (!Number.isInteger(out.tools_used_avg) || out.tools_used_avg < 0) return { ok: false, error: "tools_used_avg_invalid" };
    if (out.tools_used_avg > out.tools_loaded) return { ok: false, error: "tools_used_avg_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const perCall = v.tokens_per_schema * pin;
    const fat = v.calls_per_month * v.tools_loaded * perCall;
    const lean = v.calls_per_month * v.tools_used_avg * perCall;
    const savings = Math.max(0, r4(fat - lean));
    const share = fat > 0 ? Math.round(((fat - lean) / fat) * 1000) / 10 : 0;
    let headline, action;
    if (v.tools_loaded > 30) {
      headline = `load on demand: ${v.tools_loaded} tool schemas ride every one of ${v.calls_per_month} calls for $${r4(fat)}/mo, while calls touch ${v.tools_used_avg} on average`;
      action = `inject only the schemas a call is likely to touch (${v.tools_used_avg} here) and fetch the rest when needed: the month drops to $${r4(lean)} and saves $${savings} (${share}% of the schema bill)`;
    } else if (v.tools_loaded >= 10) {
      headline = `trim the unused: ${v.tools_loaded} schemas per call cost $${r4(fat)}/mo with ${v.tools_used_avg} used, a mid-size list worth a cut instead of a re-architecture`;
      action = `drop or lazy-load the schemas below the ${v.tools_used_avg}-tool use line: savings up to $${savings}/mo with no behavior change`;
    } else {
      headline = `list is lean: ${v.tools_loaded} schemas cost $${r4(fat)}/mo across ${v.calls_per_month} calls, close to the floor already`;
      action = `no trim needed; re-check when the tool count passes 10, each extra schema costs $${r4(v.tokens_per_schema * pin)} on every single call`;
    }
    return { ok: true, result: {
      fat_list_usd: r4(fat),
      lean_list_usd: r4(lean),
      savings_lazy_load_usd: savings,
      savings_share_pct: share,
      schema_cost_per_call_usd: r4(v.tools_loaded * perCall),
      money_note: `${v.calls_per_month} calls x ${v.tools_loaded} schemas x ${v.tokens_per_schema} tokens = $${r4(fat)}/mo; ${v.tools_used_avg} used per call = $${r4(lean)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
