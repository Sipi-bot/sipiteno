// x402-agent-storage-cost: Dropbox/Box-seat-bill-shock analog for agentic
// economy - what does team file storage cost per active user? Seats x price
// plus stored-GB fees and stale-data share, returning downgrade_plan /
// dedupe_files / storage_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function storageCost(v) {
  const seat_total_usd = round2(v.seats * v.seat_cost_usd);
  const inactive_seats = Math.max(0, v.seats - v.active_users);
  const inactive_waste_usd = round2(inactive_seats * v.seat_cost_usd);
  const storage_cost_usd = round2(v.storage_gb * v.per_gb_usd);
  const stale_cost_usd = round2(storage_cost_usd * (v.stale_files_pct / 100));
  const total_monthly_usd = round2(seat_total_usd + storage_cost_usd);
  const per_active_seat_usd = round2(total_monthly_usd / v.active_users);
  let verdict;
  if (inactive_seats > v.active_users) verdict = "downgrade_plan";
  else if (v.stale_files_pct > 60) verdict = "dedupe_files";
  else verdict = "storage_healthy";
  const copy = {
    downgrade_plan: {
      money_note: "storage: more than half the seats are inactive - full price for logins that never open a file",
      action: "move inactive users to the free tier and keep paid seats only for weekly actives",
    },
    dedupe_files: {
      money_note: "storage: most of the stored data is stale - duplicates and dead projects inflate the bill and the agent index",
      action: "archive projects untouched for a year to cold storage and dedupe before renewal",
    },
    storage_healthy: {
      money_note: "storage: seat utilization and stale share are healthy",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.seats} seats (${inactive_seats} inactive worth ${inactive_waste_usd.toFixed(2)}, ${per_active_seat_usd.toFixed(2)} per active user)`;
  return {
    seat_total_usd,
    inactive_seats,
    inactive_waste_usd,
    storage_cost_usd,
    stale_cost_usd,
    total_monthly_usd,
    per_active_seat_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const storageCostTool = {
  slug: "x402-agent-storage-cost",
  path: "/api/x402/x402-agent-storage-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Storage Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-storage-cost: what does team file storage cost per active user? Seats x price plus stored-GB fees with stale-data share and inactive-seat waste, returning downgrade_plan / dedupe_files / storage_healthy. Params: seats=, active_users= (required), seat_cost_usd=, stale_files_pct=, storage_gb=, per_gb_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid storage seats, required" },
    active_users: { description: "users active weekly, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 15" },
    stale_files_pct: { description: "percent stale data 0-100, default 45" },
    storage_gb: { description: "stored gigabytes, default 500" },
    per_gb_usd: { description: "price per GB, default 0.01" },
  },
  required: ["seats", "active_users"],
  exampleQuery: {
    seats: "25",
    active_users: "9",
    seat_cost_usd: "15",
    stale_files_pct: "45",
    storage_gb: "500",
    per_gb_usd: "0.01",
  },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, inactive_seats: { type: "number" }, inactive_waste_usd: { type: "number" }, storage_cost_usd: { type: "number" }, stale_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_active_seat_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_active_seat_usd"] },
  outputExample: {
    seat_total_usd: 375,
    inactive_seats: 16,
    inactive_waste_usd: 240,
    storage_cost_usd: 5,
    stale_cost_usd: 2.25,
    total_monthly_usd: 380,
    per_active_seat_usd: 42.22,
    verdict: "downgrade_plan",
    money_note: "storage: more than half the seats are inactive - full price for logins that never open a file",
    headline: "downgrade_plan: 380.00 USD/month for 25 seats (16 inactive worth 240.00, 42.22 per active user)",
    action: "move inactive users to the free tier and keep paid seats only for weekly actives",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const active_users = Number(q.active_users);
    if (!Number.isInteger(active_users) || active_users < 1) return { ok: false, error: "ACTIVE_USERS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 15;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const stale_files_pct = q.stale_files_pct !== undefined && q.stale_files_pct !== "" ? Number(q.stale_files_pct) : 45;
    if (!Number.isFinite(stale_files_pct) || stale_files_pct < 0 || stale_files_pct > 100) return { ok: false, error: "STALE_FILES_PCT_INVALID (number 0-100)" };
    const storage_gb = q.storage_gb !== undefined && q.storage_gb !== "" ? Number(q.storage_gb) : 500;
    if (!Number.isFinite(storage_gb) || storage_gb < 0) return { ok: false, error: "STORAGE_GB_INVALID (number >= 0)" };
    const per_gb_usd = q.per_gb_usd !== undefined && q.per_gb_usd !== "" ? Number(q.per_gb_usd) : 0.01;
    if (!Number.isFinite(per_gb_usd) || per_gb_usd <= 0) return { ok: false, error: "PER_GB_USD_INVALID (positive number)" };
    return { ok: true, value: { seats, active_users, seat_cost_usd, stale_files_pct, storage_gb, per_gb_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return storageCost(w.value);
  },
};

export default storageCostTool;
