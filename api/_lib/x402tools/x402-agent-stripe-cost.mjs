// x402-agent-stripe-cost: payment-processing overhead analog for agentic
// economy - what does the card stack really take beyond the base fee?
// Dispute fees plus international-card upcharge, returning fight_disputes /
// route_intl / fees_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function stripeCost(v) {
  const orders = Math.max(1, Math.round(v.gmv_monthly_usd / v.aov_usd));
  const dispute_pct = Math.round((v.disputes_per_month / orders) * 10000) / 100;
  const dispute_fees_usd = round2(v.disputes_per_month * v.dispute_fee_usd);
  const intl_upcharge_usd = round2(v.gmv_monthly_usd * (v.intl_pct / 100) * (v.intl_fee_pct / 100));
  const total_overhead_usd = round2(dispute_fees_usd + intl_upcharge_usd);
  const overhead_pct = Math.round((total_overhead_usd / v.gmv_monthly_usd) * 10000) / 100;
  let verdict;
  if (dispute_pct >= 0.9) verdict = "fight_disputes";
  else if (intl_upcharge_usd > v.gmv_monthly_usd * 0.002) verdict = "route_intl";
  else verdict = "fees_healthy";
  const copy = {
    fight_disputes: {
      money_note: "payments: dispute rate nears one percent of orders - every lost case pays fifteen plus the sale",
      action: "turn on 3D-Secure for risky cards and answer every dispute inside the evidence window",
    },
    route_intl: {
      money_note: "payments: international cards add a cross-border upcharge that dwarfs the base rate",
      action: "route international volume to a local acquirer or a wallet that clears domestically",
    },
    fees_healthy: {
      money_note: "payments: dispute drag and cross-border upcharge are in a sane band",
      action: "no action needed; re-check when volume doubles",
    },
  };
  const headline = `${verdict}: ${total_overhead_usd.toFixed(2)} USD/month in dispute fees plus international upcharge (${dispute_pct} percent of ${orders} orders disputed, ${overhead_pct} percent of GMV)`;
  return {
    orders,
    dispute_pct,
    dispute_fees_usd,
    intl_upcharge_usd,
    total_overhead_usd,
    overhead_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const stripeCostTool = {
  slug: "x402-agent-stripe-cost",
  path: "/api/x402/x402-agent-stripe-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Stripe Cost",
  tags: ["agent-tools", "payments", "cost"],
  description:
    "x402-agent-stripe-cost: what does the card stack really take beyond the base fee? Dispute fees plus international-card upcharge against GMV, returning overhead per month and fight_disputes / route_intl / fees_healthy. Params: gmv_monthly_usd= (required), aov_usd=, disputes_per_month=, dispute_fee_usd=, intl_pct=, intl_fee_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    gmv_monthly_usd: { description: "processed volume per month, required" },
    aov_usd: { description: "average order value, default 50" },
    disputes_per_month: { description: "chargebacks per month, default 3" },
    dispute_fee_usd: { description: "fee per dispute, default 15" },
    intl_pct: { description: "percent of volume on international cards 0-100, default 20" },
    intl_fee_pct: { description: "cross-border upcharge percent, default 1.5" },
  },
  required: ["gmv_monthly_usd"],
  exampleQuery: {
    gmv_monthly_usd: "50000",
    aov_usd: "50",
    disputes_per_month: "5",
    dispute_fee_usd: "15",
    intl_pct: "20",
    intl_fee_pct: "1.5",
  },
  outputSchema: { type: "object", properties: { orders: { type: "number" }, dispute_pct: { type: "number" }, dispute_fees_usd: { type: "number" }, intl_upcharge_usd: { type: "number" }, total_overhead_usd: { type: "number" }, overhead_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_overhead_usd", "dispute_pct"] },
  outputExample: {
    orders: 1000,
    dispute_pct: 0.5,
    dispute_fees_usd: 75,
    intl_upcharge_usd: 150,
    total_overhead_usd: 225,
    overhead_pct: 0.45,
    verdict: "route_intl",
    money_note: "payments: international cards add a cross-border upcharge that dwarfs the base rate",
    headline: "route_intl: 225.00 USD/month in dispute fees plus international upcharge (0.5 percent of 1000 orders disputed, 0.45 percent of GMV)",
    action: "route international volume to a local acquirer or a wallet that clears domestically",
  },
  validate(q) {
    const gmv_monthly_usd = Number(q?.gmv_monthly_usd);
    if (!Number.isFinite(gmv_monthly_usd) || gmv_monthly_usd <= 0) return { ok: false, error: "GMV_MONTHLY_USD_INVALID (positive number)" };
    const aov_usd = q.aov_usd !== undefined && q.aov_usd !== "" ? Number(q.aov_usd) : 50;
    if (!Number.isFinite(aov_usd) || aov_usd <= 0) return { ok: false, error: "AOV_USD_INVALID (positive number)" };
    const disputes_per_month = q.disputes_per_month !== undefined && q.disputes_per_month !== "" ? Number(q.disputes_per_month) : 3;
    if (!Number.isInteger(disputes_per_month) || disputes_per_month < 0) return { ok: false, error: "DISPUTES_PER_MONTH_INVALID (integer >= 0)" };
    const dispute_fee_usd = q.dispute_fee_usd !== undefined && q.dispute_fee_usd !== "" ? Number(q.dispute_fee_usd) : 15;
    if (!Number.isFinite(dispute_fee_usd) || dispute_fee_usd <= 0) return { ok: false, error: "DISPUTE_FEE_USD_INVALID (positive number)" };
    const intl_pct = q.intl_pct !== undefined && q.intl_pct !== "" ? Number(q.intl_pct) : 20;
    if (!Number.isFinite(intl_pct) || intl_pct < 0 || intl_pct > 100) return { ok: false, error: "INTL_PCT_INVALID (number 0-100)" };
    const intl_fee_pct = q.intl_fee_pct !== undefined && q.intl_fee_pct !== "" ? Number(q.intl_fee_pct) : 1.5;
    if (!Number.isFinite(intl_fee_pct) || intl_fee_pct < 0 || intl_fee_pct > 100) return { ok: false, error: "INTL_FEE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { gmv_monthly_usd, aov_usd, disputes_per_month, dispute_fee_usd, intl_pct, intl_fee_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return stripeCost(w.value);
  },
};

export default stripeCostTool;
