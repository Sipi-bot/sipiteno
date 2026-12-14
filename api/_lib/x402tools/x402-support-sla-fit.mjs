// x402-support-sla-fit: before a support-led SaaS promises a priority SLA tier
// (the Intercom/Zendesk "fast lane" upsell), price the promise like a CFO:
// extra staffing to cut first response from today's average to the SLA target,
// premium revenue from the customers who actually pay for priority, and the
// churn the SLA saves at enterprise accounts. One call answers "does the tier
// pay for its staffing, or is the promise a margin trap":
// sell_sla_tier / offer_free_fast_lane / dont_promise. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function supportVerdict(staffing_delta_usd, net_sla_profit_usd) {
  if (!(staffing_delta_usd > 0)) return "offer_free_fast_lane";
  if (net_sla_profit_usd < 0) return "dont_promise";
  if (net_sla_profit_usd === 0) return "offer_free_fast_lane";
  return "sell_sla_tier";
}

export function supportSlaFit({ tickets_monthly, avg_first_response_minutes, sla_target_minutes, staffing_cost_per_ticket_usd, sla_price_premium_usd, take_rate_pct, churn_penalty_pct_optional } = {}) {
  const tickets = Number(tickets_monthly);
  const avg = Number(avg_first_response_minutes);
  const target = Number(sla_target_minutes);
  const cost = Number(staffing_cost_per_ticket_usd);
  const premium = Number(sla_price_premium_usd);
  const take = Number(take_rate_pct);
  const penalty = Number(churn_penalty_pct_optional) || 0;

  const overage_ratio = avg > target ? (avg - target) / target : 0;
  const current_overage_pct = r2(overage_ratio * 100);
  const staffing_delta_usd = r2(tickets * cost * overage_ratio);
  const priority_tickets = r4((tickets * take) / 100);
  const premium_revenue_usd = r2(priority_tickets * premium);
  const churn_saved_usd = r2((premium_revenue_usd * penalty) / 100);
  const net_sla_profit_usd = r2(premium_revenue_usd + churn_saved_usd - staffing_delta_usd);
  const premium_coverage = staffing_delta_usd > 0 ? r2(premium_revenue_usd / staffing_delta_usd) : 0;
  const verdict = supportVerdict(staffing_delta_usd, net_sla_profit_usd);

  const copy = {
    sell_sla_tier: {
      money_note: "support sla fit: the priority premium plus the churn it prevents at enterprise accounts more than pays the extra staffing the SLA target demands - the tier is margin-positive, so sell it",
      headline: `sell_sla_tier: ${tickets} tickets/month need ${staffing_delta_usd.toFixed(2)} USD/month extra staffing to cut first response from ${avg} to ${target} minutes - ${priority_tickets} priority tickets pay ${premium_revenue_usd.toFixed(2)} USD premium plus ${churn_saved_usd.toFixed(2)} USD churn saved, net ${net_sla_profit_usd.toFixed(2)} USD/month`,
      action: "sell the SLA tier at the quoted premium; re-run with the real take rate after one quarter on sale, since the margin only clears if the paying share holds",
    },
    offer_free_fast_lane: {
      money_note: staffing_delta_usd <= 0
        ? "support sla fit: current first response already beats the SLA target, so the promise costs zero extra staffing - give the fast lane away as retention instead of charging for it"
        : "support sla fit: the premium revenue plus churn saved exactly covers the extra staffing - zero margin, zero trap, so do not charge for the promise until the premium moves",
      headline: staffing_delta_usd <= 0
        ? `offer_free_fast_lane: ${tickets} tickets/month already answer in ${avg} minutes against a ${target}-minute SLA, so extra staffing is 0.00 USD/month - any premium on top would be charging for a promise the team already keeps`
        : `offer_free_fast_lane: ${tickets} tickets/month need ${staffing_delta_usd.toFixed(2)} USD/month extra staffing, and ${priority_tickets} priority tickets pay ${premium_revenue_usd.toFixed(2)} USD premium plus ${churn_saved_usd.toFixed(2)} USD churn saved - net ${net_sla_profit_usd.toFixed(2)} USD/month, exactly breakeven`,
      action: staffing_delta_usd <= 0
        ? "keep the fast lane free and use it as a retention lever on renewal calls; re-run only if ticket volume grows enough to push the average past the target"
        : "hold the SLA out as a free fast lane rather than a paid tier; re-run after raising the premium or the take rate, since breakeven pricing pays nobody for the risk",
    },
    dont_promise: {
      money_note: "support sla fit: the premium revenue plus churn saved cannot cover the staffing delta the SLA target demands - the promise is a margin trap, so do not put the number on the pricing page",
      headline: `dont_promise: ${tickets} tickets/month need ${staffing_delta_usd.toFixed(2)} USD/month extra staffing to cut first response from ${avg} to ${target} minutes - ${priority_tickets} priority tickets pay ${premium_revenue_usd.toFixed(2)} USD premium plus ${churn_saved_usd.toFixed(2)} USD churn saved, net ${net_sla_profit_usd.toFixed(2)} USD/month`,
      action: "do not promise the SLA target; either raise the premium, soften the target minutes, or fix baseline first response first, then re-run before the tier ships",
    },
  };

  const chosen = copy[verdict];

  return {
    staffing_delta_usd,
    current_overage_pct,
    priority_tickets,
    premium_revenue_usd,
    churn_saved_usd,
    net_sla_profit_usd,
    premium_coverage,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const supportSlaFitTool = {
  slug: "x402-support-sla-fit",
  path: "/api/x402/x402-support-sla-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Support SLA Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-support-sla-fit prices a priority-support SLA tier before it ships: staffing delta to hit the SLA target, premium revenue from priority takers, churn saved at enterprise accounts, net margin. Verdict sell_sla_tier / offer_free_fast_lane / dont_promise. Pure math, no network. $0.002 on Base. Params: tickets_monthly, avg_first_response_minutes, sla_target_minutes, staffing_cost_per_ticket_usd, sla_price_premium_usd, take_rate_pct (required); churn_penalty_pct_optional.",
  params: {
    tickets_monthly: { description: "support tickets handled per month, required, integer >= 1" },
    avg_first_response_minutes: { description: "current average first response time in minutes, required, > 0" },
    sla_target_minutes: { description: "SLA first-response target in minutes, required, > 0" },
    staffing_cost_per_ticket_usd: { description: "support cost per ticket in USD, required, > 0" },
    sla_price_premium_usd: { description: "per-ticket premium paid for the priority tier in USD, required, >= 0" },
    take_rate_pct: { description: "share of tickets from customers who pay the priority premium, in %, required, 0-100" },
    churn_penalty_pct_optional: { description: "share of premium revenue lost to churn when the SLA is missed, in %, default 0" },
  },
  required: ["tickets_monthly", "avg_first_response_minutes", "sla_target_minutes", "staffing_cost_per_ticket_usd", "sla_price_premium_usd", "take_rate_pct"],
  exampleQuery: {
    tickets_monthly: "5000",
    avg_first_response_minutes: "6",
    sla_target_minutes: "4",
    staffing_cost_per_ticket_usd: "3.2",
    sla_price_premium_usd: "4",
    take_rate_pct: "50",
    churn_penalty_pct_optional: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      staffing_delta_usd: { type: "number" },
      current_overage_pct: { type: "number" },
      priority_tickets: { type: "number" },
      premium_revenue_usd: { type: "number" },
      churn_saved_usd: { type: "number" },
      net_sla_profit_usd: { type: "number" },
      premium_coverage: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["staffing_delta_usd", "current_overage_pct", "priority_tickets", "premium_revenue_usd", "churn_saved_usd", "net_sla_profit_usd", "premium_coverage", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "staffing_delta_usd": 8000,
      "current_overage_pct": 50,
      "priority_tickets": 2500,
      "premium_revenue_usd": 10000,
      "churn_saved_usd": 2500,
      "net_sla_profit_usd": 4500,
      "premium_coverage": 1.25,
      "verdict": "sell_sla_tier",
      "money_note": "support sla fit: the priority premium plus the churn it prevents at enterprise accounts more than pays the extra staffing the SLA target demands - the tier is margin-positive, so sell it",
      "headline": "sell_sla_tier: 5000 tickets/month need 8000.00 USD/month extra staffing to cut first response from 6 to 4 minutes - 2500 priority tickets pay 10000.00 USD premium plus 2500.00 USD churn saved, net 4500.00 USD/month",
      "action": "sell the SLA tier at the quoted premium; re-run with the real take rate after one quarter on sale, since the margin only clears if the paying share holds"
    },
  validate(q) {
    if (q?.tickets_monthly === undefined || String(q.tickets_monthly).trim() === "") return { ok: false, error: "TICKETS_MONTHLY_REQUIRED" };
    const tickets = Number(q.tickets_monthly);
    if (!Number.isInteger(tickets) || tickets < 1) return { ok: false, error: "TICKETS_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.avg_first_response_minutes === undefined || String(q.avg_first_response_minutes).trim() === "") return { ok: false, error: "AVG_FIRST_RESPONSE_MINUTES_REQUIRED" };
    const avg = Number(q.avg_first_response_minutes);
    if (!Number.isFinite(avg) || avg <= 0) return { ok: false, error: "AVG_FIRST_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)" };
    if (q?.sla_target_minutes === undefined || String(q.sla_target_minutes).trim() === "") return { ok: false, error: "SLA_TARGET_MINUTES_REQUIRED" };
    const target = Number(q.sla_target_minutes);
    if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "SLA_TARGET_MINUTES_INVALID (POSITIVE NUMBER)" };
    if (q?.staffing_cost_per_ticket_usd === undefined || String(q.staffing_cost_per_ticket_usd).trim() === "") return { ok: false, error: "STAFFING_COST_PER_TICKET_USD_REQUIRED" };
    const cost = Number(q.staffing_cost_per_ticket_usd);
    if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "STAFFING_COST_PER_TICKET_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.sla_price_premium_usd === undefined || String(q.sla_price_premium_usd).trim() === "") return { ok: false, error: "SLA_PRICE_PREMIUM_USD_REQUIRED" };
    const premium = Number(q.sla_price_premium_usd);
    if (!Number.isFinite(premium) || premium < 0) return { ok: false, error: "SLA_PRICE_PREMIUM_USD_INVALID (NON-NEGATIVE NUMBER)" };
    if (q?.take_rate_pct === undefined || String(q.take_rate_pct).trim() === "") return { ok: false, error: "TAKE_RATE_PCT_REQUIRED" };
    const take = Number(q.take_rate_pct);
    if (!Number.isFinite(take) || take < 0 || take > 100) return { ok: false, error: "TAKE_RATE_PCT_INVALID (NUMBER 0-100)" };
    const penaltyRaw = q.churn_penalty_pct_optional;
    if (penaltyRaw !== undefined && String(penaltyRaw).trim() !== "") {
      const penalty = Number(penaltyRaw);
      if (!Number.isFinite(penalty) || penalty < 0 || penalty > 100) return { ok: false, error: "CHURN_PENALTY_PCT_OPTIONAL_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      tickets_monthly: tickets,
      avg_first_response_minutes: avg,
      sla_target_minutes: target,
      staffing_cost_per_ticket_usd: cost,
      sla_price_premium_usd: premium,
      take_rate_pct: take,
      churn_penalty_pct_optional: penaltyRaw === undefined || String(penaltyRaw).trim() === "" ? 0 : Number(penaltyRaw),
    } };
  },
  async run(v) {
    return supportSlaFit(v);
  },
};

export default supportSlaFitTool;
