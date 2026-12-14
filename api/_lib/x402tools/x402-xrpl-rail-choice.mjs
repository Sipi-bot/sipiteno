// x402-xrpl-rail-choice: an agent pays you on XRPL and can settle in volatile
// XRP or stable RLUSD — which rail for THIS payment? Pair to x402-xrpl-invoice
// and the XRPL payment family; this one prices the worst-case price drift
// during the ~4s settlement window against the caller's volatility tolerance
// and deadline, then picks rail_xrp / rail_either / rail_rlusd. Deterministic
// math, no account. $0.002 on Base. Preview at the -preview URL.

const DEFAULT_XRP_PRICE = 2.5;

// --- pure helpers (unit-tested) ---

function fmtFee(fee) {
  return String(fee);
}
function fmtVol(vol) {
  return vol.toFixed(4);
}
function fmtUnits(units) {
  return units.toFixed(6);
}

export function railChoice({ amount_usd, max_settlement_seconds, volatility_tolerance_pct, receipt_required = "0", xrp_price_usd = DEFAULT_XRP_PRICE } = {}) {
  const amount = Number(amount_usd);
  const maxSec = Number(max_settlement_seconds);
  const pct = Number(volatility_tolerance_pct);
  const receipt = Number(receipt_required) === 1 ? 1 : 0;
  const price = Number(xrp_price_usd) > 0 ? Number(xrp_price_usd) : DEFAULT_XRP_PRICE;

  const xrp_units = Math.round((amount / price) * 1e6) / 1e6;
  const xrp_fee_usd = Math.round(0.00001 * price * 1e8) / 1e8;
  const volatility_cost_usd = Math.round(amount * (pct / 100) * 1e4) / 1e4;
  const too_slow = maxSec < 4;

  let verdict;
  if (volatility_cost_usd > 0.5 || receipt === 1 || too_slow) verdict = "rail_rlusd";
  else if (volatility_cost_usd > 0.05) verdict = "rail_either";
  else verdict = "rail_xrp";

  const amtTxt = `$${amount.toFixed(2)}`;
  const unitTxt = `${fmtUnits(xrp_units)} XRP`;
  const feeTxt = `$${fmtFee(xrp_fee_usd)}`;
  const volTxt = `$${fmtVol(volatility_cost_usd)}`;

  const money_note = {
    rail_xrp: `rail choice: settling ${amtTxt} in XRP costs ${feeTxt} in fees and your ${pct}% drift tolerance prices the ~4s settlement window at ${volTxt} - volatility risk is too cheap here to justify paying for a stablecoin`,
    rail_either: `rail choice: drift risk during the ~4s window is ${volTxt} on ${amtTxt} - real but bounded - so the stablecoin insurance costs more than the risk it covers at this size`,
    rail_rlusd: (() => {
      const why = [];
      if (too_slow) why.push(`your ${maxSec}s deadline sits under the ~4s XRPL settlement floor`);
      if (receipt === 1) why.push("a settlement receipt is required and RLUSD gives a stable-amount audit trail");
      if (volatility_cost_usd > 0.5) why.push(`worst-case drift of ${volTxt} on ${amtTxt} exceeds what volatility is worth eating`);
      return `rail choice: pay in RLUSD - ${why.join("; ")} - the stable rail costs pennies and removes the price-movement argument entirely`;
    })(),
  }[verdict];

  const headline = {
    rail_xrp: `rail_xrp: pay this in volatile XRP - ${unitTxt} at $${price} settles ${amtTxt} in ~4 seconds and drift risk is ${volTxt}, inside tolerance`,
    rail_either: `rail_either: XRP or RLUSD both settle this inside your ${maxSec}s deadline - ${volTxt} drift risk is tolerable, RLUSD only if the payee quotes a fixed amount`,
    rail_rlusd: `rail_rlusd: pay this in RLUSD - ${too_slow ? "the deadline is under the settlement floor" : receipt === 1 ? "a receipt is required" : `drift risk ${volTxt} is too wide`} - stable rail, no exposure`,
  }[verdict];

  const action = {
    rail_xrp: "send the XRP payment directly; log xrp_units and the xrp_price_usd you priced against so the ledger reconciles to the USD amount",
    rail_either: "default to RLUSD if the payee quotes a fixed price, XRP if the payee accepts the quote at send time; either rail clears your deadline",
    rail_rlusd: "settle in RLUSD and file the receipt; do not expose this payment to XRP price movement between quote and settlement",
  }[verdict];

  return { verdict, xrp_units, xrp_fee_usd, volatility_cost_usd, too_slow, money_note, headline, action };
}

// --- tool object ---

export const xrplRailChoiceTool = {
  slug: "x402-xrpl-rail-choice",
  path: "/api/x402/x402-xrpl-rail-choice",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno XRPL Rail Choice Desk",
  tags: ["agent-tools", "xrpl", "payments", "rails"],
  description:
    "x402 xrpl rail choice: An agent pays you on XRPL and can settle in volatile XRP or stable RLUSD: which rail for THIS payment? x402-xrpl-rail-choice prices worst-case drift during the ~4s settlement window against your tolerance and deadline, then picks rail_xrp, rail_either, or rail_rlusd. Deterministic math, no account. $0.002 on Base. Params: amount_usd=, max_settlement_seconds=, volatility_tolerance_pct=, receipt_required=, xrp_price_usd=.",
  params: {
    amount_usd: { description: "payment amount in USD, required, > 0" },
    max_settlement_seconds: { description: "your settlement deadline in seconds, required, > 0" },
    volatility_tolerance_pct: { description: "worst-case XRP drift you tolerate, percent 0-10, required" },
    receipt_required: { description: "1 if a stable-amount receipt is required, 0 otherwise (default 0)" },
    xrp_price_usd: { description: "current XRP price in USD (default 2.5)" },
  },
  required: ["amount_usd", "max_settlement_seconds", "volatility_tolerance_pct"],
  exampleQuery: {
    amount_usd: "4.50",
    max_settlement_seconds: "10",
    volatility_tolerance_pct: "1",
    receipt_required: "0",
    xrp_price_usd: "2.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["rail_xrp", "rail_either", "rail_rlusd"] },
      xrp_units: { type: "number" },
      xrp_fee_usd: { type: "number" },
      volatility_cost_usd: { type: "number" },
      too_slow: { type: "boolean" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["verdict", "xrp_units", "xrp_fee_usd", "volatility_cost_usd", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "rail_xrp",
      "xrp_units": 1.8,
      "xrp_fee_usd": 0.000025,
      "volatility_cost_usd": 0.045,
      "too_slow": false,
      "money_note": "rail choice: settling $4.50 in XRP costs $0.000025 in fees and your 1% drift tolerance prices the ~4s settlement window at $0.0450 - volatility risk is too cheap here to justify paying for a stablecoin",
      "headline": "rail_xrp: pay this in volatile XRP - 1.800000 XRP at $2.5 settles $4.50 in ~4 seconds and drift risk is $0.0450, inside tolerance",
      "action": "send the XRP payment directly; log xrp_units and the xrp_price_usd you priced against so the ledger reconciles to the USD amount"
    },
  validate(q) {
    const amount = Number(q?.amount_usd);
    if (q?.amount_usd === undefined || String(q.amount_usd).trim() === "") return { ok: false, error: "AMOUNT_USD_REQUIRED" };
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "AMOUNT_USD_INVALID" };
    if (q?.max_settlement_seconds === undefined || String(q.max_settlement_seconds).trim() === "") return { ok: false, error: "MAX_SETTLEMENT_SECONDS_REQUIRED" };
    const maxSec = Number(q.max_settlement_seconds);
    if (!Number.isFinite(maxSec) || maxSec <= 0) return { ok: false, error: "MAX_SETTLEMENT_SECONDS_INVALID" };
    if (q?.volatility_tolerance_pct === undefined || String(q.volatility_tolerance_pct).trim() === "") return { ok: false, error: "VOLATILITY_TOLERANCE_PCT_REQUIRED" };
    const pct = Number(q.volatility_tolerance_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 10) return { ok: false, error: "VOLATILITY_TOLERANCE_PCT_INVALID" };
    let receipt = "0";
    if (q.receipt_required !== undefined && String(q.receipt_required).trim() !== "") {
      const r = String(q.receipt_required).trim();
      if (r !== "0" && r !== "1") return { ok: false, error: "RECEIPT_REQUIRED_INVALID" };
      receipt = r;
    }
    let price = DEFAULT_XRP_PRICE;
    if (q.xrp_price_usd !== undefined && String(q.xrp_price_usd).trim() !== "") {
      const p = Number(q.xrp_price_usd);
      if (!Number.isFinite(p) || p <= 0) return { ok: false, error: "XRP_PRICE_USD_INVALID" };
      price = p;
    }
    return { ok: true, value: { amount_usd: amount, max_settlement_seconds: maxSec, volatility_tolerance_pct: pct, receipt_required: receipt, xrp_price_usd: price } };
  },
  async run(v) {
    return railChoice(v);
  },
};

export default xrplRailChoiceTool;
