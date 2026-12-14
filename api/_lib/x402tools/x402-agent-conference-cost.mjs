// x402-agent-conference-cost: event-ticket spend analog for agentic economy -
// what does one attendee who actually shows up cost? Tickets x price with
// no-show waste, returning trim_sponsorship / sell_internals /
// conference_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function conferenceCost(v) {
  const ticket_cost_usd = round2(v.tickets_per_event * v.price_per_ticket_usd);
  const booth_monthly_usd = round2(v.booth_cost_usd / v.events_per_month);
  const total_monthly_usd = round2(ticket_cost_usd + booth_monthly_usd);
  const attendees = Math.max(1, Math.round(v.tickets_per_event * (1 - v.no_show_pct / 100) * v.events_per_month));
  const no_show_waste_usd = round2(v.events_per_month * v.tickets_per_event * (v.no_show_pct / 100) * v.price_per_ticket_usd);
  const per_attendee_usd = round2(total_monthly_usd / attendees);
  let verdict;
  if (v.no_show_pct >= 25) verdict = "trim_sponsorship";
  else if (per_attendee_usd > 800) verdict = "sell_internals";
  else verdict = "conference_healthy";
  const copy = {
    trim_sponsorship: {
      money_note: "conference: a quarter or more of tickets never walk through the door - the bill pays for empty chairs",
      action: "buy fewer tickets closer to the event date and hand spares to customers instead of the shelf",
    },
    sell_internals: {
      money_note: "conference: cost per attendee is over eight hundred a month - the booth floor pays for badge selfies",
      action: "cut the booth to a co-exhibit slot and measure pipeline per event before re-booking",
    },
    conference_healthy: {
      money_note: "conference: no-show share and cost per attendee are in a sane band",
      action: "no action needed; re-check after the next event season",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${attendees} attendees (${per_attendee_usd.toFixed(2)} each, ${no_show_waste_usd.toFixed(2)} on no-shows)`;
  return {
    ticket_cost_usd,
    booth_monthly_usd,
    attendees,
    no_show_waste_usd,
    per_attendee_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const conferenceCostTool = {
  slug: "x402-agent-conference-cost",
  path: "/api/x402/x402-agent-conference-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Conference Cost",
  tags: ["agent-tools", "marketing", "cost"],
  description:
    "x402-agent-conference-cost: what does one attendee who actually shows up cost? Tickets x price plus booth amortization with no-show waste, returning cost per attendee and trim_sponsorship / sell_internals / conference_healthy. Params: tickets_per_event=, events_per_month= (required), price_per_ticket_usd=, booth_cost_usd=, no_show_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    events_per_month: { description: "events amortized per month, required" },
    tickets_per_event: { description: "tickets bought per event, default 4" },
    price_per_ticket_usd: { description: "price per ticket, default 800" },
    booth_cost_usd: { description: "booth or sponsorship cost per event, default 5000" },
    no_show_pct: { description: "percent of ticket holders not attending 0-100, default 15" },
  },
  required: ["events_per_month"],
  exampleQuery: {
    events_per_month: "1",
    tickets_per_event: "4",
    price_per_ticket_usd: "800",
    booth_cost_usd: "5000",
    no_show_pct: "30",
  },
  outputSchema: { type: "object", properties: { ticket_cost_usd: { type: "number" }, booth_monthly_usd: { type: "number" }, attendees: { type: "number" }, no_show_waste_usd: { type: "number" }, per_attendee_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_attendee_usd"] },
  outputExample: {
    ticket_cost_usd: 3200,
    booth_monthly_usd: 5000,
    attendees: 3,
    no_show_waste_usd: 960,
    per_attendee_usd: 2733.33,
    total_monthly_usd: 8200,
    verdict: "trim_sponsorship",
    money_note: "conference: a quarter or more of tickets never walk through the door - the bill pays for empty chairs",
    headline: "trim_sponsorship: 8200.00 USD/month across 3 attendees (2733.33 each, 960.00 on no-shows)",
    action: "buy fewer tickets closer to the event date and hand spares to customers instead of the shelf",
  },
  validate(q) {
    const events_per_month = Number(q?.events_per_month);
    if (!Number.isInteger(events_per_month) || events_per_month < 1) return { ok: false, error: "EVENTS_PER_MONTH_INVALID (integer >= 1)" };
    const tickets_per_event = q.tickets_per_event !== undefined && q.tickets_per_event !== "" ? Number(q.tickets_per_event) : 4;
    if (!Number.isInteger(tickets_per_event) || tickets_per_event < 1) return { ok: false, error: "TICKETS_PER_EVENT_INVALID (integer >= 1)" };
    const price_per_ticket_usd = q.price_per_ticket_usd !== undefined && q.price_per_ticket_usd !== "" ? Number(q.price_per_ticket_usd) : 800;
    if (!Number.isFinite(price_per_ticket_usd) || price_per_ticket_usd <= 0) return { ok: false, error: "PRICE_PER_TICKET_USD_INVALID (positive number)" };
    const booth_cost_usd = q.booth_cost_usd !== undefined && q.booth_cost_usd !== "" ? Number(q.booth_cost_usd) : 5000;
    if (!Number.isFinite(booth_cost_usd) || booth_cost_usd < 0) return { ok: false, error: "BOOTH_COST_USD_INVALID (number >= 0)" };
    const no_show_pct = q.no_show_pct !== undefined && q.no_show_pct !== "" ? Number(q.no_show_pct) : 15;
    if (!Number.isFinite(no_show_pct) || no_show_pct < 0 || no_show_pct > 100) return { ok: false, error: "NO_SHOW_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { events_per_month, tickets_per_event, price_per_ticket_usd, booth_cost_usd, no_show_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return conferenceCost(w.value);
  },
};

export default conferenceCostTool;
