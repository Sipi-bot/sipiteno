// x402-agent-partner-conversion-fit: December 2026 made the value of agent
// checkout partnerships measurable. FirstPage Sage's 2 Dec 2026 statistics
// report found merchants inside an agent's checkout partnership complete
// agent purchases at 1.4 to 4.0 times the rate of merchants outside, and
// OpenAI retired native Instant Checkout in March 2026, moving ChatGPT to
// discovery-first traffic that merchants must convert on their own
// checkout. This tool prices whether joining an agent discovery or checkout
// partnership pays: incremental orders from the uplift multiple, partner
// fees on that channel, integration cost, and a join/skip verdict. News ->
// product lane from the December 2026 agentic-economy sweep. Deterministic
// math, no account, $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function agentPartnerConversionFit(v) {
  const baseline_orders = round2(v.monthly_agent_sessions * (v.baseline_conversion_pct / 100));
  const partner_orders = round2(baseline_orders * v.uplift_multiple);
  const incremental_orders = round2(partner_orders - baseline_orders);
  const incremental_revenue_usd_month = round2(incremental_orders * v.avg_order_value_usd);
  const partner_fee_usd_month = round2(incremental_revenue_usd_month * (v.partner_fee_pct / 100));
  const total_cost_usd_month = round2(partner_fee_usd_month + v.integration_cost_usd_month);
  const net_usd_month = round2(incremental_revenue_usd_month - total_cost_usd_month);
  const verdict = v.uplift_multiple < 1.4 ? "insufficient_uplift" : net_usd_month > 0 ? "join_partnership" : "skip_partnership";

  const copy = {
    join_partnership: {
      money_note:
        "agent partnership: the uplift converts enough extra agent sessions to cover partner fees and integration, so the partnership nets positive - renegotiate the fee once you can prove your own agent-channel conversion",
      action: "join and wire your agent-channel analytics before signing so the next fee talk runs on your measured uplift, not the platform average",
    },
    skip_partnership: {
      money_note:
        "agent partnership: partner fees plus integration eat the entire uplift, so the channel nets negative at your conversion level - free discovery traffic still exists, but the paid partnership tier does not pay for itself",
      action: "invest in open discovery surfaces instead (well-known agent manifests, structured product feeds) and re-run this tool when partner economics improve",
    },
    insufficient_uplift: {
      money_note:
        "agent partnership: measured partner programs run 1.4x to 4.0x conversion for members, so an uplift below 1.4x means the specific partnership is weaker than the market benchmark - do not join at these terms",
      action: "ask the platform for measured member uplift before negotiating, and re-run this tool with their number",
    },
  };

  const headline = `agent partnership: ${v.monthly_agent_sessions} agent sessions at ${v.baseline_conversion_pct}% baseline with ${v.uplift_multiple}x uplift = ${incremental_orders} extra orders, $${incremental_revenue_usd_month}/mo revenue minus $${total_cost_usd_month}/mo fees and integration = net $${net_usd_month}/mo - verdict ${verdict}`;
  return {
    baseline_orders,
    partner_orders,
    incremental_orders,
    incremental_revenue_usd_month,
    partner_fee_usd_month,
    total_cost_usd_month,
    net_usd_month,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "baseline_orders = monthly_agent_sessions * baseline_conversion_pct/100; partner_orders = baseline_orders * uplift_multiple (market benchmark 1.4x-4.0x per FirstPage Sage 2 Dec 2026); incremental_orders = partner_orders - baseline_orders; incremental_revenue_usd_month = incremental_orders * avg_order_value_usd; partner_fee_usd_month = incremental_revenue_usd_month * partner_fee_pct/100; total_cost_usd_month = partner_fee_usd_month + integration_cost_usd_month; net_usd_month = incremental_revenue_usd_month - total_cost_usd_month; verdict insufficient_uplift if uplift_multiple < 1.4, else join_partnership if net > 0, else skip_partnership.",
  };
}

export const agentPartnerConversionFitTool = {
  slug: "x402-agent-partner-conversion-fit",
  path: "/api/x402/x402-agent-partner-conversion-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Agent Partner Conversion Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-agent-partner-conversion-fit: merchants inside an agent checkout partnership convert agent purchases at 1.4-4.0x outsiders (FirstPage Sage 2 Dec), and Instant Checkout's March 2026 retirement moved agents to discovery-first traffic. Send monthly_agent_sessions=, baseline_conversion_pct=, uplift_multiple=, avg_order_value_usd=, partner_fee_pct=, integration_cost_usd_month= to price incremental orders, fees, net - and get a join/skip verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_agent_sessions: { description: "agent-originated sessions per month, integer, required" },
    baseline_conversion_pct: { description: "current conversion rate on agent sessions, percent, required" },
    uplift_multiple: { description: "expected conversion multiple inside the partnership, e.g. 1.4-4.0, required" },
    avg_order_value_usd: { description: "average order value, USD, required" },
    partner_fee_pct: { description: "platform fee on partner-channel revenue, percent, required" },
    integration_cost_usd_month: { description: "monthly integration and maintenance cost, USD, required" },
  },
  required: ["monthly_agent_sessions", "baseline_conversion_pct", "uplift_multiple", "avg_order_value_usd", "partner_fee_pct", "integration_cost_usd_month"],
  exampleQuery: {
    monthly_agent_sessions: "5000",
    baseline_conversion_pct: "2",
    uplift_multiple: "3.0",
    avg_order_value_usd: "85",
    partner_fee_pct: "5",
    integration_cost_usd_month: "400",
  },
  outputSchema: {
    type: "object",
    properties: {
      baseline_orders: { type: "number" },
      partner_orders: { type: "number" },
      incremental_orders: { type: "number" },
      incremental_revenue_usd_month: { type: "number" },
      partner_fee_usd_month: { type: "number" },
      total_cost_usd_month: { type: "number" },
      net_usd_month: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["baseline_orders", "partner_orders", "incremental_orders", "incremental_revenue_usd_month", "partner_fee_usd_month", "total_cost_usd_month", "net_usd_month", "verdict", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    baseline_orders: 100,
    partner_orders: 300,
    incremental_orders: 200,
    incremental_revenue_usd_month: 17000,
    partner_fee_usd_month: 850,
    total_cost_usd_month: 1250,
    net_usd_month: 15750,
    verdict: "join_partnership",
    money_note:
      "agent partnership: the uplift converts enough extra agent sessions to cover partner fees and integration, so the partnership nets positive - renegotiate the fee once you can prove your own agent-channel conversion",
    headline:
      "agent partnership: 5000 agent sessions at 2% baseline with 3x uplift = 200 extra orders, $17000/mo revenue minus $1250/mo fees and integration = net $15750/mo - verdict join_partnership",
    action:
      "join and wire your agent-channel analytics before signing so the next fee talk runs on your measured uplift, not the platform average",
    formula_note:
      "baseline_orders = monthly_agent_sessions * baseline_conversion_pct/100; partner_orders = baseline_orders * uplift_multiple (market benchmark 1.4x-4.0x per FirstPage Sage 2 Dec 2026); incremental_orders = partner_orders - baseline_orders; incremental_revenue_usd_month = incremental_orders * avg_order_value_usd; partner_fee_usd_month = incremental_revenue_usd_month * partner_fee_pct/100; total_cost_usd_month = partner_fee_usd_month + integration_cost_usd_month; net_usd_month = incremental_revenue_usd_month - total_cost_usd_month; verdict insufficient_uplift if uplift_multiple < 1.4, else join_partnership if net > 0, else skip_partnership.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const r = q?.[k];
      const n = Number(r);
      if (r === undefined || r === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const sessions = num("monthly_agent_sessions", { int: true, min: 1, max: 100000000 });
    if (!sessions.ok) return sessions;
    const conv = num("baseline_conversion_pct", { min: 0.01, max: 100 });
    if (!conv.ok) return conv;
    const uplift = num("uplift_multiple", { min: 0.1, max: 50 });
    if (!uplift.ok) return uplift;
    const aov = num("avg_order_value_usd", { min: 0.01, max: 1000000 });
    if (!aov.ok) return aov;
    const fee = num("partner_fee_pct", { min: 0, max: 100 });
    if (!fee.ok) return fee;
    const cost = num("integration_cost_usd_month", { min: 0, max: 10000000 });
    if (!cost.ok) return cost;
    return {
      ok: true,
      value: {
        monthly_agent_sessions: sessions.n,
        baseline_conversion_pct: conv.n,
        uplift_multiple: uplift.n,
        avg_order_value_usd: aov.n,
        partner_fee_pct: fee.n,
        integration_cost_usd_month: cost.n,
      },
    };
  },
  run(v) {
    return agentPartnerConversionFit(v);
  },
};
