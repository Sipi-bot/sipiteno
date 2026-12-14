// x402-model-mix: the biggest cost lever in the agent economy is not a
// cheaper API, it is running easy tasks on a cheap model. Most agent work
// is classification, extraction and formatting that a budget model handles
// fine; only a fraction genuinely needs the premium one. This tool prices
// your current all-premium setup, prices a routed setup that sends only
// the routeable share to the cheap model, capped by a quality risk
// allowance, and returns savings per month and per year with a verdict.
// Verdicts: mix too premium-heavy to route, savings under 15 percent not
// worth the routing complexity, and route now at this cap. Offline
// arithmetic. Send tasks_per_month=, share_easy_pct=, premium_in_per_M=,
// premium_out_per_M=, cheap_in_per_M=, cheap_out_per_M=, avg_tokens_in=,
// avg_tokens_out=, quality_risk_pct=. $0.002 USDC on Base. Preview at
// /api/x402/x402-model-mix-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const modelMixTool = {
  slug: "x402-model-mix",
  path: "/api/x402/x402-model-mix",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Model Mix",
  tags: ["apis", "economics", "llm-cost"],
  description: "LLM routing economics: price your all-premium agent setup against a routed setup that sends the routeable share of tasks to a cheap model, capped by a quality risk allowance, and get savings per month and year with a verdict. Verdicts: mix too premium-heavy to route, savings under 15 percent not worth the routing complexity, route now at this cap. Offline arithmetic, JSON, no API key, free preview endpoint. $0.002 USDC on Base. Preview at /api/x402/x402-model-mix-preview.",
  params: {
    tasks_per_month: { description: "model calls per month, whole number, 1 or more" },
    share_easy_pct: { description: "share of tasks a cheap model can handle, percent" },
    premium_in_per_M: { description: "premium model price per 1M input tokens, USD" },
    premium_out_per_M: { description: "premium model price per 1M output tokens, USD" },
    cheap_in_per_M: { description: "cheap model price per 1M input tokens, USD" },
    cheap_out_per_M: { description: "cheap model price per 1M output tokens, USD" },
    avg_tokens_in: { description: "average input tokens per task" },
    avg_tokens_out: { description: "average output tokens per task" },
    quality_risk_pct: { description: "optional acceptable share of tasks routed badly, percent, default 5" },
  },
  required: ["tasks_per_month", "share_easy_pct", "premium_in_per_M", "premium_out_per_M", "cheap_in_per_M", "cheap_out_per_M", "avg_tokens_in", "avg_tokens_out"],
  exampleQuery: { tasks_per_month: "500000", share_easy_pct: "70", premium_in_per_M: "3", premium_out_per_M: "15", cheap_in_per_M: "0.25", cheap_out_per_M: "1", avg_tokens_in: "4000", avg_tokens_out: "500", quality_risk_pct: "5" },
  outputSchema: { type: "object", properties: { savings_pct: { type: "number" }, "routeable_pct": { "type": "number" }, "cost_all_premium_monthly_usd": { "type": "number" }, "cost_routed_monthly_usd": { "type": "number" }, "savings_monthly_usd": { "type": "number" }, "savings_annual_usd": { "type": "number" }, "premium_tasks_kept": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "routeable_pct": 70,
      "cost_all_premium_monthly_usd": 9750,
      "cost_routed_monthly_usd": 3450,
      "savings_monthly_usd": 6300,
      "savings_annual_usd": 75600,
      "savings_pct": 64.6,
      "premium_tasks_kept": 150000,
      "money_note": "$0.0195 premium per task vs $0.0015 cheap, routing 70% of 500000/mo saves $6300/mo (64.6%)",
      "headline": "route 70% of 500000 tasks to the cheap model: $9750/mo all-premium drops to $3450/mo, saving $6300/mo (64.6%) or $75600/yr, keeping 150000 tasks on premium for quality",
      "action": "ship the router: route exactly the easy-class tasks, cap total routing at 70% to stay inside your 5% risk allowance, and spot-check 3000 premium-route outputs per week for quality drift"
    },
  validate(q) {
    const out = {};
    for (const k of ["tasks_per_month", "share_easy_pct", "premium_in_per_M", "premium_out_per_M", "cheap_in_per_M", "cheap_out_per_M", "avg_tokens_in", "avg_tokens_out"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.tasks_per_month) || out.tasks_per_month < 1) return { ok: false, error: "tasks_per_month_invalid" };
    for (const k of ["share_easy_pct", "premium_in_per_M", "premium_out_per_M", "cheap_in_per_M", "cheap_out_per_M", "avg_tokens_in", "avg_tokens_out"]) {
      if (out[k] > 100 && k === "share_easy_pct") return { ok: false, error: "share_easy_pct_invalid" };
    }
    if (q?.quality_risk_pct !== undefined) {
      const qr = Number(q.quality_risk_pct);
      if (!Number.isFinite(qr) || qr < 0 || qr > 50) return { ok: false, error: "quality_risk_pct_invalid" };
      out.quality_risk_pct = qr;
    } else out.quality_risk_pct = 5;
    if (out.cheap_in_per_M > out.premium_in_per_M || out.cheap_out_per_M > out.premium_out_per_M)
      return { ok: false, error: "cheap_model_not_cheaper" };
    return { ok: true, value: out };
  },
  async run(v) {
    const perTask = (pin, pout) => (v.avg_tokens_in * pin + v.avg_tokens_out * pout) / 1e6;
    const costPremiumTask = perTask(v.premium_in_per_M, v.premium_out_per_M);
    const costCheapTask = perTask(v.cheap_in_per_M, v.cheap_out_per_M);
    const routeablePct = Math.min(v.share_easy_pct, 100 - v.quality_risk_pct);
    const costAllPremium = r2(v.tasks_per_month * costPremiumTask);
    const costRouted = r2(v.tasks_per_month * ((routeablePct / 100) * costCheapTask + (1 - routeablePct / 100) * costPremiumTask));
    const savings = r2(costAllPremium - costRouted);
    const savingsPct = costAllPremium > 0 ? Math.round((savings / costAllPremium) * 1000) / 10 : 0;
    const premiumTasksRouted = Math.ceil(v.tasks_per_month * ((100 - routeablePct) / 100));
    let headline, action;
    if (routeablePct <= 0) {
      headline = `nothing routeable: your easy share (${v.share_easy_pct}%) plus a ${v.quality_risk_pct}% quality risk allowance leaves zero tasks you can safely move to the cheap model, so ${v.tasks_per_month} tasks stay all-premium at $${costAllPremium}/mo`;
      action = "first grow the easy share: classify your task log and find which steps are extraction or formatting that never needed the premium model, then re-run this math";
    } else if (savingsPct < 15) {
      headline = `routing saves only ${savingsPct}% ($${savings}/mo): your cheap model is close to premium pricing or the easy share is small, and the routing layer (eval, fallbacks, logging) will eat more than it saves`;
      action = "skip routing for now, revisit when the cheap model price drops again or the easy share passes the point where savings clear 15 percent";
    } else {
      headline = `route ${routeablePct}% of ${v.tasks_per_month} tasks to the cheap model: $${costAllPremium}/mo all-premium drops to $${costRouted}/mo, saving $${savings}/mo (${savingsPct}%) or $${r2(savings * 12)}/yr, keeping ${premiumTasksRouted} tasks on premium for quality`;
      action = `ship the router: route exactly the easy-class tasks, cap total routing at ${routeablePct}% to stay inside your ${v.quality_risk_pct}% risk allowance, and spot-check ${Math.max(1, Math.ceil(premiumTasksRouted / 50))} premium-route outputs per week for quality drift`;
    }
    return { ok: true, result: {
      routeable_pct: routeablePct,
      cost_all_premium_monthly_usd: costAllPremium,
      cost_routed_monthly_usd: costRouted,
      savings_monthly_usd: savings,
      savings_annual_usd: r2(savings * 12),
      savings_pct: savingsPct,
      premium_tasks_kept: premiumTasksRouted,
      money_note: `$${r4(costPremiumTask)} premium per task vs $${r4(costCheapTask)} cheap, routing ${routeablePct}% of ${v.tasks_per_month}/mo saves $${savings}/mo (${savingsPct}%)`,
      headline,
      action,
    } };
  },
};
