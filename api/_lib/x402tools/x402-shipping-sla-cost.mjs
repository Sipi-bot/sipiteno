// x402-shipping-sla-cost: before an ops lead renews a carrier contract or
// buys an AfterShip-tier monitoring plan, price what late deliveries already
// cost this month: SLA credits owed on late orders plus the revenue walking
// away with churned late-delivery customers. One call answers "is this
// carrier bleeding us": fix_carrier / renegotiate_sla / within_tolerance.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const defaultNum = (raw, dflt) => {
  if (raw === undefined || String(raw).trim() === "" || Number.isNaN(Number(raw))) return dflt;
  return Number(raw);
};
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function slaVerdict(cost_pct_of_revenue) {
  if (cost_pct_of_revenue > 5) return "fix_carrier";
  if (cost_pct_of_revenue >= 2) return "renegotiate_sla";
  return "within_tolerance";
}

export function shippingSlaCost({ orders_per_month, avg_order_value_usd, late_delivery_pct, sla_credit_pct, churn_from_late_pct, clv_usd } = {}) {
  const orders = Number(orders_per_month);
  const aov = Number(avg_order_value_usd);
  const latePct = Number(late_delivery_pct);
  const creditPct = defaultNum(sla_credit_pct, 10);
  const churnPct = defaultNum(churn_from_late_pct, 4);
  const clv = defaultNum(clv_usd, 120);

  const late_orders = r2((orders * latePct) / 100);
  const revenue = r2(orders * aov);
  const credit_cost = r2(late_orders * aov * (creditPct / 100));
  const churn_revenue_loss = r2(late_orders * (churnPct / 100) * clv);
  const total_monthly_cost = r2(credit_cost + churn_revenue_loss);
  const cost_pct_of_revenue = revenue > 0 ? r4((total_monthly_cost / revenue) * 100) : 0;
  const verdict = slaVerdict(cost_pct_of_revenue);

  const copy = {
    fix_carrier: {
      money_note: "shipping sla cost: late deliveries eat over 5% of monthly revenue - credits plus churn are not a rounding error anymore, so the carrier contract itself is the problem",
      rerun_trigger: "switch or escalate the carrier now; re-run after the first month on the new carrier or if late_delivery_pct moves a full point either way",
    },
    renegotiate_sla: {
      money_note: "shipping sla cost: late deliveries cost 2-5% of monthly revenue - enough to fund a renegotiation conversation but not enough to rip out the contract",
      rerun_trigger: "take the total_monthly_cost figure into the SLA renegotiation; re-run monthly or when late_delivery_pct crosses 2% of orders",
    },
    within_tolerance: {
      money_note: "shipping sla cost: late deliveries stay under 2% of monthly revenue - credits and churn are tolerable noise, keep the carrier and keep watching",
      rerun_trigger: "keep the current carrier; re-run when order volume shifts over 20% or a peak season pushes late_delivery_pct up",
    },
  };

  return {
    late_orders,
    credit_cost,
    churn_revenue_loss,
    total_monthly_cost,
    cost_pct_of_revenue,
    verdict,
    money_note: copy[verdict].money_note,
    rerun_trigger: copy[verdict].rerun_trigger,
  };
}

// --- tool object ---

export const shippingSlaCostTool = {
  slug: "x402-shipping-sla-cost",
  path: "/api/x402/x402-shipping-sla-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Shipping SLA Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-shipping-sla-cost prices late deliveries per month: SLA credits owed plus revenue lost to churned late-delivery customers. Use before a carrier contract renewal. Returns late_orders, credit_cost, churn_revenue_loss, total_monthly_cost, cost_pct_of_revenue, fix_carrier / renegotiate_sla / within_tolerance. Pure math, no network. $0.002 on Base. Params: orders_per_month=, avg_order_value_usd=, late_delivery_pct= (all required), sla_credit_pct=, churn_from_late_pct=, clv_usd=.",
  params: {
    orders_per_month: { description: "orders shipped per month, required, integer >= 1" },
    avg_order_value_usd: { description: "average order value in USD, required, > 0" },
    late_delivery_pct: { description: "percent of orders delivered late, required, 0-100" },
    sla_credit_pct: { description: "SLA credit as percent of late-order value, default 10" },
    churn_from_late_pct: { description: "percent of late-delivery customers who churn, default 4" },
    clv_usd: { description: "customer lifetime value in USD, default 120" },
  },
  required: ["orders_per_month", "avg_order_value_usd", "late_delivery_pct"],
  exampleQuery: {
    orders_per_month: "3000",
    avg_order_value_usd: "85",
    late_delivery_pct: "1.2",
    sla_credit_pct: "10",
    churn_from_late_pct: "4",
    clv_usd: "120",
  },
  outputSchema: {
    type: "object",
    properties: {
      late_orders: { type: "number" },
      credit_cost: { type: "number" },
      churn_revenue_loss: { type: "number" },
      total_monthly_cost: { type: "number" },
      cost_pct_of_revenue: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      rerun_trigger: { type: "string" },
    },
    required: ["late_orders", "credit_cost", "churn_revenue_loss", "total_monthly_cost", "cost_pct_of_revenue", "verdict", "money_note", "rerun_trigger"],
  },
  outputExample: {
      "late_orders": 36,
      "credit_cost": 306,
      "churn_revenue_loss": 172.8,
      "total_monthly_cost": 478.8,
      "cost_pct_of_revenue": 0.1878,
      "verdict": "within_tolerance",
      "money_note": "shipping sla cost: late deliveries stay under 2% of monthly revenue - credits and churn are tolerable noise, keep the carrier and keep watching",
      "rerun_trigger": "keep the current carrier; re-run when order volume shifts over 20% or a peak season pushes late_delivery_pct up"
    },
  validate(q) {
    if (q?.orders_per_month === undefined || String(q.orders_per_month).trim() === "") return { ok: false, error: "ORDERS_PER_MONTH_REQUIRED" };
    const orders = Number(q.orders_per_month);
    if (!Number.isInteger(orders) || orders < 1) return { ok: false, error: "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.avg_order_value_usd === undefined || String(q.avg_order_value_usd).trim() === "") return { ok: false, error: "AVG_ORDER_VALUE_USD_REQUIRED" };
    const aov = Number(q.avg_order_value_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.late_delivery_pct === undefined || String(q.late_delivery_pct).trim() === "") return { ok: false, error: "LATE_DELIVERY_PCT_REQUIRED" };
    const latePct = Number(q.late_delivery_pct);
    if (!Number.isFinite(latePct) || latePct < 0 || latePct > 100) return { ok: false, error: "LATE_DELIVERY_PCT_INVALID (NUMBER 0-100)" };
    const creditRaw = q.sla_credit_pct;
    if (creditRaw !== undefined && String(creditRaw).trim() !== "") {
      const credit = Number(creditRaw);
      if (!Number.isFinite(credit) || credit < 0 || credit > 100) return { ok: false, error: "SLA_CREDIT_PCT_INVALID (NUMBER 0-100)" };
    }
    const churnRaw = q.churn_from_late_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "CHURN_FROM_LATE_PCT_INVALID (NUMBER 0-100)" };
    }
    const clvRaw = q.clv_usd;
    if (clvRaw !== undefined && String(clvRaw).trim() !== "") {
      const clv = Number(clvRaw);
      if (!Number.isFinite(clv) || clv <= 0) return { ok: false, error: "CLV_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      orders_per_month: orders,
      avg_order_value_usd: aov,
      late_delivery_pct: latePct,
      sla_credit_pct: creditRaw === undefined || String(creditRaw).trim() === "" ? 10 : Number(creditRaw),
      churn_from_late_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 4 : Number(churnRaw),
      clv_usd: clvRaw === undefined || String(clvRaw).trim() === "" ? 120 : Number(clvRaw),
    } };
  },
  async run(v) {
    return shippingSlaCost(v);
  },
};

export default shippingSlaCostTool;
