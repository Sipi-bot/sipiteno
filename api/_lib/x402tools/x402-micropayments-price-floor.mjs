// x402-micropayments-price-floor: the lowest price a per-call agent API can
// charge before settlement fees eat the margin. Price floor from target
// margin and settlement fee percent, returning raise_price / price_floor_ok /
// settlement_too_heavy.

const round4 = (n) => Math.round(n * 10000) / 10000;

function priceFloor(v) {
  const price_floor_usd = round4((v.settlement_fee_usd + v.min_margin_pct / 100 * v.settlement_fee_usd / (1 - v.min_margin_pct / 100)) / 1);
  const floor_simple_usd = round4(v.settlement_fee_usd / (1 - v.min_margin_pct / 100));
  const fee_share_at_current_pct = round4((v.settlement_fee_usd / v.current_price_usd) * 100);
  const margin_at_current_pct = round4(100 - fee_share_at_current_pct);
  let verdict;
  if (v.settlement_fee_usd > v.current_price_usd) verdict = "settlement_too_heavy";
  else if (margin_at_current_pct < v.min_margin_pct) verdict = "raise_price";
  else verdict = "price_floor_ok";
  const copy = {
    settlement_too_heavy: {
      money_note: "micropayments: the settlement fee is bigger than the call price - every call loses money before a single byte ships",
      action: "batch calls into one settlement or move to a payment channel - per-call settlement cannot carry this price",
    },
    raise_price: {
      money_note: "micropayments: agents do not comparison shop at the cent level - a 2x price with the same fee floor is strictly better",
      action: `raise the price to at least ${floor_simple_usd} USD per call to hold the ${v.min_margin_pct} percent margin floor`,
    },
    price_floor_ok: {
      money_note: "micropayments: current price clears the fee and holds the margin floor",
      action: "no action needed; re-check if the settlement fee percent changes",
    },
  };
  const headline = `${verdict}: price ${v.current_price_usd} USD - fee ${v.settlement_fee_usd} (${fee_share_at_current_pct}% of price), floor ${floor_simple_usd} USD for ${v.min_margin_pct}% margin`;
  return {
    price_floor_usd: floor_simple_usd,
    fee_share_at_current_pct,
    margin_at_current_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const priceFloorTool = {
  slug: "x402-micropayments-price-floor",
  path: "/api/x402/x402-micropayments-price-floor",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Micropayments Price Floor",
  tags: ["agent-tools", "payments", "pricing"],
  description:
    "x402-micropayments-price-floor: the lowest price a per-call agent API can charge before settlement fees eat the margin. Price floor from settlement fee and target margin percent, returning raise_price / price_floor_ok / settlement_too_heavy. Params: current_price_usd=, settlement_fee_usd= (required), min_margin_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    current_price_usd: { description: "your current price per call USD, required" },
    settlement_fee_usd: { description: "settlement cost per call USD, required" },
    min_margin_pct: { description: "minimum acceptable margin percent, default 80" },
  },
  required: ["current_price_usd", "settlement_fee_usd"],
  exampleQuery: {
    current_price_usd: "0.002",
    settlement_fee_usd: "0.0002",
  },
  outputSchema: { type: "object", properties: { price_floor_usd: { type: "number" }, fee_share_at_current_pct: { type: "number" }, margin_at_current_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "price_floor_usd"] },
  outputExample: {
    price_floor_usd: 0.001,
    fee_share_at_current_pct: 10,
    margin_at_current_pct: 90,
    verdict: "price_floor_ok",
    money_note: "micropayments: current price clears the fee and holds the margin floor",
    headline: "price_floor_ok: price 0.002 USD - fee 0.0002 (10% of price), floor 0.001 USD for 80% margin",
    action: "no action needed; re-check if the settlement fee percent changes",
  },
  validate(q) {
    const current_price_usd = Number(q?.current_price_usd);
    if (!Number.isFinite(current_price_usd) || current_price_usd <= 0) return { ok: false, error: "CURRENT_PRICE_USD_INVALID (positive number)" };
    const settlement_fee_usd = Number(q?.settlement_fee_usd);
    if (!Number.isFinite(settlement_fee_usd) || settlement_fee_usd < 0) return { ok: false, error: "SETTLEMENT_FEE_USD_INVALID (number >= 0)" };
    const min_margin_pct = q.min_margin_pct !== undefined && q.min_margin_pct !== "" ? Number(q.min_margin_pct) : 80;
    if (!Number.isFinite(min_margin_pct) || min_margin_pct <= 0 || min_margin_pct >= 100) return { ok: false, error: "MIN_MARGIN_PCT_INVALID (number 1-99)" };
    return { ok: true, value: { current_price_usd, settlement_fee_usd, min_margin_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return priceFloor(w.value);
  },
};

export default priceFloorTool;
