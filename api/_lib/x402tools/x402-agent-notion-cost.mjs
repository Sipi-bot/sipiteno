// x402-agent-notion-cost: Notion analog for agentic economy - what does
// knowledge-base sprawl cost in seats and guests nobody uses? Seats x price
// plus guest bloat, returning cut_guests / archive_spaces / notion_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function notionCost(v) {
  const seat_cost_usd = round2(v.seats * v.seat_cost_usd);
  const guest_cost_usd = round2(v.guests * v.guest_cost_usd);
  const total_monthly_usd = round2(seat_cost_usd + guest_cost_usd);
  const seat_waste_usd = round2(seat_cost_usd * (1 - v.active_seats_pct / 100));
  let verdict;
  if (v.guests > v.seats) verdict = "cut_guests";
  else if (seat_waste_usd >= 100 && (seat_waste_usd / total_monthly_usd) * 100 > 30) verdict = "archive_spaces";
  else verdict = "notion_healthy";
  const copy = {
    cut_guests: {
      money_note: "notion: guests pile up from one-off invites and bill like teammates - more guests than seats means the workspace leaks",
      action: "expire guests older than 90 days and move shared pages to public links where a login is not needed",
    },
    archive_spaces: {
      money_note: "notion: seats idle past 30 percent are paying for a museum - archive dead spaces before adding seats",
      action: "archive spaces untouched for 120 days and reassign seats inactive for 60 days",
    },
    notion_healthy: {
      money_note: "notion: seats and guests both match real usage",
      action: "no action needed; re-check when a new team joins the workspace",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.seats} seats + ${v.guests} guests (${seat_waste_usd.toFixed(2)} seat waste)`;
  return {
    seat_cost_usd,
    guest_cost_usd,
    total_monthly_usd,
    seat_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const notionCostTool = {
  slug: "x402-agent-notion-cost",
  path: "/api/x402/x402-agent-notion-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Notion Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-notion-cost: what does knowledge-base sprawl cost in seats and guests nobody uses? Seats x price plus guest bloat, returning cut_guests / archive_spaces / notion_healthy. Params: seats=, guests= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid workspace seats, required" },
    guests: { description: "guest accounts, required" },
    seat_cost_usd: { description: "per-seat cost USD, default 10" },
    guest_cost_usd: { description: "per-guest cost USD, default 8" },
    active_seats_pct: { description: "percent of seats active in 30 days, default 65" },
  },
  required: ["seats", "guests"],
  exampleQuery: {
    seats: "30",
    guests: "45",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, guest_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, seat_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    seat_cost_usd: 300,
    guest_cost_usd: 360,
    total_monthly_usd: 660,
    seat_waste_usd: 105,
    verdict: "cut_guests",
    money_note: "notion: guests pile up from one-off invites and bill like teammates - more guests than seats means the workspace leaks",
    headline: "cut_guests: 660.00 USD/month on 30 seats + 45 guests (105.00 seat waste)",
    action: "expire guests older than 90 days and move shared pages to public links where a login is not needed",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const guests = Number(q?.guests);
    if (!Number.isInteger(guests) || guests < 0) return { ok: false, error: "GUESTS_INVALID (integer >= 0)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 10;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const guest_cost_usd = q.guest_cost_usd !== undefined && q.guest_cost_usd !== "" ? Number(q.guest_cost_usd) : 8;
    if (!Number.isFinite(guest_cost_usd) || guest_cost_usd <= 0) return { ok: false, error: "GUEST_COST_USD_INVALID (positive number)" };
    const active_seats_pct = q.active_seats_pct !== undefined && q.active_seats_pct !== "" ? Number(q.active_seats_pct) : 65;
    if (!Number.isFinite(active_seats_pct) || active_seats_pct < 0 || active_seats_pct > 100) return { ok: false, error: "ACTIVE_SEATS_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { seats, guests, seat_cost_usd, guest_cost_usd, active_seats_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return notionCost(w.value);
  },
};

export default notionCostTool;
