// x402-machine-paywall-fit: should a site charge AI agents for access
// instead of serving them free? The infra cost agents generate today, the
// revenue a per-request machine paywall would collect, the overhead of
// running it and a verdict, returning add_paywall / tune_price / keep_free.

const round2 = (n) => Math.round(n * 100) / 100;

function machinePaywallFit(v) {
  const infra_month_usd = round2(v.agent_requests_month / 1000 * v.infra_cost_per_1000_usd);
  const paid_requests_month = Math.round(v.agent_requests_month * v.pay_share_pct / 100);
  const paywall_revenue_month_usd = round2(paid_requests_month / 1000 * v.price_per_1000_usd);
  const overhead_month_usd = round2(v.overhead_usd_month);
  const paywall_profit_month_usd = round2(paywall_revenue_month_usd - overhead_month_usd);
  let verdict;
  if (paywall_profit_month_usd <= 0) verdict = "keep_free";
  else if (paywall_profit_month_usd < 0.3 * infra_month_usd) verdict = "tune_price";
  else verdict = "add_paywall";
  const copy = {
    keep_free: {
      money_note:
        "machine paywall fit: at the expected pay rate the paywall collects less than it costs to run - agents are a cost you eat, not a market yet",
      action:
        "keep serving free for now, tag agent traffic in your logs by user agent, and re-run this tool when either the pay share or your request volume doubles",
    },
    tune_price: {
      money_note:
        "machine paywall fit: the paywall pays for itself but barely dents the agent infra bill - the price or the pay rate is set too low for the traffic you serve",
      action:
        "raise price_per_1000 toward what a human reader session is worth, or gate only your most expensive endpoints first, then re-run this tool to watch profit clear 30% of the infra bill",
    },
    add_paywall: {
      money_note:
        "machine paywall fit: agents would pay more than they cost - the same traffic that is a bill today becomes a revenue line, that is the whole game",
      action:
        "turn on a paid machine tier for agent user agents with a free preview quota, publish the price in your robots and well-known files so agents can discover it, and re-run this tool monthly with real pay rates",
    },
  };
  const headline = `machine paywall fit: ${v.agent_requests_month} agent requests/month cost ${infra_month_usd} USD in infra today; a paywall at ${v.price_per_1000_usd} USD per 1000 with ${v.pay_share_pct}% paying would collect ${paywall_revenue_month_usd} USD for ${paywall_profit_month_usd} USD monthly profit after overhead`;
  return {
    infra_month_usd,
    paid_requests_month,
    paywall_revenue_month_usd,
    paywall_profit_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "infra_month_usd = agent_requests_month/1000 * infra_cost_per_1000_usd; paid_requests_month = agent_requests_month * pay_share_pct/100; paywall_revenue_month_usd = paid_requests_month/1000 * price_per_1000_usd; paywall_profit_month_usd = paywall_revenue_month_usd - overhead_usd_month; verdict = keep_free if paywall_profit_month_usd <= 0, tune_price if paywall_profit_month_usd < 0.3 * infra_month_usd, else add_paywall.",
  };
}

export const machinePaywallFitTool = {
  slug: "x402-machine-paywall-fit",
  path: "/api/x402/x402-machine-paywall-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Machine Paywall Fit",
  tags: ["agent-tools", "agentic-commerce", "monetization"],
  description:
    "x402-machine-paywall-fit: should a site charge AI agents for access instead of serving them free? The infra cost agents generate today, the revenue a per-request machine paywall would collect, the overhead of running it and a verdict, returning add_paywall / tune_price / keep_free. Params: agent_requests_month=, infra_cost_per_1000_usd=, price_per_1000_usd=, pay_share_pct=, overhead_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    agent_requests_month: { description: "AI agent requests your site serves per month, required" },
    infra_cost_per_1000_usd: { description: "USD infra cost per 1000 requests served, required" },
    price_per_1000_usd: { description: "USD you would charge agents per 1000 requests, required" },
    pay_share_pct: { description: "percent of agent traffic expected to accept the paid tier, 0-100, required" },
    overhead_usd_month: { description: "USD monthly cost of running the paywall (verification, support, abuse), required" },
  },
  required: [
    "agent_requests_month",
    "infra_cost_per_1000_usd",
    "price_per_1000_usd",
    "pay_share_pct",
    "overhead_usd_month",
  ],
  exampleQuery: {
    agent_requests_month: "5000000",
    infra_cost_per_1000_usd: "0.01",
    price_per_1000_usd: "0.05",
    pay_share_pct: "40",
    overhead_usd_month: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      infra_month_usd: { type: "number" },
      paid_requests_month: { type: "number" },
      paywall_revenue_month_usd: { type: "number" },
      paywall_profit_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "paywall_profit_month_usd"],
  },
  outputExample: {
    infra_month_usd: 50,
    paid_requests_month: 2000000,
    paywall_revenue_month_usd: 100,
    paywall_profit_month_usd: 85,
    verdict: "add_paywall",
    money_note:
      "machine paywall fit: agents would pay more than they cost - the same traffic that is a bill today becomes a revenue line, that is the whole game",
    headline:
      "machine paywall fit: 5000000 agent requests/month cost 50 USD in infra today; a paywall at 0.05 USD per 1000 with 40% paying would collect 100 USD for 85 USD monthly profit after overhead",
    action:
      "turn on a paid machine tier for agent user agents with a free preview quota, publish the price in your robots and well-known files so agents can discover it, and re-run this tool monthly with real pay rates",
    formula_note:
      "infra_month_usd = agent_requests_month/1000 * infra_cost_per_1000_usd; paid_requests_month = agent_requests_month * pay_share_pct/100; paywall_revenue_month_usd = paid_requests_month/1000 * price_per_1000_usd; paywall_profit_month_usd = paywall_revenue_month_usd - overhead_usd_month; verdict = keep_free if paywall_profit_month_usd <= 0, tune_price if paywall_profit_month_usd < 0.3 * infra_month_usd, else add_paywall.",
  },
  validate(q) {
    const agent_requests_month = Number(q?.agent_requests_month);
    if (!Number.isInteger(agent_requests_month) || agent_requests_month < 0) return { ok: false, error: "AGENT_REQUESTS_MONTH_INVALID (integer >= 0)" };
    const infra_cost_per_1000_usd = Number(q?.infra_cost_per_1000_usd);
    if (!Number.isFinite(infra_cost_per_1000_usd) || infra_cost_per_1000_usd < 0) return { ok: false, error: "INFRA_COST_PER_1000_USD_INVALID (number >= 0)" };
    const price_per_1000_usd = Number(q?.price_per_1000_usd);
    if (!Number.isFinite(price_per_1000_usd) || price_per_1000_usd < 0) return { ok: false, error: "PRICE_PER_1000_USD_INVALID (number >= 0)" };
    const pay_share_pct = Number(q?.pay_share_pct);
    if (!Number.isFinite(pay_share_pct) || pay_share_pct < 0 || pay_share_pct > 100) return { ok: false, error: "PAY_SHARE_PCT_INVALID (number 0-100)" };
    const overhead_usd_month = Number(q?.overhead_usd_month);
    if (!Number.isFinite(overhead_usd_month) || overhead_usd_month < 0) return { ok: false, error: "OVERHEAD_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        agent_requests_month,
        infra_cost_per_1000_usd,
        price_per_1000_usd,
        pay_share_pct,
        overhead_usd_month,
      },
    };
  },
  run(v) {
    const check = machinePaywallFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return machinePaywallFit(check.value);
  },
};
