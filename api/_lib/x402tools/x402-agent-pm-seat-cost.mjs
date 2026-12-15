// x402-agent-pm-seat-cost: Jira/Asana analog for agentic economy - what does
// project-management seat sprawl cost? Seats x price vs active contributors
// and stale boards, returning demote_spectators / archive_stale / pm_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function pmSeatCost(v) {
  const total_monthly_usd = round2(v.seats * v.seat_cost_usd);
  const spectators = Math.max(0, v.seats - v.active_contributors);
  const spectator_pct = Math.round((spectators / v.seats) * 100);
  const spectator_waste_usd = round2(spectators * v.seat_cost_usd);
  let verdict;
  if (spectator_pct > 40) verdict = "demote_spectators";
  else if (v.stale_boards > 10) verdict = "archive_stale";
  else verdict = "pm_healthy";
  const copy = {
    demote_spectators: {
      money_note: "pm tools: spectators who never file a ticket are billed like builders - most workspaces carry 40 percent or more",
      action: "move read-only teammates to free viewer access and pay seats only for people who comment or move cards",
    },
    archive_stale: {
      money_note: "pm tools: over ten stale boards the workspace slows for everyone and admin hours pile up quietly",
      action: "archive boards untouched for 90 days and keep one living board per active team",
    },
    pm_healthy: {
      money_note: "pm tools: seats match contributors and boards are kept current",
      action: "no action needed; re-check each quarter",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.seats} seats (${spectators} spectators, ${spectator_waste_usd.toFixed(2)} idle waste)`;
  return {
    total_monthly_usd,
    spectators,
    spectator_pct,
    spectator_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const pmSeatCostTool = {
  slug: "x402-agent-pm-seat-cost",
  path: "/api/x402/x402-agent-pm-seat-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent PM Seat Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-pm-seat-cost: what does project-management seat sprawl cost? Seats x price vs active contributors and stale boards, returning demote_spectators / archive_stale / pm_healthy. Params: seats=, active_contributors= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid pm seats, required" },
    active_contributors: { description: "seats that commented or moved cards in 30 days, required" },
    seat_cost_usd: { description: "per-seat cost USD, default 15" },
    stale_boards: { description: "boards untouched for 90 days, default 3" },
  },
  required: ["seats", "active_contributors"],
  exampleQuery: {
    seats: "60",
    active_contributors: "30",
  },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, spectators: { type: "integer" }, spectator_pct: { type: "integer" }, spectator_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    total_monthly_usd: 900,
    spectators: 30,
    spectator_pct: 50,
    spectator_waste_usd: 450,
    verdict: "demote_spectators",
    money_note: "pm tools: spectators who never file a ticket are billed like builders - most workspaces carry 40 percent or more",
    headline: "demote_spectators: 900.00 USD/month on 60 seats (30 spectators, 450.00 idle waste)",
    action: "move read-only teammates to free viewer access and pay seats only for people who comment or move cards",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_contributors = Number(q?.active_contributors);
    if (!Number.isInteger(active_contributors) || active_contributors < 0) return { ok: false, error: "ACTIVE_CONTRIBUTORS_INVALID (integer >= 0)" };
    if (active_contributors > seats) return { ok: false, error: "ACTIVE_CONTRIBUTORS_EXCEED_SEATS" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 15;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const stale_boards = q.stale_boards !== undefined && q.stale_boards !== "" ? Number(q.stale_boards) : 3;
    if (!Number.isInteger(stale_boards) || stale_boards < 0) return { ok: false, error: "STALE_BOARDS_INVALID (integer >= 0)" };
    return { ok: true, value: { seats, active_contributors, seat_cost_usd, stale_boards } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return pmSeatCost(w.value);
  },
};

export default pmSeatCostTool;
