// x402-agent-voip-cost: RingCentral/Dialpad-seat bill analog for agentic
// economy - what does one phone seat that actually dials cost? Seats x price
// plus idle seats and unused numbers, returning drop_idle_seats /
// purge_numbers / voip_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function voipCost(v) {
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const inactive_seats = Math.max(0, v.seats - v.active_callers);
  const inactive_waste_usd = round2(inactive_seats * v.seat_cost_usd);
  const number_total_usd = round2(v.unused_numbers * v.number_cost_usd);
  const total_monthly_usd = round2(seat_total_usd + number_total_usd);
  const per_active_caller_usd = round2(total_monthly_usd / v.active_callers);
  let verdict;
  if (inactive_seats > v.active_callers) verdict = "drop_idle_seats";
  else if (v.unused_numbers >= 10) verdict = "purge_numbers";
  else verdict = "voip_healthy";
  const copy = {
    drop_idle_seats: {
      money_note: "voip: more than half the phone seats never dial - most of the bill rings nobody",
      action: "reclaim idle seats and keep dial tone only for the people who actually call",
    },
    purge_numbers: {
      money_note: "voip: a pile of unused numbers still bills monthly - each one is a door nobody answers",
      action: "release unused numbers and port the ones that still receive calls to the smallest plan",
    },
    voip_healthy: {
      money_note: "voip: seat utilization and number hygiene are healthy",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.seats} seats (${inactive_seats} never dial worth ${inactive_waste_usd.toFixed(2)}, ${per_active_caller_usd.toFixed(2)} per active caller)`;
  return {
    seat_total_usd,
    inactive_seats,
    inactive_waste_usd,
    number_total_usd,
    total_monthly_usd,
    per_active_caller_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const voipCostTool = {
  slug: "x402-agent-voip-cost",
  path: "/api/x402/x402-agent-voip-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent VoIP Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-voip-cost: what does one phone seat that actually dials cost? Seats x price plus idle seats and unused numbers, returning cost per active caller and drop_idle_seats / purge_numbers / voip_healthy. Params: seats=, active_callers= (required), seat_cost_usd=, unused_numbers=, number_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid phone seats, required" },
    active_callers: { description: "people who placed calls this month, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 25" },
    unused_numbers: { description: "unused phone numbers still billing, default 4" },
    number_cost_usd: { description: "price per number per month, default 5" },
  },
  required: ["seats", "active_callers"],
  exampleQuery: { seats: "20", active_callers: "6", seat_cost_usd: "25", unused_numbers: "4", number_cost_usd: "5" },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, inactive_seats: { type: "number" }, inactive_waste_usd: { type: "number" }, number_total_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_active_caller_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_active_caller_usd"] },
  outputExample: {
    seat_total_usd: 500,
    inactive_seats: 14,
    inactive_waste_usd: 350,
    number_total_usd: 20,
    total_monthly_usd: 520,
    per_active_caller_usd: 86.67,
    verdict: "drop_idle_seats",
    money_note: "voip: more than half the phone seats never dial - most of the bill rings nobody",
    headline: "drop_idle_seats: 520.00 USD/month for 20 seats (14 never dial worth 350.00, 86.67 per active caller)",
    action: "reclaim idle seats and keep dial tone only for the people who actually call",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_callers = Number(q.active_callers);
    if (!Number.isInteger(active_callers) || active_callers < 1) return { ok: false, error: "ACTIVE_CALLERS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 25;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const unused_numbers = q.unused_numbers !== undefined && q.unused_numbers !== "" ? Number(q.unused_numbers) : 4;
    if (!Number.isInteger(unused_numbers) || unused_numbers < 0) return { ok: false, error: "UNUSED_NUMBERS_INVALID (integer >= 0)" };
    const number_cost_usd = q.number_cost_usd !== undefined && q.number_cost_usd !== "" ? Number(q.number_cost_usd) : 5;
    if (!Number.isFinite(number_cost_usd) || number_cost_usd <= 0) return { ok: false, error: "NUMBER_COST_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_callers, seat_cost_usd, unused_numbers, number_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return voipCost(w.value);
  },
};

export default voipCostTool;
