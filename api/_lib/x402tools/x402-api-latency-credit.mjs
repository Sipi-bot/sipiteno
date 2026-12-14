// x402-api-latency-credit: an API latency SLA reads like a promise
// until p99 blows past it and nobody agrees on what the month owed
// you. Price the miss before you sign: severity ratio, the credit
// ladder it lands on, and the dollar value of a slow month. Offline
// arithmetic. Send promised_ms=, actual_p99_ms=, monthly_revenue=.
// $0.002 USDC on Base.
// Preview at /api/x402/x402-api-latency-credit-preview.

const r6 = (x) => Math.round(x * 1000000) / 1000000;
const r2 = (x) => Math.round(x * 100) / 100;

const creditLadder = [
  { maxRatio: 2, pct: 10 },
  { maxRatio: 3, pct: 25 },
  { maxRatio: 5, pct: 50 },
  { maxRatio: Infinity, pct: 100 },
];

export const apiLatencyCreditTool = {
  slug: "x402-api-latency-credit",
  path: "/api/x402/x402-api-latency-credit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno API Latency Credit",
  tags: ["agents", "sla", "cost"],
  description:
    "Price an API latency SLA miss before it happens: how far p99 overshoots the promised ms, which credit tier that severity earns (10/25/50/100%), and the dollar value of the month at stake. Offline arithmetic. Send promised_ms=, actual_p99_ms=, monthly_revenue=. $0.002 USDC on Base. Preview at /api/x402/x402-api-latency-credit-preview.",
  params: {
    promised_ms: { description: "SLA-promised p99 latency, ms" },
    actual_p99_ms: { description: "measured p99 latency, ms" },
    monthly_revenue: { description: "revenue this API handles per month" },
  },
  required: ["promised_ms", "actual_p99_ms", "monthly_revenue"],
  exampleQuery: { promised_ms: "500", actual_p99_ms: "1400", monthly_revenue: "8000" },
  outputSchema: { type: "object", properties: { credit_usd: { type: "number" }, "severity_ratio": { "type": "number" }, "excess_ms": { "type": "number" }, "credit_pct": { "type": "number" }, "revenue_at_risk": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "severity_ratio": 2.8,
      "excess_ms": 900,
      "credit_pct": 25,
      "credit_usd": 2000,
      "revenue_at_risk": 8000,
      "money_note": "p99 1400ms vs promised 500ms = 2.8x severity; ladder pays 25% of $8000/month = $2000",
      "action": "breach: 2.8x the promised p99, 25% credit = $2000"
    },
  validate(q) {
    for (const k of ["promised_ms", "actual_p99_ms", "monthly_revenue"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const promised = Number(q.promised_ms);
    const actual = Number(q.actual_p99_ms);
    const revenue = Number(q.monthly_revenue);
    if (!Number.isFinite(promised) || promised <= 0) return { ok: false, error: "promised_ms_invalid" };
    if (!Number.isFinite(actual) || actual < 0) return { ok: false, error: "actual_p99_ms_invalid" };
    if (!Number.isFinite(revenue) || revenue < 0) return { ok: false, error: "monthly_revenue_invalid" };
    return { ok: true, value: { promised, actual, revenue } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || typeof v.promised !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const ratio = r6(v.actual / v.promised);
    if (ratio <= 1) {
      return { ok: true, result: {
        severity_ratio: ratio, excess_ms: r6(v.actual - v.promised),
        credit_pct: 0, credit_usd: 0, revenue_at_risk: 0,
        money_note: `p99 ${v.actual}ms vs promised ${v.promised}ms: within SLA, no credit owed, no month at risk`,
        action: "inside SLA: no credit owed; keep the SLA wording because slow months happen to careful people too",
      } };
    }
    const tier = creditLadder.find((t) => ratio <= t.maxRatio);
    const excess = r6(v.actual - v.promised);
    const credit = r2(v.revenue * tier.pct / 100);
    const verdict = tier.pct >= 50
      ? `severe breach: ${ratio}x the promised p99, ${tier.pct}% credit = $${credit}`
      : `breach: ${ratio}x the promised p99, ${tier.pct}% credit = $${credit}`;
    return { ok: true, result: {
      severity_ratio: ratio, excess_ms: excess,
      credit_pct: tier.pct, credit_usd: credit, revenue_at_risk: v.revenue,
      money_note: `p99 ${v.actual}ms vs promised ${v.promised}ms = ${ratio}x severity; ladder pays ${tier.pct}% of $${v.revenue}/month = $${credit}`,
      action: verdict,
    } };
  },
};
