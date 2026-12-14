// x402-xrpl-micropay-fit: grades per-request data micropayments settled on
// XRPL. The panel pegs XRPL at ~$0.014 per 1000 tx (~0.00001 XRP each), so
// tiny per-request fees work until volume or settlement overhead pile up.
// Enter daily request volume and per-request price; get fee share of revenue
// and overhead-hours per day. Verdicts: micropay_viable / batch_first / skip.
// $0.002 USDC on Base. Preview at the -preview URL.

const r = (x, dp) => Math.round(x * 10 ** dp) / 10 ** dp;

// --- pure helpers (unit-tested) ---

export function micropayFit({ requests_per_day, per_request_value_usd, xrp_price_usd = 2.5, settlement_overhead_seconds = 0 } = {}) {
  const rpd = Number(requests_per_day);
  const value = Number(per_request_value_usd);
  const xrp = Number(xrp_price_usd);
  const overhead = Number(settlement_overhead_seconds);

  const fee_per_tx_usd = r(0.00001 * xrp, 8);
  const daily_fee_usd = r(0.00001 * xrp * rpd, 6);
  const fee_share_pct = r((daily_fee_usd / (value * rpd)) * 100, 4);
  const overhead_hours = r((overhead * rpd) / 3600, 2);

  let verdict;
  if (fee_share_pct <= 1 && overhead_hours <= 1) verdict = "micropay_viable";
  else if (fee_share_pct <= 10 && overhead_hours <= 4) verdict = "batch_first";
  else verdict = "skip";

  return { fee_per_tx_usd, daily_fee_usd, fee_share_pct, overhead_hours, verdict };
}

export function micropayCopy(s) {
  const panel = "the panel's ~$0.014 per 1000 XRPL tx (~0.00001 XRP each) is why per-request fees only die at extreme volumes";
  const copy = {
    micropay_viable: {
      money_note: `micropay fit: XRPL fees take ${s.fee_share_pct}% of revenue at ${s.requests_per_day} req/day and settlement adds ${s.overhead_hours} overhead-hours - ${panel}`,
      headline: `micropay_viable: settle per request on XRPL - fees cost ${s.daily_fee_usd} USD/day (${s.fee_share_pct}% of revenue) and overhead stays at ${s.overhead_hours} h/day`,
      action: "settle per request on XRPL and monitor the fee share monthly; if volume grows ~10x, rerun this check before the share crosses 1%",
    },
    batch_first: {
      money_note: `micropay fit: per-request fees or settlement overhead are too heavy for direct settlement but survivable batched - ${panel}`,
      headline: `batch_first: batch requests before XRPL settlement - per-request fees (${s.fee_share_pct}% share) or overhead (${s.overhead_hours} h/day) eat direct settlement alive`,
      action: "accumulate requests into one settlement per batch (or per day), price the batch as one micropayment, and rerun with the batched volume",
    },
    skip: {
      money_note: `micropay fit: at this volume and price the XRPL fee share and settlement overhead both break the unit economics - ${panel}`,
      headline: `skip: per-request XRPL settlement does not fit - ${s.fee_share_pct}% fee share and ${s.overhead_hours} overhead-hours/day mean the rails cost more than the data`,
      action: "do not settle per request here; move to a subscription or aggregate invoice model and revisit only if per-request value rises ~10x",
    },
  };
  return copy[s.verdict];
}

export function buildMicropayFit(v) {
  const s = micropayFit(v);
  const copy = micropayCopy({ ...s, requests_per_day: Number(v.requests_per_day) });
  return {
    verdict: s.verdict,
    fee_per_tx_usd: s.fee_per_tx_usd,
    daily_fee_usd: s.daily_fee_usd,
    fee_share_pct: s.fee_share_pct,
    overhead_hours: s.overhead_hours,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
  };
}

// --- tool object ---

export const micropayFitTool = {
  slug: "x402-xrpl-micropay-fit",
  path: "/api/x402/x402-xrpl-micropay-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno XRPL Micropay Fit Desk",
  tags: ["agent-tools", "xrpl", "micropayments", "unit-economics"],
  description:
    "x402 xrpl micropay fit calculator: Grades per-request data micropayments settled on XRPL: enter call volume and per-request price, get the fee share of revenue and settlement-overhead hours per day. x402-xrpl-micropay-fit returns micropay_viable, batch_first, or skip. Deterministic math, no account. $0.002 on Base. Params: requests_per_day= (required), per_request_value_usd= (required), xrp_price_usd=, settlement_overhead_seconds=.",
  params: {
    requests_per_day: { description: "API requests per day, required, integer >= 1" },
    per_request_value_usd: { description: "price per request in USD, required, > 0" },
    xrp_price_usd: { description: "XRP price in USD, optional, default 2.5" },
    settlement_overhead_seconds: { description: "settlement overhead seconds per request, optional, default 0" },
  },
  required: ["requests_per_day", "per_request_value_usd"],
  exampleQuery: {
    requests_per_day: "5000",
    per_request_value_usd: "0.05",
    xrp_price_usd: "2.5",
    settlement_overhead_seconds: "0.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      fee_per_tx_usd: { type: "number" },
      daily_fee_usd: { type: "number" },
      fee_share_pct: { type: "number" },
      overhead_hours: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["verdict", "fee_per_tx_usd", "daily_fee_usd", "fee_share_pct", "overhead_hours", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "micropay_viable",
      "fee_per_tx_usd": 0.000025,
      "daily_fee_usd": 0.125,
      "fee_share_pct": 0.05,
      "overhead_hours": 0.69,
      "money_note": "micropay fit: XRPL fees take 0.05% of revenue at 5000 req/day and settlement adds 0.69 overhead-hours - the panel's ~$0.014 per 1000 XRPL tx (~0.00001 XRP each) is why per-request fees only die at extreme volumes",
      "headline": "micropay_viable: settle per request on XRPL - fees cost 0.125 USD/day (0.05% of revenue) and overhead stays at 0.69 h/day",
      "action": "settle per request on XRPL and monitor the fee share monthly; if volume grows ~10x, rerun this check before the share crosses 1%"
    },
  validate(q) {
    if (q?.requests_per_day === undefined || String(q.requests_per_day).trim() === "")
      return { ok: false, error: "REQUESTS_PER_DAY_REQUIRED" };
    const rpd = Number(q.requests_per_day);
    if (!Number.isFinite(rpd) || !Number.isInteger(rpd) || rpd < 1)
      return { ok: false, error: "REQUESTS_PER_DAY_INVALID (integer >= 1)" };
    if (q?.per_request_value_usd === undefined || String(q.per_request_value_usd).trim() === "")
      return { ok: false, error: "PER_REQUEST_VALUE_USD_REQUIRED" };
    const value = Number(q.per_request_value_usd);
    if (!Number.isFinite(value) || value <= 0)
      return { ok: false, error: "PER_REQUEST_VALUE_USD_INVALID (positive number)" };
    const xrp = q.xrp_price_usd !== undefined && q.xrp_price_usd !== "" ? Number(q.xrp_price_usd) : 2.5;
    if (!Number.isFinite(xrp) || xrp <= 0)
      return { ok: false, error: "XRP_PRICE_USD_INVALID (positive number)" };
    const overhead =
      q.settlement_overhead_seconds !== undefined && q.settlement_overhead_seconds !== ""
        ? Number(q.settlement_overhead_seconds)
        : 0;
    if (!Number.isFinite(overhead) || overhead < 0)
      return { ok: false, error: "SETTLEMENT_OVERHEAD_SECONDS_INVALID (non-negative number)" };
    return { ok: true, value: { requests_per_day: rpd, per_request_value_usd: value, xrp_price_usd: xrp, settlement_overhead_seconds: overhead } };
  },
  async run(v) {
    return buildMicropayFit(v);
  },
};

export default micropayFitTool;
