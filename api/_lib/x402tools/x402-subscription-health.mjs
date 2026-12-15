// x402-subscription-health: churn SaaS analog - is the subscription base
// healthy: MRR, net monthly change, months to half the base, the ceiling on
// sane retention spend, and a healthy / watch / bleeding verdict.

const round2 = (n) => Math.round(n * 100) / 100;

export function subsHealth(v = {}) {
  const mrr = round2(v.active_subscribers * v.arpu_usd);
  const churned_per_month = Math.round(v.active_subscribers * (v.monthly_churn_pct / 100));
  const net_change = v.new_per_month - churned_per_month;
  let months_to_half;
  if (net_change >= 0) months_to_half = 999;
  else {
    const next = v.active_subscribers + net_change;
    months_to_half = next <= 0 ? 0 : Math.ceil(Math.log(0.5) / Math.log(next / v.active_subscribers));
    if (!Number.isFinite(months_to_half)) months_to_half = 999;
    months_to_half = Math.min(999, Math.max(0, months_to_half));
  }
  const recovery_ceiling = round2(mrr * (v.monthly_churn_pct / 100) * 3);
  const revenue_at_risk_usd = round2(churned_per_month * v.arpu_usd);
  const g = v.active_subscribers > 0 ? (v.active_subscribers + net_change) / v.active_subscribers : 0;
  const projected_12mo_mrr_usd = round2(Math.max(0, mrr * Math.pow(g, 12)));
  const hasPrev = v.prev_mrr_usd !== undefined && v.prev_mrr_usd !== null && Number.isFinite(Number(v.prev_mrr_usd)) && Number(v.prev_mrr_usd) >= 0;
  let delta = null;
  if (hasPrev) {
    const prev = round2(Number(v.prev_mrr_usd));
    const d = round2(mrr - prev);
    const direction = d > 0 ? "improving" : d < 0 ? "worsening" : "flat";
    delta = {
      prev_mrr_usd: prev,
      mrr_delta_usd: d,
      mrr_delta_pct: prev > 0 ? round2((d / prev) * 100) : null,
      trend: direction,
    };
  }
  let verdict;
  if (months_to_half >= 24) verdict = "healthy";
  else if (months_to_half >= 12) verdict = "watch";
  else verdict = "bleeding";
  const copy = {
    healthy: {
      money_note: "subscription health: the base grows or decays slower than 2 years to half - spend on acquisition, not rescue",
      headline: `healthy: ${Math.round(mrr)} USD MRR, half-life ${months_to_half}+ months - the base holds`,
      action: "keep acquisition spend as the lever; re-score after any price change",
    },
    watch: {
      money_note: "subscription health: the base halves in 12-24 months at this churn - a year is enough to fix it, but not enough to ignore it",
      headline: `watch: half the base in ${months_to_half} months - churn is winning slowly`,
      action: "fix onboarding and cancel-flow first; spend up to the retention ceiling on saves, not discounts",
    },
    bleeding: {
      money_note: "subscription health: the base halves in under a year - churn outpaces acquisition and discounts will only slow the bleed",
      headline: `bleeding: half the base in ${months_to_half} months - acquisition is losing to churn`,
      action: "stop paid acquisition until churn is fixed; call every cancel in the next 30 days personally",
    },
  };
  return {
    verdict,
    mrr_usd: mrr,
    churned_per_month,
    net_change,
    months_to_half,
    recovery_ceiling_usd: recovery_ceiling,
    revenue_at_risk_usd,
    projected_12mo_mrr_usd,
    ...(delta ? { delta } : {}),
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const subscriptionHealthTool = {
  slug: "x402-subscription-health",
  path: "/api/x402/x402-subscription-health",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Subscription Health",
  tags: ["agent-tools", "saas-ops", "churn"],
  description:
    "x402-subscription-health: is the subscription base healthy? Computes MRR, net monthly change, months to half the base at current churn, revenue at risk, projected MRR in 12 months, and the ceiling on sane retention spend, returning healthy / watch / bleeding. prev_mrr_usd= adds an mrr delta and improving / flat / worsening trend. Deterministic, no account, $0.002 on Base. Params: active_subscribers= (required), monthly_churn_pct= (required, 0-50), arpu_usd=, new_per_month=, prev_mrr_usd=.",
  params: {
    active_subscribers: { description: "active subscribers, required" },
    monthly_churn_pct: { description: "monthly churn percent 0-50, required" },
    arpu_usd: { description: "monthly revenue per subscriber, required" },
    new_per_month: { description: "new subscribers per month, default 0" },
    prev_mrr_usd: { description: "MRR from your previous call (USD >= 0); adds delta and trend" },
  },
  required: ["active_subscribers", "monthly_churn_pct", "arpu_usd"],
  exampleQuery: {
    active_subscribers: "800",
    monthly_churn_pct: "2.5",
    arpu_usd: "29",
    new_per_month: "12",
    prev_mrr_usd: "22500",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, mrr_usd: { type: "number" }, months_to_half: { type: "number" }, recovery_ceiling_usd: { type: "number" }, "churned_per_month": { "type": "number" }, "net_change": { "type": "number" }, "revenue_at_risk_usd": { "type": "number" }, "projected_12mo_mrr_usd": { "type": "number" }, "delta": { "type": "object" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "mrr_usd", "months_to_half", "recovery_ceiling_usd", "revenue_at_risk_usd", "projected_12mo_mrr_usd"] },
  outputExample: {
      "verdict": "healthy",
      "mrr_usd": 23200,
      "churned_per_month": 20,
      "net_change": -8,
      "months_to_half": 69,
      "recovery_ceiling_usd": 1740,
      "revenue_at_risk_usd": 580,
      "projected_12mo_mrr_usd": 20564.13,
      "delta": { "prev_mrr_usd": 22500, "mrr_delta_usd": 700, "mrr_delta_pct": 3.11, "trend": "improving" },
      "money_note": "subscription health: the base grows or decays slower than 2 years to half - spend on acquisition, not rescue",
      "headline": "healthy: 23200 USD MRR, half-life 69+ months - the base holds",
      "action": "keep acquisition spend as the lever; re-score after any price change"
    },
  validate(q) {
    const active_subscribers = Number(q?.active_subscribers);
    if (!Number.isInteger(active_subscribers) || active_subscribers < 1) return { ok: false, error: "ACTIVE_SUBSCRIBERS_INVALID (integer >= 1)" };
    const monthly_churn_pct = Number(q.monthly_churn_pct);
    if (!Number.isFinite(monthly_churn_pct) || monthly_churn_pct < 0 || monthly_churn_pct > 50) return { ok: false, error: "MONTHLY_CHURN_PCT_INVALID (number 0-50)" };
    const arpu_usd = Number(q.arpu_usd);
    if (!Number.isFinite(arpu_usd) || arpu_usd <= 0) return { ok: false, error: "ARPU_INVALID (positive number)" };
    const new_per_month = q.new_per_month !== undefined && q.new_per_month !== "" ? Number(q.new_per_month) : 0;
    if (!Number.isInteger(new_per_month) || new_per_month < 0) return { ok: false, error: "NEW_PER_MONTH_INVALID (integer >= 0)" };
    const prev_mrr_usd = q.prev_mrr_usd !== undefined && q.prev_mrr_usd !== "" ? Number(q.prev_mrr_usd) : undefined;
    if (prev_mrr_usd !== undefined && (!Number.isFinite(prev_mrr_usd) || prev_mrr_usd < 0)) return { ok: false, error: "PREV_MRR_INVALID (number >= 0)" };
    return { ok: true, value: { active_subscribers, monthly_churn_pct, arpu_usd, new_per_month, ...(prev_mrr_usd !== undefined ? { prev_mrr_usd } : {}) } };
  },
  async run(v) {
    return subsHealth(v);
  },
};

export default subscriptionHealthTool;
