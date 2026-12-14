// x402-agent-password-manager-cost: 1Password/Bitwarden seat analog for
// agentic economy - what does one person who actually opens the vault cost?
// Seats x price with idle vaults and family-plan arbitrage, returning
// revoke_seats / family_arbitrage / vault_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function passwordManagerCost(v) {
  const total_monthly_usd = round2(v.seats * v.seat_cost_usd);
  const idle_seats = Math.max(0, v.seats - v.active_users);
  const idle_waste_usd = round2(idle_seats * v.seat_cost_usd);
  const per_active_user_usd = round2(total_monthly_usd / v.active_users);
  let verdict;
  if (idle_seats > v.active_users) verdict = "revoke_seats";
  else if (v.seats <= 10 && total_monthly_usd > 60) verdict = "family_arbitrage";
  else verdict = "vault_healthy";
  const copy = {
    revoke_seats: {
      money_note: "password manager: more than half the seats never open the vault - former staff still have paid keys",
      action: "revoke idle seats in the admin console and audit who actually holds company vault access",
    },
    family_arbitrage: {
      money_note: "password manager: a small team pays business rates - a family plan covers five people for a fraction",
      action: "price the family plan against the business tier for teams under ten before renewing",
    },
    vault_healthy: {
      money_note: "password manager: seat utilization and pricing tier are in a sane band",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.seats} seats (${idle_seats} idle worth ${idle_waste_usd.toFixed(2)}, ${per_active_user_usd.toFixed(2)} per active user)`;
  return {
    total_monthly_usd,
    idle_seats,
    idle_waste_usd,
    per_active_user_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const passwordManagerCostTool = {
  slug: "x402-agent-password-manager-cost",
  path: "/api/x402/x402-agent-password-manager-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Password Manager Cost",
  tags: ["agent-tools", "security", "cost"],
  description:
    "x402-agent-password-manager-cost: what does one person who actually opens the vault cost? Seats x price with idle vaults and family-plan arbitrage for small teams, returning revoke_seats / family_arbitrage / vault_healthy. Params: seats=, active_users= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid password-manager seats, required" },
    active_users: { description: "people who unlocked the vault this month, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 5" },
  },
  required: ["seats", "active_users"],
  exampleQuery: { seats: "50", active_users: "22", seat_cost_usd: "5" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, idle_seats: { type: "number" }, idle_waste_usd: { type: "number" }, per_active_user_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "idle_waste_usd"] },
  outputExample: {
    total_monthly_usd: 250,
    idle_seats: 28,
    idle_waste_usd: 140,
    per_active_user_usd: 11.36,
    verdict: "revoke_seats",
    money_note: "password manager: more than half the seats never open the vault - former staff still have paid keys",
    headline: "revoke_seats: 250.00 USD/month for 50 seats (28 idle worth 140.00, 11.36 per active user)",
    action: "revoke idle seats in the admin console and audit who actually holds company vault access",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_users = Number(q.active_users);
    if (!Number.isInteger(active_users) || active_users < 1 || active_users > seats) return { ok: false, error: "ACTIVE_USERS_INVALID (integer 1..seats)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 5;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_users, seat_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return passwordManagerCost(w.value);
  },
};

export default passwordManagerCostTool;
