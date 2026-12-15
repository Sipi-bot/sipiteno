// x402-agent-airtable-cost: Airtable analog for agentic economy - what does
// a base sprawl bill cost? Seats x price plus API overage against included
// calls, returning batch_api_calls / cut_seats / airtable_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function airtableCost(v) {
  const seat_cost_usd = round2(v.seats * v.seat_cost_usd);
  const overage_calls = Math.max(0, v.api_calls_monthly - v.included_calls);
  const api_overage_usd = round2((overage_calls / 1000) * v.overage_per_1k_usd);
  const total_monthly_usd = round2(seat_cost_usd + api_overage_usd);
  const seat_waste_usd = round2(seat_cost_usd * (1 - v.active_seats_pct / 100));
  let verdict;
  if (api_overage_usd >= 100) verdict = "batch_api_calls";
  else if (seat_waste_usd >= 100 && (seat_waste_usd / total_monthly_usd) * 100 > 35) verdict = "cut_seats";
  else verdict = "airtable_healthy";
  const copy = {
    batch_api_calls: {
      money_note: "airtable: per-call API overage compounds quietly - one unbatched automation can double the bill",
      action: "batch writes into bulk endpoints and cache reads before the next overage invoice lands",
    },
    cut_seats: {
      money_note: "airtable: base seats pile up as teams copy workspaces - over a third idle the bill is mostly ghosts",
      action: "remove seats inactive for 60 days and move their bases to a shared workspace the team owns",
    },
    airtable_healthy: {
      money_note: "airtable: seats and API usage are both inside a sane band",
      action: "no action needed; re-check when a new team adopts bases",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.seats} seats + ${v.api_calls_monthly.toLocaleString("en-US")} API calls (${seat_waste_usd.toFixed(2)} seat waste, ${api_overage_usd.toFixed(2)} overage)`;
  return {
    seat_cost_usd,
    api_overage_usd,
    total_monthly_usd,
    seat_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const airtableCostTool = {
  slug: "x402-agent-airtable-cost",
  path: "/api/x402/x402-agent-airtable-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Airtable Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-airtable-cost: what does a base sprawl bill cost? Seats x price plus API overage against included calls, returning batch_api_calls / cut_seats / airtable_healthy. Params: bases=, seats= (required), api_calls_monthly=. Deterministic math, no account, $0.002 on Base.",
  params: {
    bases: { description: "bases in the workspace" },
    seats: { description: "paid seats, required" },
    seat_cost_usd: { description: "per-seat cost USD, default 20" },
    api_calls_monthly: { description: "API calls per month, default 0" },
    included_calls: { description: "API calls included in plan, default 50000" },
    overage_per_1k_usd: { description: "USD per 1000 calls over included, default 0.2" },
    active_seats_pct: { description: "percent of seats active in 30 days, default 60" },
  },
  required: ["seats"],
  exampleQuery: {
    bases: "12",
    seats: "25",
    api_calls_monthly: "120000",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, api_overage_usd: { type: "number" }, total_monthly_usd: { type: "number" }, seat_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    seat_cost_usd: 500,
    api_overage_usd: 14,
    total_monthly_usd: 514,
    seat_waste_usd: 200,
    verdict: "cut_seats",
    money_note: "airtable: base seats pile up as teams copy workspaces - over a third idle the bill is mostly ghosts",
    headline: "cut_seats: 514.00 USD/month on 25 seats + 120,000 API calls (200.00 seat waste, 14.00 overage)",
    action: "remove seats inactive for 60 days and move their bases to a shared workspace the team owns",
  },
  validate(q) {
    const bases = q.bases !== undefined && q.bases !== "" ? Number(q.bases) : 5;
    if (!Number.isInteger(bases) || bases < 0) return { ok: false, error: "BASES_INVALID (integer >= 0)" };
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 20;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const api_calls_monthly = q.api_calls_monthly !== undefined && q.api_calls_monthly !== "" ? Number(q.api_calls_monthly) : 0;
    if (!Number.isFinite(api_calls_monthly) || api_calls_monthly < 0) return { ok: false, error: "API_CALLS_MONTHLY_INVALID (number >= 0)" };
    const included_calls = q.included_calls !== undefined && q.included_calls !== "" ? Number(q.included_calls) : 50000;
    if (!Number.isFinite(included_calls) || included_calls < 0) return { ok: false, error: "INCLUDED_CALLS_INVALID (number >= 0)" };
    const overage_per_1k_usd = q.overage_per_1k_usd !== undefined && q.overage_per_1k_usd !== "" ? Number(q.overage_per_1k_usd) : 0.2;
    if (!Number.isFinite(overage_per_1k_usd) || overage_per_1k_usd <= 0) return { ok: false, error: "OVERAGE_PER_1K_USD_INVALID (positive number)" };
    const active_seats_pct = q.active_seats_pct !== undefined && q.active_seats_pct !== "" ? Number(q.active_seats_pct) : 60;
    if (!Number.isFinite(active_seats_pct) || active_seats_pct < 0 || active_seats_pct > 100) return { ok: false, error: "ACTIVE_SEATS_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { bases, seats, seat_cost_usd, api_calls_monthly, included_calls, overage_per_1k_usd, active_seats_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return airtableCost(w.value);
  },
};

export default airtableCostTool;
