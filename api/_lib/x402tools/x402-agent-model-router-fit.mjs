// x402-agent-model-router-fit: how aggressively should an agent fleet route
// calls from the premium model to the cheap one? The premium-only bill versus
// the routed bill (cheap calls plus a rework tax on routed quality) and a
// verdict, returning route_aggressive / route_selective / keep_premium.

const round2 = (n) => Math.round(n * 100) / 100;

function agentModelRouterFit(v) {
  const premium_all_month_usd = round2(v.calls_month * v.premium_usd_per_call);
  const routed_calls = Math.round(v.calls_month * v.routable_pct / 100);
  const rest_calls = v.calls_month - routed_calls;
  const routed_month_usd = round2(routed_calls * (v.cheap_usd_per_call + v.quality_tax_usd_per_routed));
  const rest_month_usd = round2(rest_calls * v.premium_usd_per_call);
  const routed_total_month_usd = round2(routed_month_usd + rest_month_usd);
  const savings_month_usd = round2(premium_all_month_usd - routed_total_month_usd);
  let verdict;
  if (savings_month_usd <= 0) verdict = "keep_premium";
  else if (savings_month_usd >= 0.5 * premium_all_month_usd) verdict = "route_aggressive";
  else verdict = "route_selective";
  const copy = {
    route_aggressive: {
      money_note:
        "agent model router fit: routing wipes out at least half the premium bill even after paying the rework tax - the cheap model carries most of the load from today",
      action:
        "route every call class the cheap model survives, keep the premium model for the classes your evals flag, and re-run this tool monthly as model prices move",
    },
    route_selective: {
      money_note:
        "agent model router fit: routing saves real money but under half the bill - only the easy call classes are cheap-model material",
      action:
        "route the mechanical call classes (extraction, formatting, classification), keep reasoning and customer-facing calls premium, and re-run this tool as the cheap model improves",
    },
    keep_premium: {
      money_note:
        "agent model router fit: the rework tax eats the savings - routed calls that come back broken cost more than the premium tokens you saved",
      action:
        "stay premium for now, watch the cheap model's price and quality, and re-run this tool after the next model refresh - the math flips fast",
    },
  };
  const headline = `agent model router fit: ${v.calls_month} calls/month all-premium costs ${premium_all_month_usd} USD; routing ${routed_calls} calls to the cheap model costs ${routed_total_month_usd} USD (including rework), saving ${savings_month_usd} USD/month`;
  return {
    routed_calls,
    premium_all_month_usd,
    routed_total_month_usd,
    savings_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "premium_all_month_usd = calls_month * premium_usd_per_call; routed_calls = calls_month * routable_pct/100 (rounded); routed_month_usd = routed_calls * (cheap_usd_per_call + quality_tax_usd_per_routed); rest_month_usd = (calls_month - routed_calls) * premium_usd_per_call; savings_month_usd = premium_all_month_usd - routed_month_usd - rest_month_usd; verdict = keep_premium if savings_month_usd <= 0, route_aggressive if savings_month_usd >= 0.5*premium_all_month_usd, else route_selective.",
  };
}

export const agentModelRouterFitTool = {
  slug: "x402-agent-model-router-fit",
  path: "/api/x402/x402-agent-model-router-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Model Router Fit",
  tags: ["agent-tools", "llm", "cost"],
  description:
    "x402-agent-model-router-fit: how aggressively should an agent fleet route calls from the premium model to the cheap one? The premium-only bill versus the routed bill (cheap calls plus a rework tax on routed quality) and a verdict, returning route_aggressive / route_selective / keep_premium. Params: calls_month=, premium_usd_per_call=, cheap_usd_per_call=, routable_pct=, quality_tax_usd_per_routed= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_month: { description: "model calls your agent fleet makes per month, integer, required" },
    premium_usd_per_call: { description: "USD average cost of one call on the premium model, required" },
    cheap_usd_per_call: { description: "USD average cost of one call on the cheap model, required" },
    routable_pct: { description: "percent of calls the cheap model handles acceptably, 0-100, required" },
    quality_tax_usd_per_routed: { description: "USD average rework cost per routed call from quality misses, required" },
  },
  required: [
    "calls_month",
    "premium_usd_per_call",
    "cheap_usd_per_call",
    "routable_pct",
    "quality_tax_usd_per_routed",
  ],
  exampleQuery: {
    calls_month: "100000",
    premium_usd_per_call: "0.02",
    cheap_usd_per_call: "0.004",
    routable_pct: "70",
    quality_tax_usd_per_routed: "0.001",
  },
  outputSchema: {
    type: "object",
    properties: {
      routed_calls: { type: "number" },
      premium_all_month_usd: { type: "number" },
      routed_total_month_usd: { type: "number" },
      savings_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "savings_month_usd"],
  },
  outputExample: {
    routed_calls: 70000,
    premium_all_month_usd: 2000,
    routed_total_month_usd: 950,
    savings_month_usd: 1050,
    verdict: "route_aggressive",
    money_note:
      "agent model router fit: routing wipes out at least half the premium bill even after paying the rework tax - the cheap model carries most of the load from today",
    headline:
      "agent model router fit: 100000 calls/month all-premium costs 2000 USD; routing 70000 calls to the cheap model costs 950 USD (including rework), saving 1050 USD/month",
    action:
      "route every call class the cheap model survives, keep the premium model for the classes your evals flag, and re-run this tool monthly as model prices move",
    formula_note:
      "premium_all_month_usd = calls_month * premium_usd_per_call; routed_calls = calls_month * routable_pct/100 (rounded); routed_month_usd = routed_calls * (cheap_usd_per_call + quality_tax_usd_per_routed); rest_month_usd = (calls_month - routed_calls) * premium_usd_per_call; savings_month_usd = premium_all_month_usd - routed_month_usd - rest_month_usd; verdict = keep_premium if savings_month_usd <= 0, route_aggressive if savings_month_usd >= 0.5*premium_all_month_usd, else route_selective.",
  },
  validate(q) {
    const calls_month = Number(q?.calls_month);
    if (!Number.isInteger(calls_month) || calls_month < 0) return { ok: false, error: "CALLS_MONTH_INVALID (integer >= 0)" };
    const premium_usd_per_call = Number(q?.premium_usd_per_call);
    if (!Number.isFinite(premium_usd_per_call) || premium_usd_per_call < 0) return { ok: false, error: "PREMIUM_USD_PER_CALL_INVALID (number >= 0)" };
    const cheap_usd_per_call = Number(q?.cheap_usd_per_call);
    if (!Number.isFinite(cheap_usd_per_call) || cheap_usd_per_call < 0) return { ok: false, error: "CHEAP_USD_PER_CALL_INVALID (number >= 0)" };
    const routable_pct = Number(q?.routable_pct);
    if (!Number.isFinite(routable_pct) || routable_pct < 0 || routable_pct > 100) return { ok: false, error: "ROUTABLE_PCT_INVALID (number 0-100)" };
    const quality_tax_usd_per_routed = Number(q?.quality_tax_usd_per_routed);
    if (!Number.isFinite(quality_tax_usd_per_routed) || quality_tax_usd_per_routed < 0) return { ok: false, error: "QUALITY_TAX_USD_PER_ROUTED_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        calls_month,
        premium_usd_per_call,
        cheap_usd_per_call,
        routable_pct,
        quality_tax_usd_per_routed,
      },
    };
  },
  run(v) {
    const check = agentModelRouterFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentModelRouterFit(check.value);
  },
};
