// x402-feature-flag-cost: LaunchDarkly-bill-shock analog for agentic economy
// - is your feature-flag vendor cheaper than rolling your own? Seats + MAU
// pricing against DIY amortized build and maintenance cost, with vendor_wins /
// diy_wins / wash verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function featureFlagCost(v) {
  const vendor_monthly_usd = round2(v.seats * v.seat_cost_usd + v.mau * v.per_mau_cost_usd);
  const diy_setup_monthly_usd = round2((v.setup_hours * v.hourly_rate_usd) / 12);
  const diy_maintenance_monthly_usd = round2(v.maintenance_hours * v.hourly_rate_usd);
  const diy_monthly_usd = round2(diy_setup_monthly_usd + diy_maintenance_monthly_usd);
  const diff_usd = round2(diy_monthly_usd - vendor_monthly_usd);
  let verdict;
  if (Math.abs(diff_usd) < 100) verdict = "wash";
  else if (diff_usd > 0) verdict = "vendor_wins";
  else verdict = "diy_wins";
  const copy = {
    vendor_wins: {
      money_note: "feature flags: the vendor costs less than your own engineers' time on build and upkeep - this is not a line item worth cutting",
      action: "keep the vendor and renegotiate at renewal only if seat count jumped; do not rebuild",
    },
    diy_wins: {
      money_note: "feature flags: vendor pricing outruns the math of a weekend build - at your scale the flag library is commodity",
      action: "migrate to a self-hosted flag service or a thin DB-backed lib and reprice the vendor against it at renewal",
    },
    wash: {
      money_note: "feature flags: vendor vs DIY is within noise at your scale - switching costs, not price, decide this",
      action: "stay put; revisit only when seats or MAU double",
    },
  };
  const headline = `${verdict}: vendor ${vendor_monthly_usd.toFixed(2)} USD/month vs DIY ${diy_monthly_usd.toFixed(2)} USD/month (diff ${diff_usd.toFixed(2)})`;
  return {
    vendor_monthly_usd,
    diy_setup_monthly_usd,
    diy_maintenance_monthly_usd,
    diy_monthly_usd,
    diff_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const featureFlagCostTool = {
  slug: "x402-feature-flag-cost",
  path: "/api/x402/x402-feature-flag-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Feature Flag Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-feature-flag-cost: is your feature-flag vendor cheaper than DIY? Sums seats x seat price + MAU pricing against amortized build hours plus monthly maintenance, returning vendor_wins / diy_wins / wash with the USD diff. Params: seats=, flags_active= (required), seat_cost_usd=, mau=, per_mau_cost_usd=, setup_hours=, hourly_rate_usd=, maintenance_hours=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "team seats on the flag vendor, required" },
    flags_active: { description: "active flags in the account, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 30" },
    mau: { description: "monthly active users served, default 0" },
    per_mau_cost_usd: { description: "per-MAU price, default 0.005" },
    setup_hours: { description: "hours to build DIY once, default 40" },
    hourly_rate_usd: { description: "engineer hourly rate, default 85" },
    maintenance_hours: { description: "DIY maintenance hours per month, default 6" },
  },
  required: ["seats", "flags_active"],
  exampleQuery: {
    seats: "10",
    flags_active: "34",
    seat_cost_usd: "30",
    mau: "50000",
    per_mau_cost_usd: "0.005",
    setup_hours: "40",
    hourly_rate_usd: "85",
    maintenance_hours: "6",
  },
  outputSchema: { type: "object", properties: { vendor_monthly_usd: { type: "number" }, diy_setup_monthly_usd: { type: "number" }, diy_maintenance_monthly_usd: { type: "number" }, diy_monthly_usd: { type: "number" }, diff_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "vendor_monthly_usd", "diy_monthly_usd"] },
  outputExample: {
    vendor_monthly_usd: 550,
    diy_setup_monthly_usd: 283.33,
    diy_maintenance_monthly_usd: 510,
    diy_monthly_usd: 793.33,
    diff_usd: 243.33,
    verdict: "vendor_wins",
    money_note: "feature flags: the vendor costs less than your own engineers' time on build and upkeep - this is not a line item worth cutting",
    headline: "vendor_wins: vendor 550.00 USD/month vs DIY 793.33 USD/month (diff 243.33)",
    action: "keep the vendor and renegotiate at renewal only if seat count jumped; do not rebuild",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const flags_active = Number(q.flags_active);
    if (!Number.isInteger(flags_active) || flags_active < 0) return { ok: false, error: "FLAGS_ACTIVE_INVALID (integer >= 0)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 30;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const mau = q.mau !== undefined && q.mau !== "" ? Number(q.mau) : 0;
    if (!Number.isFinite(mau) || mau < 0) return { ok: false, error: "MAU_INVALID (number >= 0)" };
    const per_mau_cost_usd = q.per_mau_cost_usd !== undefined && q.per_mau_cost_usd !== "" ? Number(q.per_mau_cost_usd) : 0.005;
    if (!Number.isFinite(per_mau_cost_usd) || per_mau_cost_usd < 0) return { ok: false, error: "PER_MAU_COST_USD_INVALID (number >= 0)" };
    const setup_hours = q.setup_hours !== undefined && q.setup_hours !== "" ? Number(q.setup_hours) : 40;
    if (!Number.isFinite(setup_hours) || setup_hours < 0) return { ok: false, error: "SETUP_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 85;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    const maintenance_hours = q.maintenance_hours !== undefined && q.maintenance_hours !== "" ? Number(q.maintenance_hours) : 6;
    if (!Number.isFinite(maintenance_hours) || maintenance_hours < 0) return { ok: false, error: "MAINTENANCE_HOURS_INVALID (number >= 0)" };
    return { ok: true, value: { seats, flags_active, seat_cost_usd, mau, per_mau_cost_usd, setup_hours, hourly_rate_usd, maintenance_hours } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return featureFlagCost(w.value);
  },
};

export default featureFlagCostTool;
