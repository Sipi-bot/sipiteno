// x402-chargeback-risk: pure offline model for x402 sellers asking "what does
// my refund/chargeback exposure actually cost per year?" - the seller-side
// number the agentic-economy panel named as missing ("sellers cannot price
// agent traffic until refund risk is a number, not a fear"). Given the
// endpoint price, refund rate and daily call volume, it computes expected
// refund claims and dollar exposure per year, plus a worst-month tail proxy,
// and returns a verdict with every number shown.
//   computeChargebackRisk({price_usdc, refund_rate_pct, calls_per_day})
//     -> { expected_claims, annual_refund_exposure, worst_month_exposure, verdict }
//     verdict: cb_negligible / cb_manageable / cb_serious / cb_critical
// No network, no market data, deterministic. $0.002 on Base. Preview at
// /api/x402/x402-chargeback-risk-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

// Thresholds (USDC/year of refund exposure): below 10 the exposure is
// rounding error; at 500 a serious month; at 5000 the refund line rivals a
// typical x402 seller's whole revenue.
const NEGLIGIBLE_CEILING = 10;
const SERIOUS_FLOOR = 500;
const CRITICAL_FLOOR = 5000;

export const CHARGEBACK_MODEL_VERSION = "cr.v1";

export function computeChargebackRisk({ price_usdc, refund_rate_pct, calls_per_day }) {
  const price = Number(price_usdc);
  const rate = Number(refund_rate_pct);
  const calls = Number(calls_per_day);
  if (!Number.isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "price_out_of_range" };
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "refund_rate_out_of_range" };
  if (!Number.isFinite(calls) || calls <= 0 || calls > 1000000) return { ok: false, error: "calls_out_of_range" };

  const annual_calls = calls * 365;
  const expected_claims = annual_calls * (rate / 100);
  const annual_refund_exposure = expected_claims * price;
  const worst_month_exposure = (annual_refund_exposure / 12) * 2; // 2x average month as a rough tail proxy

  const verdict =
    annual_refund_exposure < NEGLIGIBLE_CEILING
      ? "cb_negligible"
      : annual_refund_exposure < SERIOUS_FLOOR
        ? "cb_manageable"
        : annual_refund_exposure < CRITICAL_FLOOR
          ? "cb_serious"
          : "cb_critical";

  return {
    ok: true,
    model_version: CHARGEBACK_MODEL_VERSION,
    inputs: { price_usdc: price, refund_rate_pct: rate, calls_per_day: calls },
    annual_calls: r4(annual_calls),
    expected_claims: r4(expected_claims),
    annual_refund_exposure: r4(annual_refund_exposure),
    worst_month_exposure: r4(worst_month_exposure),
    thresholds: { negligible_below: NEGLIGIBLE_CEILING, serious_above: SERIOUS_FLOOR, critical_above: CRITICAL_FLOOR },
    verdict,
  };
}

export const chargebackRiskTool = {
  slug: "x402-chargeback-risk",
  path: "/api/x402/x402-chargeback-risk",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Chargeback Risk",
  tags: ["trust", "ai-agents"],
  description:
    "x402-chargeback-risk: what does refund/chargeback exposure cost an x402 seller per year? Pure offline model: give price_usdc, refund_rate_pct and calls_per_day; get expected refund claims, annual dollar exposure, a worst-month tail proxy and a verdict (cb_negligible / cb_manageable / cb_serious / cb_critical) with every number rounded to 4 decimals and thresholds shown. No network, deterministic. $0.002 on Base.",
  params: {
    price_usdc: { description: "price per call in USDC, e.g. 0.002" },
    refund_rate_pct: { description: "expected refund/chargeback rate in percent, e.g. 3" },
    calls_per_day: { description: "expected paid calls per day, e.g. 500" },
  },
  required: [],
  exampleQuery: { price_usdc: "0.002", refund_rate_pct: "3", calls_per_day: "500" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, annual_refund_exposure: { type: "number" }, expected_claims: { type: "number" }, "mode": { "type": "string" }, "ok": { "type": "boolean" }, "model_version": { "type": "string" }, "inputs": { "type": "object" }, "annual_calls": { "type": "number" }, "worst_month_exposure": { "type": "number" }, "thresholds": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "model",
      "ok": true,
      "model_version": "cr.v1",
      "inputs": {
        "price_usdc": 0.002,
        "refund_rate_pct": 3,
        "calls_per_day": 500
      },
      "annual_calls": 182500,
      "expected_claims": 5475,
      "annual_refund_exposure": 10.95,
      "worst_month_exposure": 1.825,
      "thresholds": {
        "negligible_below": 10,
        "serious_above": 500,
        "critical_above": 5000
      },
      "verdict": "cb_manageable",
      "headline": "cb_manageable: 10.95 USDC/year across 5475 expected claims - ring-fence one worst month and monitor",
      "action": "ring-fence a refund reserve and re-run when volume or refund rate moves",
      "source_note": "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): sellers cannot price agent traffic until refund and chargeback risk is a number, not a fear",
      "context_note": "trust family: x402-refund-sla (refund path), x402-refund-buffer-fit (refund float), x402-chargeback-risk (exposure sizing)",
      "money_note": "an exposure you have not priced is a refund you will pay at the worst possible moment"
    },
  validate(q) {
    const price = Number(q?.price_usdc);
    const rate = Number(q?.refund_rate_pct);
    const calls = Number(q?.calls_per_day);
    if (!Number.isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "price_out_of_range" };
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "refund_rate_out_of_range" };
    if (!Number.isFinite(calls) || calls <= 0 || calls > 1000000) return { ok: false, error: "calls_out_of_range" };
    return { ok: true, value: { price_usdc: price, refund_rate_pct: rate, calls_per_day: calls } };
  },
  async run(v) {
    const sourceNote = "agentic-economy consensus (TechCrunch Disrupt 2026 agentic-economy panel): sellers cannot price agent traffic until refund and chargeback risk is a number, not a fear";
    const e = computeChargebackRisk(v);
    if (!e.ok) return { ok: false, error: e.error };
    const headline =
      e.verdict === "cb_critical"
        ? `cb_critical: ${e.annual_refund_exposure} USDC/year across ${e.expected_claims} expected claims - refund outflow rivals revenue, fix the product before scaling`
        : e.verdict === "cb_serious"
          ? `cb_serious: ${e.annual_refund_exposure} USDC/year across ${e.expected_claims} expected claims - budget a reserve and attack the refund causes`
          : e.verdict === "cb_manageable"
            ? `cb_manageable: ${e.annual_refund_exposure} USDC/year across ${e.expected_claims} expected claims - ring-fence one worst month and monitor`
            : `cb_negligible: ${e.annual_refund_exposure} USDC/year - below the ${NEGLIGIBLE_CEILING} USDC ceiling, do not spend thought on it`;
    return {
      ok: true,
      result: {
        mode: "model",
        ...e,
        headline,
        action:
          e.verdict === "cb_critical"
            ? "halt paid scaling; publish a refund SLA, cut the failure causes, re-run this model weekly"
            : e.verdict === "cb_serious"
              ? "set a refund reserve equal to one worst month and publish the refund path so claims arrive predictably"
              : e.verdict === "cb_manageable"
                ? "ring-fence a refund reserve and re-run when volume or refund rate moves"
                : "skip the reserve; re-run this when call volume or refund rate moves",
        source_note: sourceNote,
        context_note: "trust family: x402-refund-sla (refund path), x402-refund-buffer-fit (refund float), x402-chargeback-risk (exposure sizing)",
        money_note: "an exposure you have not priced is a refund you will pay at the worst possible moment",
      },
    };
  },
};
