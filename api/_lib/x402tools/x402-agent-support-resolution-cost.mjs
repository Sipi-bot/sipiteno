// x402-agent-support-resolution-cost: Intercom-Fin-resolution-cost analog for agentic
// economy - what does a resolved ticket cost now that AI answers part of
// them? AI resolutions x per-resolution price plus human agent time,
// returning keep_human / raise_automation / chat_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function supportResolutionCost(v) {
  const human_per_ticket_usd = round2((v.human_minutes_per_ticket / 60) * v.human_rate_usd);
  const ai_tickets = Math.round(v.tickets_per_month * (v.ai_resolution_pct / 100));
  const human_tickets = v.tickets_per_month - ai_tickets;
  const ai_cost_usd = round2(ai_tickets * v.ai_cost_per_resolution_usd);
  const human_cost_usd = round2(human_tickets * (v.human_minutes_per_ticket / 60) * v.human_rate_usd);
  const total_monthly_usd = round2(ai_cost_usd + human_cost_usd);
  const blended_per_ticket_usd = round2(total_monthly_usd / v.tickets_per_month);
  const human_only_usd = round2(v.tickets_per_month * (v.human_minutes_per_ticket / 60) * v.human_rate_usd);
  const saved_usd = round2(human_only_usd - total_monthly_usd);
  let verdict;
  if (v.ai_cost_per_resolution_usd > human_per_ticket_usd) verdict = "keep_human";
  else if (saved_usd >= 1000 && v.ai_resolution_pct < 70) verdict = "raise_automation";
  else verdict = "chat_healthy";
  const copy = {
    keep_human: {
      money_note: "support: AI resolution costs more than human time at this ticket mix - automation is paying a premium for the easy tickets",
      action: "keep humans on the queue and negotiate AI pricing or drop AI only where it genuinely beats the cost per resolution",
    },
    raise_automation: {
      money_note: `support: AI resolves ${v.ai_resolution_pct} percent of tickets at ${v.ai_cost_per_resolution_usd.toFixed(2)} USD while human time costs ${human_per_ticket_usd.toFixed(2)} USD per ticket - every point moved to AI saves real payroll`,
      action: "raise AI resolution toward 70 percent with better help-center grounding and keep humans on escalations only",
    },
    chat_healthy: {
      money_note: "support: automation rate and cost per resolution are at a healthy balance",
      action: "no action needed; re-check when ticket volume or AI pricing changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month blended ${blended_per_ticket_usd.toFixed(2)} per ticket - AI resolution at ${v.ai_resolution_pct} percent already saves ${saved_usd.toFixed(2)}`;
  return {
    ai_tickets,
    human_tickets,
    ai_cost_usd,
    human_cost_usd,
    total_monthly_usd,
    blended_per_ticket_usd,
    human_only_usd,
    saved_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const supportResolutionCostTool = {
  slug: "x402-agent-support-resolution-cost",
  path: "/api/x402/x402-agent-support-resolution-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Support Resolution Cost",
  tags: ["agent-tools", "support", "cost"],
  description:
    "x402-agent-support-resolution-cost: what does one resolved support ticket cost now that AI answers part of them? AI resolutions x per-resolution price plus human agent minutes and rate, with savings vs human-only support, returning keep_human / raise_automation / chat_healthy. Params: tickets_per_month= (required), ai_resolution_pct=, ai_cost_per_resolution_usd=, human_minutes_per_ticket=, human_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    tickets_per_month: { description: "support tickets per month, required" },
    ai_resolution_pct: { description: "percent resolved by AI 0-100, default 40" },
    ai_cost_per_resolution_usd: { description: "AI price per resolution, default 0.99" },
    human_minutes_per_ticket: { description: "human handling minutes per ticket, default 12" },
    human_rate_usd: { description: "support agent hourly rate, default 25" },
  },
  required: ["tickets_per_month"],
  exampleQuery: {
    tickets_per_month: "800",
    ai_resolution_pct: "40",
    ai_cost_per_resolution_usd: "0.99",
    human_minutes_per_ticket: "12",
    human_rate_usd: "25",
  },
  outputSchema: { type: "object", properties: { ai_tickets: { type: "number" }, human_tickets: { type: "number" }, ai_cost_usd: { type: "number" }, human_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, blended_per_ticket_usd: { type: "number" }, human_only_usd: { type: "number" }, saved_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "saved_usd"] },
  outputExample: {
    ai_tickets: 320,
    human_tickets: 480,
    ai_cost_usd: 316.8,
    human_cost_usd: 2400,
    total_monthly_usd: 2716.8,
    blended_per_ticket_usd: 3.4,
    human_only_usd: 4000,
    saved_usd: 1283.2,
    verdict: "raise_automation",
    money_note: "support: AI resolves 40 percent of tickets at 0.99 USD while human time costs 5.00 USD per ticket - every point moved to AI saves real payroll",
    headline: "raise_automation: 2716.80 USD/month blended 3.40 per ticket - AI resolution at 40 percent already saves 1283.20",
    action: "raise AI resolution toward 70 percent with better help-center grounding and keep humans on escalations only",
  },
  validate(q) {
    const tickets_per_month = Number(q?.tickets_per_month);
    if (!Number.isInteger(tickets_per_month) || tickets_per_month < 1) return { ok: false, error: "TICKETS_PER_MONTH_INVALID (integer >= 1)" };
    const ai_resolution_pct = q.ai_resolution_pct !== undefined && q.ai_resolution_pct !== "" ? Number(q.ai_resolution_pct) : 40;
    if (!Number.isFinite(ai_resolution_pct) || ai_resolution_pct < 0 || ai_resolution_pct > 100) return { ok: false, error: "AI_RESOLUTION_PCT_INVALID (number 0-100)" };
    const ai_cost_per_resolution_usd = q.ai_cost_per_resolution_usd !== undefined && q.ai_cost_per_resolution_usd !== "" ? Number(q.ai_cost_per_resolution_usd) : 0.99;
    if (!Number.isFinite(ai_cost_per_resolution_usd) || ai_cost_per_resolution_usd <= 0) return { ok: false, error: "AI_COST_PER_RESOLUTION_USD_INVALID (positive number)" };
    const human_minutes_per_ticket = q.human_minutes_per_ticket !== undefined && q.human_minutes_per_ticket !== "" ? Number(q.human_minutes_per_ticket) : 12;
    if (!Number.isFinite(human_minutes_per_ticket) || human_minutes_per_ticket <= 0) return { ok: false, error: "HUMAN_MINUTES_PER_TICKET_INVALID (positive number)" };
    const human_rate_usd = q.human_rate_usd !== undefined && q.human_rate_usd !== "" ? Number(q.human_rate_usd) : 25;
    if (!Number.isFinite(human_rate_usd) || human_rate_usd <= 0) return { ok: false, error: "HUMAN_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { tickets_per_month, ai_resolution_pct, ai_cost_per_resolution_usd, human_minutes_per_ticket, human_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return supportResolutionCost(w.value);
  },
};

export default supportResolutionCostTool;
