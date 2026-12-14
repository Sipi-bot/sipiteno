// x402-spend-forecast: buyer-side budget math for agent tool spend. Given a
// per-call price and expected calls per day (plus optional variance and budget
// cap), returns daily/monthly spend, a p90 estimate with burst factor, break
// point vs a cap, and a plain verdict: within budget / tight / over.
// Charged $0.005 when the forecast resolves; bad input costs nothing.

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v < 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const spendForecastTool = {
  slug: "x402-spend-forecast",
  path: "/api/x402/x402-spend-forecast",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Spend Forecast",
  tags: ["x402", "budget", "forecast", "spend", "agents"],
  description:
    "x402 spend forecast calculator: How much will my agent spend on this paid tool? Send the price per call in USDC, expected calls per day, an optional busy-day multiplier, and an optional monthly budget cap, and get the forecast: daily and monthly spend, p90 month with bursts, calls before the cap is hit, and a plain verdict: within budget / tight / over. Charged when the forecast resolves. $0.005 USDC on Base. Preview at /api/x402/x402-spend-forecast-preview.",
  params: {
    price_per_call: { description: "Price per call in USDC, e.g. 0.003" },
    calls_per_day: { description: "Expected calls per day, e.g. 200" },
    burst: { description: "Optional busy-day multiplier, default 1.5 (p90)" },
    budget: { description: "Optional monthly budget cap in USDC" },
  },
  required: ["price_per_call", "calls_per_day"],
  exampleQuery: { price_per_call: "0.003", calls_per_day: "200", budget: "30" },
  outputSchema: {
    type: "object",
    properties: { daily: { type: "number" }, monthly: { type: "number" }, verdict: { type: "string" }, "price_per_call": { "type": "number" }, "calls_per_day": { "type": "number" }, "burst": { "type": "number" }, "budget": { "type": "number" }, "monthly_p90": { "type": "number" } },
    required: ["daily", "monthly", "verdict"],
  },
  outputExample: {
      "price_per_call": 0.003,
      "calls_per_day": 200,
      "burst": 1.5,
      "budget": 30,
      "daily": 0.6,
      "monthly": 18,
      "monthly_p90": 27,
      "verdict": "within budget: 18 USDC/month typical, 27 at p90 bursts, cap 30 leaves 3 headroom"
    },
  validate(q) {
    const price = num(q?.price_per_call);
    const calls = num(q?.calls_per_day);
    const burst = num(q?.burst) == null ? 1.5 : num(q?.burst);
    const budget = num(q?.budget);
    if (price == null || price <= 0) return { ok: false, error: "invalid_price", hint: "price per call like 0.003" };
    if (calls == null || calls <= 0 || calls > 1e6) return { ok: false, error: "invalid_calls", hint: "calls per day like 200" };
    if (burst < 1 || burst > 10) return { ok: false, error: "invalid_burst", hint: "busy-day multiplier between 1 and 10" };
    return { ok: true, value: { price, calls, burst, budget } };
  },
  async run(v) {
    const price = num(v.price ?? v.price_per_call);
    const calls = num(v.calls ?? v.calls_per_day);
    const burst = num(v.burst) == null ? 1.5 : num(v.burst);
    const budget = num(v.budget);
    const daily = Math.round(price * calls * 1e6) / 1e6;
    const monthly = Math.round(daily * 30 * 1e6) / 1e6;
    const p90 = Math.round(monthly * burst * 1e6) / 1e6;
    let verdict;
    if (budget != null) {
      if (p90 <= budget) {
        const headroom = Math.round((budget - p90) * 1e6) / 1e6;
        verdict = "within budget: " + monthly + " USDC/month typical, " + p90 + " at p90 bursts, cap " + budget + " leaves " + headroom + " headroom";
      } else if (monthly <= budget) {
        verdict = "tight: " + monthly + " USDC/month typical fits the " + budget + " cap, but p90 bursts reach " + p90 + " - trim calls or raise the cap";
      } else {
        const daysToCap = budget > 0 ? Math.floor(budget / daily) : 0;
        verdict = "over budget: " + monthly + " USDC/month exceeds the " + budget + " cap; the cap lasts " + daysToCap + " days at " + daily + "/day";
      }
    } else {
      verdict = monthly + " USDC/month typical, " + p90 + " at p90 bursts (" + calls + " calls/day at " + price + " per call)";
    }
    return { ok: true, result: { price_per_call: price, calls_per_day: calls, burst, budget, daily, monthly, monthly_p90: p90, verdict } };
  },
};
