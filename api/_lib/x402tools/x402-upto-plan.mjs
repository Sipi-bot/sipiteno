// x402-upto-plan: before an agent burns through an upto-style prepaid
// authorization (Visa/Artemis "Upto" payment model), check the cap against
// expected spend and its variance. One call answers "will this cap hold and
// what is the smallest safe cap": authorize_ok / risky / raise_cap, plus
// cap_min_safe with 2-sigma headroom. Pure math, no network. $0.002 USDC on
// Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;
const r6 = (x) => Math.round(x * 1e6) / 1e6;

// Abramowitz-Stegun 7.1.26 erf approximation, max error ~1.5e-7
export function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly = ((((1.061406429 * t + -1.453152027) * t + 1.421413741) * t + -0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}

export function normalCdf(z) {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

export function uptoVerdict(p_exceed) {
  if (p_exceed < 0.05) return "authorize_ok";
  if (p_exceed < 0.25) return "risky";
  return "raise_cap";
}

export function computeUptoPlan({ upto_cap_usd, expected_units, unit_price_usd, variance_pct } = {}) {
  const cap = Number(upto_cap_usd);
  const units = Number(expected_units);
  const price = Number(unit_price_usd);
  const variance = variance_pct === undefined || variance_pct === null || Number.isNaN(Number(variance_pct)) ? 20 : Number(variance_pct);

  const expected_spend = r2(units * price);
  const sigma = r4((expected_spend * variance) / 100);
  const utilization = cap > 0 ? r4(expected_spend / cap) : 1;
  const z = sigma === 0 ? (cap >= expected_spend ? 99 : -99) : r4((cap - expected_spend) / sigma);
  const p_exceed = r6(1 - normalCdf(z));
  const cap_min_safe = r4(expected_spend + 2 * sigma);
  const verdict = uptoVerdict(p_exceed);

  const pLabel = `${(p_exceed * 100).toFixed(2)}%`;
  const copy = {
    authorize_ok: {
      money_note:
        "upto cap: the authorization is free to SET but an agent that overshoots it spends real money - here the variance-tail risk of exceeding the cap is small, so authorize once and monitor actual burn",
      headline: `authorize_ok: expected spend ${expected_spend.toFixed(2)} USD against a ${cap.toFixed(2)} USD cap (${(utilization * 100).toFixed(1)}% utilized) - P(exceed) ${pLabel} - the cap holds`,
      action: "authorize the upto cap as sized; re-run when unit volume or price volatility changes so the tail stays under 5%",
    },
    risky: {
      money_note:
        "upto cap: the authorization is free to SET but the variance tail is now a visible slice of outcomes - roughly 1 in 4 or worse this cap gets exceeded and the overrun is your money",
      headline: `risky: expected spend ${expected_spend.toFixed(2)} USD against a ${cap.toFixed(2)} USD cap (${(utilization * 100).toFixed(1)}% utilized) - P(exceed) ${pLabel} - workable, not safe`,
      action: "authorize with eyes open - either accept the tail explicitly or bump the cap toward cap_min_safe so the exceed probability drops under 5%",
    },
    raise_cap: {
      money_note:
        "upto cap: the authorization is free to SET but here the cap sits too close to expected spend - the variance tail exceeds what a real budget justifies, so size it before granting agent autonomy",
      headline: `raise_cap: expected spend ${expected_spend.toFixed(2)} USD against a ${cap.toFixed(2)} USD cap (${(utilization * 100).toFixed(1)}% utilized) - P(exceed) ${pLabel} - the tail outruns the cap`,
      action: "do not grant this cap yet - raise it to at least cap_min_safe (expected spend plus 2 sigma) before authorizing agent spend",
    },
  };

  return {
    expected_spend,
    sigma,
    utilization,
    z,
    p_exceed,
    cap_min_safe,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const uptoPlanTool = {
  slug: "x402-upto-plan",
  path: "/api/x402/x402-upto-plan",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Upto Authorization Planner",
  tags: ["agent-tools", "x402", "payments"],
  description:
    "x402 upto plan: Before an agent burns an upto-style prepaid authorization, x402-upto-plan checks the cap against expected spend and its variance: expected spend, sigma, utilization, P(exceed) via a normal CDF. Use when sizing agent budgets under the Visa/Artemis Upto payment model. Returns p_exceed, cap_min_safe, authorize_ok / risky / raise_cap. Pure math, no network. $0.002 on Base. Params: upto_cap_usd= (required), expected_units= (required), unit_price_usd= (required), variance_pct= (default 20, 0-100).",
  params: {
    upto_cap_usd: { description: "the upto authorization cap in USD, required, > 0" },
    expected_units: { description: "expected units of spend this period, required, > 0" },
    unit_price_usd: { description: "price per unit in USD, required, > 0" },
    variance_pct: { description: "spend volatility as % of expected spend (1 sigma), default 20, range 0-100" },
  },
  required: ["upto_cap_usd", "expected_units", "unit_price_usd"],
  exampleQuery: {
    upto_cap_usd: "500",
    expected_units: "100",
    unit_price_usd: "2",
    variance_pct: "20",
  },
  outputSchema: {
    type: "object",
    properties: {
      expected_spend: { type: "number" },
      sigma: { type: "number" },
      utilization: { type: "number" },
      z: { type: "number" },
      p_exceed: { type: "number" },
      cap_min_safe: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["expected_spend", "sigma", "utilization", "z", "p_exceed", "cap_min_safe", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "expected_spend": 200,
      "sigma": 40,
      "utilization": 0.4,
      "z": 7.5,
      "p_exceed": 0,
      "cap_min_safe": 280,
      "verdict": "authorize_ok",
      "money_note": "upto cap: the authorization is free to SET but an agent that overshoots it spends real money - here the variance-tail risk of exceeding the cap is small, so authorize once and monitor actual burn",
      "headline": "authorize_ok: expected spend 200.00 USD against a 500.00 USD cap (40.0% utilized) - P(exceed) 0.00% - the cap holds",
      "action": "authorize the upto cap as sized; re-run when unit volume or price volatility changes so the tail stays under 5%"
    },
  validate(q) {
    if (q?.upto_cap_usd === undefined || String(q.upto_cap_usd).trim() === "") return { ok: false, error: "UPTO_CAP_USD_REQUIRED" };
    const cap = Number(q.upto_cap_usd);
    if (!Number.isFinite(cap) || cap <= 0) return { ok: false, error: "UPTO_CAP_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.expected_units === undefined || String(q.expected_units).trim() === "") return { ok: false, error: "EXPECTED_UNITS_REQUIRED" };
    const units = Number(q.expected_units);
    if (!Number.isFinite(units) || units <= 0) return { ok: false, error: "EXPECTED_UNITS_INVALID (POSITIVE NUMBER)" };
    if (q?.unit_price_usd === undefined || String(q.unit_price_usd).trim() === "") return { ok: false, error: "UNIT_PRICE_USD_REQUIRED" };
    const price = Number(q.unit_price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "UNIT_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    const varianceRaw = q.variance_pct;
    if (varianceRaw !== undefined && String(varianceRaw).trim() !== "") {
      const variance = Number(varianceRaw);
      if (!Number.isFinite(variance) || variance < 0 || variance > 100) return { ok: false, error: "VARIANCE_PCT_INVALID (0 TO 100)" };
    }
    return { ok: true, value: {
      upto_cap_usd: cap,
      expected_units: units,
      unit_price_usd: price,
      variance_pct: varianceRaw === undefined || String(varianceRaw).trim() === "" ? 20 : Number(varianceRaw),
    } };
  },
  async run(v) {
    return computeUptoPlan(v);
  },
};

export default uptoPlanTool;
