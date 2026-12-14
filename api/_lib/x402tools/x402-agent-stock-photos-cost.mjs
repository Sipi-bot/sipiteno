// x402-agent-stock-photos-cost: Shutterstock-seat-credit analog for agentic
// economy - what does one actually-downloaded stock image cost? Seats x price
// with expiring-credit waste, returning drop_downgrade / share_pool /
// photos_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function stockPhotosCost(v) {
  const seat_total_usd = round2(v.seats * v.price_per_seat_usd);
  const credits_total = v.seats * v.monthly_download_credits;
  const unused_credits = Math.round(credits_total * (v.unused_credits_pct / 100));
  const wasted_usd = round2(seat_total_usd * (v.unused_credits_pct / 100));
  const used_credits = Math.max(1, credits_total - unused_credits);
  const per_download_effective_usd = round2(seat_total_usd / used_credits);
  let verdict;
  if (v.unused_credits_pct >= 35) verdict = "drop_downgrade";
  else if (v.unused_credits_pct > 0) verdict = "share_pool";
  else verdict = "photos_healthy";
  const copy = {
    drop_downgrade: {
      money_note: "photos: over a third of download credits expire unused - a full-price seat plan pays for images nobody pulls",
      action: "downgrade to on-demand packs and keep one pooled account for the steady users",
    },
    share_pool: {
      money_note: "photos: some credits expire unused - pooling them into one account beats seat-by-seat billing",
      action: "consolidate into a shared pool account before renewal and buy packs for spikes",
    },
    photos_healthy: {
      money_note: "photos: credit utilization is healthy at this seat count",
      action: "no action needed; re-check at renewal",
    },
  };
  const headline = `${verdict}: ${seat_total_usd.toFixed(2)} USD/month for ${credits_total} credits (${unused_credits} expire unused worth ${wasted_usd.toFixed(2)}, ${per_download_effective_usd.toFixed(2)} per image actually downloaded)`;
  return {
    seat_total_usd,
    credits_total,
    unused_credits,
    wasted_usd,
    per_download_effective_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const stockPhotosCostTool = {
  slug: "x402-agent-stock-photos-cost",
  path: "/api/x402/x402-agent-stock-photos-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Stock Photos Cost",
  tags: ["agent-tools", "content", "cost"],
  description:
    "x402-agent-stock-photos-cost: what does an actually-downloaded stock image cost? Seats x price with expiring-credit waste and effective per-image cost, returning drop_downgrade / share_pool / photos_healthy. Params: seats= (required), monthly_download_credits=, price_per_seat_usd=, unused_credits_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    seats: { description: "paid stock-photo seats, required" },
    monthly_download_credits: { description: "download credits per seat per month, default 10" },
    price_per_seat_usd: { description: "per-seat monthly price, default 29" },
    unused_credits_pct: { description: "percent of credits expiring unused 0-100, default 40" },
  },
  required: ["seats"],
  exampleQuery: { seats: "8", monthly_download_credits: "10", price_per_seat_usd: "29", unused_credits_pct: "40" },
  outputSchema: { type: "object", properties: { seat_total_usd: { type: "number" }, credits_total: { type: "number" }, unused_credits: { type: "number" }, wasted_usd: { type: "number" }, per_download_effective_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "seat_total_usd", "per_download_effective_usd"] },
  outputExample: {
    seat_total_usd: 232,
    credits_total: 80,
    unused_credits: 32,
    wasted_usd: 92.8,
    per_download_effective_usd: 4.83,
    verdict: "drop_downgrade",
    money_note: "photos: over a third of download credits expire unused - a full-price seat plan pays for images nobody pulls",
    headline: "drop_downgrade: 232.00 USD/month for 80 credits (32 expire unused worth 92.80, 4.83 per image actually downloaded)",
    action: "downgrade to on-demand packs and keep one pooled account for the steady users",
  },
  validate(q) {
    const seats = Number(q?.seats);
    if (!Number.isInteger(seats) || seats < 1) return { ok: false, error: "SEATS_INVALID (integer >= 1)" };
    const monthly_download_credits = q.monthly_download_credits !== undefined && q.monthly_download_credits !== "" ? Number(q.monthly_download_credits) : 10;
    if (!Number.isInteger(monthly_download_credits) || monthly_download_credits < 1) return { ok: false, error: "MONTHLY_DOWNLOAD_CREDITS_INVALID (integer >= 1)" };
    const price_per_seat_usd = q.price_per_seat_usd !== undefined && q.price_per_seat_usd !== "" ? Number(q.price_per_seat_usd) : 29;
    if (!Number.isFinite(price_per_seat_usd) || price_per_seat_usd <= 0) return { ok: false, error: "PRICE_PER_SEAT_USD_INVALID (positive number)" };
    const unused_credits_pct = q.unused_credits_pct !== undefined && q.unused_credits_pct !== "" ? Number(q.unused_credits_pct) : 40;
    if (!Number.isFinite(unused_credits_pct) || unused_credits_pct < 0 || unused_credits_pct > 100) return { ok: false, error: "UNUSED_CREDITS_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { seats, monthly_download_credits, price_per_seat_usd, unused_credits_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return stockPhotosCost(w.value);
  },
};

export default stockPhotosCostTool;
