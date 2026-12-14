// x402-agent-workspace-cost: Google-Workspace/M365-seat-bill-shock analog for
// agentic economy - what does the productivity suite cost per active user?
// Seats x price with inactive-license reclaim, returning reclaim_licenses /
// trim_pairs / workspace_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function workspaceCost(v) {
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const inactive_seats = Math.max(0, v.seats - v.active_users);
  const reclaim_savings_usd = round2(inactive_seats * v.seat_cost_usd);
  const per_active_seat_usd = round2(seat_total_usd / v.active_users);
  let verdict;
  if (inactive_seats > v.active_users) verdict = "reclaim_licenses";
  else if (inactive_seats > 0) verdict = "trim_pairs";
  else verdict = "workspace_healthy";
  const copy = {
    reclaim_licenses: {
      money_note: "workspace: more than half the paid seats belong to people who no longer sign in - the bill is mostly alumni",
      action: "reclaim inactive licenses before renewal and move alumni to free viewer accounts",
    },
    trim_pairs: {
      money_note: "workspace: some seats are idle - each reclaimed license funds a month of the AI add-on tier",
      action: "reclaim idle licenses and consolidate duplicate accounts before auto-renewal",
    },
    workspace_healthy: {
      money_note: "workspace: seat utilization is healthy",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${seat_total_usd.toFixed(2)} USD/month for ${v.seats} seats (${inactive_seats} reclaimable worth ${reclaim_savings_usd.toFixed(2)}, ${per_active_seat_usd.toFixed(2)} per active user)`;
  return {
    seat_total_usd,
    inactive_seats,
    reclaim_savings_usd,
    per_active_seat_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const workspaceCostTool = {
  slug: "x402-agent-workspace-cost",
  path: "/api/x402/x402-agent-workspace-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Workspace Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-workspace-cost: what does the productivity suite cost per active user? Seats x price with inactive-license reclaim and per-active-user cost, returning reclaim_licenses / trim_pairs / workspace_healthy. Params: seats=, active_users= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid workspace seats, required" },
    active_users: { description: "users active weekly, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 12" },
  },
  required: ["seats", "active_users"],
  exampleQuery: { seats: "30", active_users: "12", seat_cost_usd: "12" },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, inactive_seats: { type: "number" }, reclaim_savings_usd: { type: "number" }, per_active_seat_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "seat_total_usd", "reclaim_savings_usd"] },
  outputExample: {
    seat_total_usd: 360,
    inactive_seats: 18,
    reclaim_savings_usd: 216,
    per_active_seat_usd: 30,
    verdict: "reclaim_licenses",
    money_note: "workspace: more than half the paid seats belong to people who no longer sign in - the bill is mostly alumni",
    headline: "reclaim_licenses: 360.00 USD/month for 30 seats (18 reclaimable worth 216.00, 30.00 per active user)",
    action: "reclaim inactive licenses before renewal and move alumni to free viewer accounts",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_users = Number(q.active_users);
    if (!Number.isInteger(active_users) || active_users < 1) return { ok: false, error: "ACTIVE_USERS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 12;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_users, seat_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return workspaceCost(w.value);
  },
};

export default workspaceCostTool;
