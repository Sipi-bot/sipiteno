// x402-agent-crm-cost: HubSpot/Salesforce-seat-bill-shock analog for agentic
// economy - what does the CRM cost per actually-active seller? Seats x price
// plus database cleanup labor, returning consolidate_seats / clean_db /
// crm_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function crmCost(v) {
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const inactive_seats = Math.max(0, v.seats - v.active_sellers);
  const inactive_waste_usd = round2(inactive_seats * v.seat_cost_usd);
  const cleanup_cost_usd = round2(v.cleanup_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(seat_total_usd + cleanup_cost_usd);
  const per_active_seat_usd = round2(total_monthly_usd / v.active_sellers);
  let verdict;
  if (inactive_seats > v.active_sellers) verdict = "consolidate_seats";
  else if (v.stale_contacts_pct > 50) verdict = "clean_db";
  else verdict = "crm_healthy";
  const copy = {
    consolidate_seats: {
      money_note: "crm: more than half the seats are inactive - full price is paid for logins that never touch the pipeline",
      action: "move inactive seats to free viewer tiers and pay only for sellers who work deals weekly",
    },
    clean_db: {
      money_note: "crm: over half the contacts are stale - dead records inflate per-contact cost and poison agent personalization",
      action: "dedupe and archive contacts untouched for 18 months, then let the agent enrich only the live segment",
    },
    crm_healthy: {
      money_note: "crm: cost per active seller is healthy and the database is fresh",
      action: "no action needed; re-check when seats or contact volume change",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.seats} seats (${inactive_seats} inactive worth ${inactive_waste_usd.toFixed(2)}, ${per_active_seat_usd.toFixed(2)} per active seller)`;
  return {
    seat_total_usd,
    inactive_seats,
    inactive_waste_usd,
    cleanup_cost_usd,
    total_monthly_usd,
    per_active_seat_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const crmCostTool = {
  slug: "x402-agent-crm-cost",
  path: "/api/x402/x402-agent-crm-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent CRM Cost",
  tags: ["agent-tools", "sales", "cost"],
  description:
    "x402-agent-crm-cost: what does the CRM cost per actually-active seller? Seats x price plus database cleanup labor, with inactive-seat waste and per-active-seller cost, returning consolidate_seats / clean_db / crm_healthy. Params: seats=, active_sellers= (required), seat_cost_usd=, stale_contacts_pct=, cleanup_hours=, hourly_rate_usd=. Deterministic math, no CRM account, $0.002 on Base.",
  params: {
    seats: { description: "paid CRM seats, required" },
    active_sellers: { description: "sellers active weekly, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 100" },
    stale_contacts_pct: { description: "percent stale contacts 0-100, default 40" },
    cleanup_hours: { description: "database cleanup hours per month, default 10" },
    hourly_rate_usd: { description: "ops hourly rate, default 40" },
  },
  required: ["seats", "active_sellers"],
  exampleQuery: {
    seats: "12",
    active_sellers: "5",
    seat_cost_usd: "100",
    stale_contacts_pct: "40",
    cleanup_hours: "10",
    hourly_rate_usd: "40",
  },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, inactive_seats: { type: "number" }, inactive_waste_usd: { type: "number" }, cleanup_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_active_seat_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_active_seat_usd"] },
  outputExample: {
    seat_total_usd: 1200,
    inactive_seats: 7,
    inactive_waste_usd: 700,
    cleanup_cost_usd: 400,
    total_monthly_usd: 1600,
    per_active_seat_usd: 320,
    verdict: "consolidate_seats",
    money_note: "crm: more than half the seats are inactive - full price is paid for logins that never touch the pipeline",
    headline: "consolidate_seats: 1600.00 USD/month for 12 seats (7 inactive worth 700.00, 320.00 per active seller)",
    action: "move inactive seats to free viewer tiers and pay only for sellers who work deals weekly",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_sellers = Number(q.active_sellers);
    if (!Number.isInteger(active_sellers) || active_sellers < 1) return { ok: false, error: "ACTIVE_SELLERS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 100;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const stale_contacts_pct = q.stale_contacts_pct !== undefined && q.stale_contacts_pct !== "" ? Number(q.stale_contacts_pct) : 40;
    if (!Number.isFinite(stale_contacts_pct) || stale_contacts_pct < 0 || stale_contacts_pct > 100) return { ok: false, error: "STALE_CONTACTS_PCT_INVALID (number 0-100)" };
    const cleanup_hours = q.cleanup_hours !== undefined && q.cleanup_hours !== "" ? Number(q.cleanup_hours) : 10;
    if (!Number.isFinite(cleanup_hours) || cleanup_hours < 0) return { ok: false, error: "CLEANUP_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 40;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_sellers, seat_cost_usd, stale_contacts_pct, cleanup_hours, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return crmCost(w.value);
  },
};

export default crmCostTool;
