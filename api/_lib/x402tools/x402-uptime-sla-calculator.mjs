// x402-uptime-sla-calculator: agents promise 99.9% uptime in
// contracts and rarely price what a breach costs before signing.
// Turn an SLA into numbers: allowed downtime per month, what a
// real outage costs in credits owed, and revenue at risk.
// Offline arithmetic. Send sla_pct= (0..100, e.g. 99.9),
// monthly_revenue= (default 0), actual_downtime_min= (default 0).
// Credits use a typical SaaS ladder: at or above 99.0 -> 10%,
// below 99.0 -> 25%, below 98.0 -> 50%, below 95.0 -> 100%.
// $0.002 USDC on Base.
// Preview at /api/x402/x402-uptime-sla-calculator-preview.

const MIN_PER_MONTH = 30 * 24 * 60; // 43200
const creditPct = (sla) => sla >= 99.0 ? 10 : sla >= 98.0 ? 25 : sla >= 95.0 ? 50 : 100;
const r6 = (x) => Math.round(x * 1000000) / 1000000;
const r2 = (x) => Math.round(x * 100) / 100;

export const uptimeSlaCalculatorTool = {
  slug: "x402-uptime-sla-calculator",
  path: "/api/x402/x402-uptime-sla-calculator",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Uptime SLA Calculator",
  tags: ["agents", "sla", "uptime"],
  description:
    "Price an SLA before you sign it: allowed downtime per month, credits owed at a real outage level, and revenue at risk. Offline arithmetic. Send sla_pct=, monthly_revenue=, actual_downtime_min=. $0.002 USDC on Base. Preview at /api/x402/x402-uptime-sla-calculator-preview.",
  params: {
    sla_pct: { description: "promised uptime, 0..100, e.g. 99.9" },
    monthly_revenue: { description: "monthly revenue under this SLA, default 0" },
    actual_downtime_min: { description: "real downtime last month, minutes, default 0" },
  },
  required: ["sla_pct"],
  exampleQuery: { sla_pct: "99.9", monthly_revenue: "5000", actual_downtime_min: "90" },
  outputSchema: { type: "object", properties: { allowed_downtime_min: { type: "number" }, "sla_pct": { "type": "number" }, "actual_downtime_min": { "type": "number" }, "actual_uptime_pct": { "type": "number" }, "breached": { "type": "boolean" }, "credit_owed_pct": { "type": "number" }, "credit_owed_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "sla_pct": 99.9,
      "allowed_downtime_min": 43.2,
      "actual_downtime_min": 90,
      "actual_uptime_pct": 99.791667,
      "breached": true,
      "credit_owed_pct": 10,
      "credit_owed_usd": 500,
      "money_note": "99.9% SLA allows 43.2 minutes down per month; actual 90 min breaches it, 10% credit = $500",
      "action": "owe the customer 10%: schedule credits proactively, silence turns one outage into a churned account"
    },
  validate(q) {
    if (q?.sla_pct === undefined) return { ok: false, error: "sla_pct_required" };
    const sla = Number(q.sla_pct);
    if (!Number.isFinite(sla) || sla <= 0 || sla > 100) return { ok: false, error: "sla_pct_invalid" };
    return { ok: true, value: {
      sla,
      monthly_revenue: Math.max(0, Number(q?.monthly_revenue) || 0),
      actual_downtime_min: Math.max(0, Number(q?.actual_downtime_min) || 0),
    } };
  },
  async run(v) {
    const sla = Number(v.sla ?? v.sla_pct);
    const monthly_revenue = Math.max(0, Number(v.monthly_revenue) || 0);
    const actual = Math.max(0, Number(v.actual_downtime_min) || 0);
    const allowed = r6(MIN_PER_MONTH * (1 - sla / 100));
    const actual_sla = r6(100 * (1 - actual / MIN_PER_MONTH));
    const breached = actual > allowed;
    const credit_pct = breached ? creditPct(actual_sla) : 0;
    const credit_usd = r2(monthly_revenue * credit_pct / 100);
    const downtime_pct_str = allowed >= 60 ? `${r6(allowed / 60)} hours` : `${allowed} minutes`;
    return { ok: true, result: {
      sla_pct: sla,
      allowed_downtime_min: allowed,
      actual_downtime_min: actual,
      actual_uptime_pct: actual_sla,
      breached,
      credit_owed_pct: credit_pct,
      credit_owed_usd: credit_usd,
      money_note: `${sla}% SLA allows ${downtime_pct_str} down per month; ${breached ? `actual ${actual} min breaches it, ${credit_pct}% credit = $${credit_usd}` : `actual ${actual} min is inside the budget`}`,
      action: breached
        ? `owe the customer ${credit_pct}%: schedule credits proactively, silence turns one outage into a churned account`
        : "budget is healthy, but price credits into the contract now: one bad deploy can eat the whole allowance",
    } };
  },
};
