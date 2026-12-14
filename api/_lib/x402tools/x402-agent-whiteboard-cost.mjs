// x402-agent-whiteboard-cost: Miro-editor-seat analog for agentic economy -
// what does one actually-editing whiteboard seat cost? Paid seats x price with
// idle editors who should be free viewers, returning move_viewers_free /
// consolidate_boards / whiteboard_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function whiteboardCost(v) {
  const editor_total_usd = round2(v.seats * v.seat_cost_usd);
  const idle_seats = Math.max(0, v.seats - v.active_editors);
  const idle_waste_usd = round2(idle_seats * v.seat_cost_usd);
  const per_active_editor_usd = round2(editor_total_usd / v.active_editors);
  let verdict;
  if (idle_seats > v.active_editors) verdict = "move_viewers_free";
  else if (idle_seats > 0) verdict = "consolidate_boards";
  else verdict = "whiteboard_healthy";
  const copy = {
    move_viewers_free: {
      money_note: "whiteboard: more than half the editor seats never draw - most of the bill should be free viewers",
      action: "downgrade idle seats to the free viewer tier and keep paid editors for the people who actually draw",
    },
    consolidate_boards: {
      money_note: "whiteboard: some editor seats are idle - reclaim them before adding new paid seats",
      action: "reclaim idle editor seats at the next seat review and assign boards to owners",
    },
    whiteboard_healthy: {
      money_note: "whiteboard: editor seat utilization is healthy",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${editor_total_usd.toFixed(2)} USD/month for ${v.seats} editor seats (${idle_seats} idle worth ${idle_waste_usd.toFixed(2)}, ${per_active_editor_usd.toFixed(2)} per active editor)`;
  return {
    editor_total_usd,
    idle_seats,
    idle_waste_usd,
    per_active_editor_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const whiteboardCostTool = {
  slug: "x402-agent-whiteboard-cost",
  path: "/api/x402/x402-agent-whiteboard-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Whiteboard Cost",
  tags: ["agent-tools", "collaboration", "cost"],
  description:
    "x402-agent-whiteboard-cost: what does one actually-editing whiteboard seat cost? Paid editor seats x price with idle seats that belong on the free viewer tier, returning move_viewers_free / consolidate_boards / whiteboard_healthy. Params: seats=, active_editors= (required), seat_cost_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid editor seats, required" },
    active_editors: { description: "people who edited boards this month, required" },
    seat_cost_usd: { description: "per-editor monthly price, default 10" },
  },
  required: ["seats", "active_editors"],
  exampleQuery: { seats: "30", active_editors: "10", seat_cost_usd: "10" },
  outputSchema: { type: "object", properties: { editor_total_usd: { type: "number" }, idle_seats: { type: "number" }, idle_waste_usd: { type: "number" }, per_active_editor_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "editor_total_usd", "idle_waste_usd"] },
  outputExample: {
    editor_total_usd: 300,
    idle_seats: 20,
    idle_waste_usd: 200,
    per_active_editor_usd: 30,
    verdict: "move_viewers_free",
    money_note: "whiteboard: more than half the editor seats never draw - most of the bill should be free viewers",
    headline: "move_viewers_free: 300.00 USD/month for 30 editor seats (20 idle worth 200.00, 30.00 per active editor)",
    action: "downgrade idle seats to the free viewer tier and keep paid editors for the people who actually draw",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_editors = Number(q.active_editors);
    if (!Number.isInteger(active_editors) || active_editors < 1 || active_editors > seats) return { ok: false, error: "ACTIVE_EDITORS_INVALID (integer 1..seats)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 10;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_editors, seat_cost_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return whiteboardCost(w.value);
  },
};

export default whiteboardCostTool;
