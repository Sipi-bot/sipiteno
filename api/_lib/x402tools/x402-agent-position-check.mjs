// x402-agent-position-check: can this agent actually pay? Checks an agent's
// payment position before it commits to a paid call plan: free balance after
// pending commitments, total plan cost, top-up inflow over the window, max
// affordable calls, verdicts: pay / partial / skip. Offline arithmetic, no
// wallet lookup. Send wallet_balance_usdc=, price_per_call=, planned_calls=,
// pending_commitments_usd=, daily_topup_usd=, days=. $0.002 USDC on Base.
// Preview at /api/x402/x402-agent-position-check-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const agentPositionCheckTool = {
  slug: "x402-agent-position-check",
  path: "/api/x402/x402-agent-position-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Position Check",
  tags: ["agent-tools", "economics", "ai-agents"],
  description:
    "x402-agent-position-check Agent position check: can this agent pay for its call plan? Free balance after pending commitments, total plan cost, top-up inflow over the window, max affordable calls, verdicts: pay / partial / skip. Send wallet_balance_usdc=, price_per_call=, planned_calls=, pending_commitments_usd=, daily_topup_usd=, days=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    wallet_balance_usdc: { description: "agent wallet balance, USDC" },
    price_per_call: { description: "price per paid call, USDC" },
    planned_calls: { description: "calls the agent plans to make, whole number" },
    pending_commitments_usd: { description: "USDC already committed elsewhere and not yet spent" },
    daily_topup_usd: { description: "expected top-up inflow per day, USDC" },
    days: { description: "window of the plan, days, whole number" },
  },
  required: ["wallet_balance_usdc", "price_per_call", "planned_calls", "pending_commitments_usd", "daily_topup_usd", "days"],
  exampleQuery: { wallet_balance_usdc: "10", price_per_call: "0.002", planned_calls: "500", pending_commitments_usd: "2", daily_topup_usd: "0", days: "30" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "available_usd": { "type": "number" }, "plan_cost_usd": { "type": "number" }, "topup_window_usd": { "type": "number" }, "net_position_usd": { "type": "number" }, "max_affordable_calls": { "type": "number" }, "shortfall_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "verdict": "pay",
      "available_usd": 8,
      "plan_cost_usd": 1,
      "topup_window_usd": 0,
      "net_position_usd": 8,
      "max_affordable_calls": 4000,
      "shortfall_usd": 0,
      "money_note": "balance $10 minus commitments $2 = $8 available; plan 500 calls x $0.002 = $1; top-ups add $0 over 30d; net position $8; max affordable 4000 calls; verdict pay",
      "headline": "pay: plan costs $1, agent's net position is $8, leaving $7 after the plan",
      "action": "go ahead; keep a buffer of at least 3500 spare calls in case a provider reprices mid-plan"
    },
  validate(q) {
    const out = {};
    for (const k of ["wallet_balance_usdc", "price_per_call", "planned_calls", "pending_commitments_usd", "daily_topup_usd", "days"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v)) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (out.wallet_balance_usdc < 0 || out.wallet_balance_usdc > 1e9) return { ok: false, error: "wallet_balance_usdc_invalid" };
    if (out.price_per_call <= 0 || out.price_per_call > 1000) return { ok: false, error: "price_per_call_invalid" };
    if (!Number.isInteger(out.planned_calls) || out.planned_calls < 1 || out.planned_calls > 10000000) return { ok: false, error: "planned_calls_invalid" };
    if (out.pending_commitments_usd < 0 || out.pending_commitments_usd > 1e9) return { ok: false, error: "pending_commitments_usd_invalid" };
    if (out.daily_topup_usd < 0 || out.daily_topup_usd > 1e6) return { ok: false, error: "daily_topup_usd_invalid" };
    if (!Number.isInteger(out.days) || out.days < 1 || out.days > 365) return { ok: false, error: "days_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const availableUsd = r4(v.wallet_balance_usdc - v.pending_commitments_usd);
    const planCostUsd = r4(v.price_per_call * v.planned_calls);
    const topupWindowUsd = r4(v.daily_topup_usd * v.days);
    const netAvailableUsd = r4(availableUsd + topupWindowUsd);
    const maxAffordableCalls = Math.floor(netAvailableUsd / v.price_per_call);
    let verdict, headline, action;
    if (planCostUsd <= netAvailableUsd) {
      const leftover = r4(netAvailableUsd - planCostUsd);
      verdict = "pay";
      headline = `pay: plan costs $${planCostUsd}, agent's net position is $${netAvailableUsd}, leaving $${leftover} after the plan`;
      action = `go ahead; keep a buffer of at least ${Math.max(1, Math.ceil(leftover / v.price_per_call))} spare calls in case a provider reprices mid-plan`;
    } else if (netAvailableUsd > 0 && planCostUsd <= 2 * netAvailableUsd) {
      verdict = "partial";
      headline = `partial: plan costs $${planCostUsd} but the agent's net position is only $${netAvailableUsd}, enough for ${maxAffordableCalls} of ${v.planned_calls} calls`;
      action = `either cut the plan to ${maxAffordableCalls} calls now, or wait ${Math.ceil((planCostUsd - netAvailableUsd) / Math.max(v.daily_topup_usd, 1e-9))} days of top-ups at $${v.daily_topup_usd}/day before committing the full plan`;
    } else {
      verdict = "skip";
      headline = `skip: net position $${netAvailableUsd} covers only ${maxAffordableCalls} of ${v.planned_calls} calls, less than half the plan`;
      action = `do not commit; the agent needs $${r4(planCostUsd - netAvailableUsd)} more before this plan is payable, or a provider below $${r4(netAvailableUsd / v.planned_calls)}/call`;
    }
    return { ok: true, result: {
      verdict,
      available_usd: availableUsd,
      plan_cost_usd: planCostUsd,
      topup_window_usd: topupWindowUsd,
      net_position_usd: netAvailableUsd,
      max_affordable_calls: Math.max(0, maxAffordableCalls),
      shortfall_usd: verdict === "pay" ? 0 : r4(planCostUsd - netAvailableUsd),
      money_note: `balance $${v.wallet_balance_usdc} minus commitments $${v.pending_commitments_usd} = $${availableUsd} available; plan ${v.planned_calls} calls x $${v.price_per_call} = $${planCostUsd}; top-ups add $${topupWindowUsd} over ${v.days}d; net position $${netAvailableUsd}; max affordable ${Math.max(0, maxAffordableCalls)} calls; verdict ${verdict}`,
      headline,
      action,
    } };
  },
};
