// x402-agent-slack-cost: Slack/Bill seat analog for agentic economy - what
// does one teammate who actually types cost? Seats x price with idle seats and
// guest bloat, returning revoke_seats / audit_guests / slack_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function slackCost(v) {
  const total_monthly_usd = round2(v.seats * v.seat_cost_usd);
  const idle_seats = Math.max(0, v.seats - v.active_users);
  const idle_waste_usd = round2(idle_seats * v.seat_cost_usd);
  const per_active_user_usd = round2(total_monthly_usd / v.active_users);
  const idle_pct = Math.round((idle_seats / v.seats) * 100);
  let verdict;
  if (idle_seats > v.active_users / 2) verdict = "revoke_seats";
  else if (idle_seats > 0) verdict = "audit_guests";
  else verdict = "slack_healthy";
  const copy = {
    revoke_seats: {
      money_note: "chat seats: a big share of the workspace never types - former teammates still bill monthly",
      action: "revoke idle seats in the admin console and drop read-only members to the free plan history",
    },
    audit_guests: {
      money_note: "chat seats: a few idle seats linger - reclaim them before the next new-hire batch",
      action: "reclaim idle seats at the monthly seat review and assign channel owners",
    },
    slack_healthy: {
      money_note: "chat seats: utilization is healthy",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.seats} seats (${idle_seats} idle worth ${idle_waste_usd.toFixed(2)}, ${idle_pct} percent idle, ${per_active_user_usd.toFixed(2)} per active user)`;
  return {
    total_monthly_usd,
    idle_seats,
    idle_waste_usd,
    idle_pct,
    per_active_user_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const slackCostTool = {
  slug: "x402-agent-slack-cost",
  path: "/api/x402/x402-agent-slack-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Slack Cost",
  tags: ["agent-tools", "collaboration", "cost"],
  description:
    "x402-agent-slack-cost: what does one teammate who actually types cost? Chat workspace seats x price with idle seats and guest bloat, returning revoke_seats / audit_guests / slack_healthy. Params: seats=, active_users= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid chat workspace seats, required" },
    active_users: { description: "people who posted in the last 30 days, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 8" },
  },
  required: ["seats", "active_users"],
  exampleQuery: { seats: "50", active_users: "30", seat_cost_usd: "8" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, idle_seats: { type: "number" }, idle_waste_usd: { type: "number" }, idle_pct: { type: "number" }, per_active_user_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "idle_waste_usd"] },
  outputExample: {
    total_monthly_usd: 400,
    idle_seats: 20,
    idle_waste_usd: 160,
    idle_pct: 40,
    per_active_user_usd: 13.33,
    verdict: "revoke_seats",
    money_note: "chat seats: a big share of the workspace never types - former teammates still bill monthly",
    headline: "revoke_seats: 400.00 USD/month for 50 seats (20 idle worth 160.00, 40 percent idle, 13.33 per active user)",
    action: "revoke idle seats in the admin console and drop read-only members to the free plan history",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_users = Number(q.active_users);
    if (!Number.isInteger(active_users) || active_users < 1 || active_users > seats) return { ok: false, error: "ACTIVE_USERS_INVALID (integer 1..seats)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 8;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_users, seat_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return slackCost(w.value);
  },
};

export default slackCostTool;
