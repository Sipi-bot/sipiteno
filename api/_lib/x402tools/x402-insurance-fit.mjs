// x402-insurance-fit: pure offline model for x402 sellers asking "should I
// insure my refund exposure or self-insure it?". Given the endpoint price,
// daily call volume and refund rate, it computes the annual refund exposure
// and expected claim count, and returns a verdict with the numbers shown.
//   computeExposure({price_usdc, calls_per_day, refund_rate_pct})
//     -> { annual_refund_exposure, expected_claims, verdict }
//     verdict: insure_worthwhile / self_insure / negligible
// No network, no market data, deterministic. $0.002 on Base.

const r4 = (x) => Math.round(x * 10000) / 10000;

// Thresholds (USDC/year): below NEGLIGIBLE_FLOOR the exposure is rounding
// error; above INSURE_LINE a single bad month can exceed a typical premium
// band, so shifting the tail to an insurer is worth quoting.
const NEGLIGIBLE_FLOOR = 50;
const INSURE_LINE = 1000;

export function computeExposure({ price_usdc, calls_per_day, refund_rate_pct }) {
  const price = Number(price_usdc);
  const calls = Number(calls_per_day);
  const rate = Number(refund_rate_pct);
  if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_must_be_positive_number" };
  if (!Number.isFinite(calls) || calls < 0) return { ok: false, error: "calls_per_day_must_be_non_negative" };
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "refund_rate_pct_out_of_range" };

  const annual_calls = calls * 365;
  const expected_claims = annual_calls * (rate / 100);
  const annual_refund_exposure = expected_claims * price;
  const worst_month_exposure = (annual_refund_exposure / 12) * 2; // 2x average month as a rough tail proxy

  const verdict =
    annual_refund_exposure < NEGLIGIBLE_FLOOR
      ? "negligible"
      : annual_refund_exposure >= INSURE_LINE
        ? "insure_worthwhile"
        : "self_insure";

  return {
    ok: true,
    inputs: { price_usdc: price, calls_per_day: calls, refund_rate_pct: rate },
    annual_calls: r4(annual_calls),
    expected_claims: r4(expected_claims),
    annual_refund_exposure: r4(annual_refund_exposure),
    worst_month_exposure: r4(worst_month_exposure),
    thresholds: { negligible_below: NEGLIGIBLE_FLOOR, insure_above: INSURE_LINE },
    verdict,
  };
}

export const insuranceFitTool = {
  slug: "x402-insurance-fit",
  path: "/api/x402/x402-insurance-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Insurance Fit",
  tags: ["risk", "ai-agents"],
  description:
    "x402-insurance-fit: should an x402 seller insure refund exposure or self-insure? Pure offline model: give price_usdc, calls_per_day and refund_rate_pct; get annual refund exposure, expected claim count, a worst-month tail proxy and a verdict (insure_worthwhile / self_insure / negligible) with every number rounded to 4 decimals and thresholds shown. No network, no market data, deterministic. $0.002 on Base.",
  params: {
    price_usdc: { description: "price per call in USDC, e.g. 0.002" },
    calls_per_day: { description: "expected paid calls per day, e.g. 500" },
    refund_rate_pct: { description: "expected refund rate in percent, e.g. 3" },
  },
  required: ["price_usdc", "calls_per_day", "refund_rate_pct"],
  exampleQuery: { price_usdc: "0.002", calls_per_day: "500", refund_rate_pct: "3" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, annual_refund_exposure: { type: "number" }, expected_claims: { type: "number" }, "mode": { "type": "string" }, "ok": { "type": "boolean" }, "inputs": { "type": "object" }, "annual_calls": { "type": "number" }, "worst_month_exposure": { "type": "number" }, "thresholds": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "model",
      "ok": true,
      "inputs": {
        "price_usdc": 0.002,
        "calls_per_day": 500,
        "refund_rate_pct": 3
      },
      "annual_calls": 182500,
      "expected_claims": 5475,
      "annual_refund_exposure": 10.95,
      "worst_month_exposure": 1.825,
      "thresholds": {
        "negligible_below": 50,
        "insure_above": 1000
      },
      "verdict": "negligible",
      "headline": "negligible: 10.95 USDC/year - below the 50 USDC floor, do not spend thought on it",
      "action": "skip insurance; re-run this when call volume or refund rate moves",
      "source_note": "micro-insurance pricing convention (2026): cover is quoted against annual expected loss, so any seller can reproduce the math offline",
      "context_note": "risk family: x402-refund-sla (refund path), x402-insurance-fit (exposure sizing), x402-jurisdiction-check (compliance notes)",
      "money_note": "insure the tail you cannot fund, self-insure the noise you can - the numbers above are the whole argument"
    },
  validate(q) {
    const price = Number(q?.price_usdc);
    const calls = Number(q?.calls_per_day);
    const rate = Number(q?.refund_rate_pct);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_must_be_positive_number" };
    if (!Number.isFinite(calls) || calls < 0 || !String(q?.calls_per_day ?? "").trim()) return { ok: false, error: "calls_per_day_must_be_non_negative" };
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "refund_rate_pct_out_of_range" };
    return { ok: true, value: { price_usdc: price, calls_per_day: calls, refund_rate_pct: rate } };
  },
  async run(v) {
    const sourceNote = "micro-insurance pricing convention (2026): cover is quoted against annual expected loss, so any seller can reproduce the math offline";
    const e = computeExposure(v);
    const headline =
      e.verdict === "insure_worthwhile"
        ? `insure_worthwhile: ${e.annual_refund_exposure} USDC/year across ${e.expected_claims} expected claims - quote cover before the tail month bites`
        : e.verdict === "self_insure"
          ? `self_insure: ${e.annual_refund_exposure} USDC/year across ${e.expected_claims} expected claims - absorb it, a premium would cost more than the risk`
          : `negligible: ${e.annual_refund_exposure} USDC/year - below the ${NEGLIGIBLE_FLOOR} USDC floor, do not spend thought on it`;
    return {
      ok: true,
      result: {
        mode: "model",
        ...e,
        headline,
        action:
          e.verdict === "insure_worthwhile"
            ? "get quotes against the annual expected-loss number; negotiate on it, not on vibes"
            : e.verdict === "self_insure"
              ? "ring-fence a refund reserve equal to one worst month and revisit when volume doubles"
              : "skip insurance; re-run this when call volume or refund rate moves",
        source_note: sourceNote,
        context_note: "risk family: x402-refund-sla (refund path), x402-insurance-fit (exposure sizing), x402-jurisdiction-check (compliance notes)",
        money_note: "insure the tail you cannot fund, self-insure the noise you can - the numbers above are the whole argument",
      },
    };
  },
};
