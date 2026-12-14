// x402-agent-helpdesk-cost: Zendesk/Intercom-bill-shock analog for agentic
// economy - what does the support desk cost per ticket? Seats plus agent
// minutes after deflection against the ticket volume, with deflect_more /
// tweak_macros / helpdesk_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function helpdeskCost(v) {
  const seat_cost_usd = round2(v.seats * v.seat_cost_usd);
  const handled_tickets = Math.round(v.tickets_per_month * (1 - v.deflection_pct / 100));
  const agent_hours = round2((handled_tickets * v.minutes_per_ticket) / 60);
  const labor_cost_usd = round2(agent_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(seat_cost_usd + labor_cost_usd);
  const per_ticket_usd = round2(total_monthly_usd / v.tickets_per_month);
  let verdict;
  if (labor_cost_usd > 2000) verdict = "deflect_more";
  else if (total_monthly_usd > 500) verdict = "tweak_macros";
  else verdict = "helpdesk_healthy";
  const copy = {
    deflect_more: {
      money_note: "helpdesk: agent minutes cost more than four figures' worth of tooling - deflection is the only lever that moves this bill",
      action: "point the top 5 repeat tickets at an agent-drafted macro or FAQ answer and re-score deflection",
    },
    tweak_macros: {
      money_note: "helpdesk: hundreds per month in seat fees and handling minutes - macros and shortcuts are the cheap fix",
      action: "build macros for the 3 most common ticket types and cut minutes-per-ticket before adding seats",
    },
    helpdesk_healthy: {
      money_note: "helpdesk: cost per ticket is healthy at this volume",
      action: "no action needed; re-check when ticket volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.tickets_per_month} tickets (${per_ticket_usd.toFixed(2)} USD/ticket, ${handled_tickets} handled)`;
  return {
    seat_cost_usd,
    handled_tickets,
    agent_hours,
    labor_cost_usd,
    total_monthly_usd,
    per_ticket_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const helpdeskCostTool = {
  slug: "x402-agent-helpdesk-cost",
  path: "/api/x402/x402-agent-helpdesk-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Helpdesk Cost",
  tags: ["agent-tools", "support", "cost"],
  description:
    "x402-agent-helpdesk-cost: what does the support desk cost per ticket? Seats x price plus agent handling minutes after deflection x rate, returning per-ticket USD and deflect_more / tweak_macros / helpdesk_healthy. Params: tickets_per_month=, seats= (required), seat_cost_usd=, deflection_pct=, minutes_per_ticket=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    tickets_per_month: { description: "tickets opened per month, required" },
    seats: { description: "agent seats on the helpdesk, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 19" },
    deflection_pct: { description: "percent tickets deflected 0-100, default 30" },
    minutes_per_ticket: { description: "agent minutes per handled ticket, default 12" },
    hourly_rate_usd: { description: "agent hourly rate, default 35" },
  },
  required: ["tickets_per_month", "seats"],
  exampleQuery: {
    tickets_per_month: "800",
    seats: "5",
    seat_cost_usd: "19",
    deflection_pct: "30",
    minutes_per_ticket: "12",
    hourly_rate_usd: "35",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, handled_tickets: { type: "number" }, agent_hours: { type: "number" }, labor_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_ticket_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_ticket_usd"] },
  outputExample: {
    seat_cost_usd: 95,
    handled_tickets: 560,
    agent_hours: 112,
    labor_cost_usd: 3920,
    total_monthly_usd: 4015,
    per_ticket_usd: 5.02,
    verdict: "deflect_more",
    money_note: "helpdesk: agent minutes cost more than four figures' worth of tooling - deflection is the only lever that moves this bill",
    headline: "deflect_more: 4015.00 USD/month across 800 tickets (5.02 USD/ticket, 560 handled)",
    action: "point the top 5 repeat tickets at an agent-drafted macro or FAQ answer and re-score deflection",
  },
  validate(q) {
    const tickets_per_month = Number(q?.tickets_per_month);
    if (!Number.isInteger(tickets_per_month) || tickets_per_month < 1) return { ok: false, error: "TICKETS_PER_MONTH_INVALID (integer >= 1)" };
    const seats = Number(q.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 19;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const deflection_pct = q.deflection_pct !== undefined && q.deflection_pct !== "" ? Number(q.deflection_pct) : 30;
    if (!Number.isFinite(deflection_pct) || deflection_pct < 0 || deflection_pct > 100) return { ok: false, error: "DEFLECTION_PCT_INVALID (number 0-100)" };
    const minutes_per_ticket = q.minutes_per_ticket !== undefined && q.minutes_per_ticket !== "" ? Number(q.minutes_per_ticket) : 12;
    if (!Number.isFinite(minutes_per_ticket) || minutes_per_ticket < 0) return { ok: false, error: "MINUTES_PER_TICKET_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 35;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { tickets_per_month, seats, seat_cost_usd, deflection_pct, minutes_per_ticket, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return helpdeskCost(w.value);
  },
};

export default helpdeskCostTool;
