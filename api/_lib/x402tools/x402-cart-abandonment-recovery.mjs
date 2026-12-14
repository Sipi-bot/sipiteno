// x402-cart-abandonment-recovery: before a store launches a cart-abandonment
// recovery flow, price the ROI - floor the recovered carts out of the
// abandonment rate, apply the incentive discount and the per-cart flow cost,
// and see what actually lands in the till. One call answers "should this
// Shopify-style recovery email/SMS flow run at all": run_recovery /
// margin_tight / kill_incentive. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function recoveryVerdict(net_usd, per_cart_net) {
  if (net_usd <= 0) return "kill_incentive";
  if (per_cart_net >= 1) return "run_recovery";
  return "margin_tight";
}

export function cartRecovery({ abandoned_carts_per_month, avg_cart_usd, recovery_rate_pct, incentive_pct, flow_cost_usd } = {}) {
  const abandoned = Number(abandoned_carts_per_month);
  const cart = Number(avg_cart_usd);
  const rate = Number(recovery_rate_pct);
  const incentive = Number(incentive_pct);
  const flow = Number(flow_cost_usd);

  const recovered = Math.floor((abandoned * rate) / 100);
  const gross = r2(recovered * cart);
  const incentive_cost = r2((gross * incentive) / 100);
  const net = r2(gross - incentive_cost - flow);
  const per_cart_net = r4(net / abandoned);
  const verdict = recoveryVerdict(net, per_cart_net);

  const copy = {
    run_recovery: {
      money_note: "cart recovery: those abandoned carts are revenue already earned and left at checkout - this flow covers the incentive and the send cost with real margin, so run it and push the recovery rate higher",
      headline: `run_recovery: ${recovered} of ${abandoned} abandoned carts recovered is ${gross.toFixed(2)} USD gross, ${net.toFixed(2)} USD net (${per_cart_net.toFixed(4)} per abandoned cart) - the flow pays`,
      action: "launch the recovery flow at this incentive; re-run monthly and raise recovery_rate_pct until per-cart net drops near the 1 USD line",
    },
    margin_tight: {
      money_note: "cart recovery: the flow still lands net positive but each abandoned cart nets under a dollar - the incentive plus flow cost is eating almost everything the recovery brings back",
      headline: `margin_tight: ${recovered} of ${abandoned} abandoned carts recovered is ${gross.toFixed(2)} USD gross, only ${net.toFixed(2)} USD net (${per_cart_net.toFixed(4)} per abandoned cart) - thin`,
      action: "run only if sends are already paid for - otherwise cut incentive_pct or the flow cost until per-cart net clears 1 USD",
    },
    kill_incentive: {
      money_note: "cart recovery: the incentive plus flow cost exceeds what recovery brings back - you are paying customers to complete carts at a loss, dead margin dressed up as growth",
      headline: `kill_incentive: ${recovered} of ${abandoned} abandoned carts recovered is ${gross.toFixed(2)} USD gross but ${net.toFixed(2)} USD net - the flow loses money`,
      action: "do not launch at these numbers - drop the incentive, chase a higher-value cart segment, or leave the carts abandoned",
    },
  };

  return {
    recovered,
    gross_usd: gross,
    incentive_cost_usd: incentive_cost,
    net_usd: net,
    per_cart_net,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const cartRecoveryTool = {
  slug: "x402-cart-abandonment-recovery",
  path: "/api/x402/x402-cart-abandonment-recovery",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cart Abandonment Recovery Math",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 cart abandonment recovery calculator: Before a store launches a cart-abandonment recovery flow, x402-cart-abandonment-recovery prices the ROI: recovered carts (floored) times avg cart, minus incentive cost and per-cart flow cost. Use when sizing Shopify-style email/SMS recovery incentives. Returns recovered, net_usd, per_cart_net, run_recovery / margin_tight / kill_incentive. Pure math, no network. $0.002 on Base. Params: abandoned_carts_per_month=, avg_cart_usd=, recovery_rate_pct= (required).",
  params: {
    abandoned_carts_per_month: { description: "abandoned carts per month, required, integer >= 1" },
    avg_cart_usd: { description: "average abandoned cart value in USD, required, > 0" },
    recovery_rate_pct: { description: "expected share of abandoned carts the flow recovers, required, 0-100" },
    incentive_pct: { description: "discount offered to recover a cart, % of gross, default 10" },
    flow_cost_usd: { description: "fixed monthly flow cost (tool + sends) in USD, default 15" },
  },
  required: ["abandoned_carts_per_month", "avg_cart_usd", "recovery_rate_pct"],
  exampleQuery: {
    abandoned_carts_per_month: "300",
    avg_cart_usd: "85",
    recovery_rate_pct: "12",
    incentive_pct: "10",
    flow_cost_usd: "15",
  },
  outputSchema: {
    type: "object",
    properties: {
      recovered: { type: "number" },
      gross_usd: { type: "number" },
      incentive_cost_usd: { type: "number" },
      net_usd: { type: "number" },
      per_cart_net: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["recovered", "gross_usd", "incentive_cost_usd", "net_usd", "per_cart_net", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "recovered": 36,
      "gross_usd": 3060,
      "incentive_cost_usd": 306,
      "net_usd": 2739,
      "per_cart_net": 9.13,
      "verdict": "run_recovery",
      "money_note": "cart recovery: those abandoned carts are revenue already earned and left at checkout - this flow covers the incentive and the send cost with real margin, so run it and push the recovery rate higher",
      "headline": "run_recovery: 36 of 300 abandoned carts recovered is 3060.00 USD gross, 2739.00 USD net (9.1300 per abandoned cart) - the flow pays",
      "action": "launch the recovery flow at this incentive; re-run monthly and raise recovery_rate_pct until per-cart net drops near the 1 USD line"
    },
  validate(q) {
    const cartsRaw = q?.abandoned_carts_per_month;
    if (cartsRaw === undefined || String(cartsRaw).trim() === "") return { ok: false, error: "ABANDONED_CARTS_PER_MONTH_REQUIRED" };
    const abandoned = Number(cartsRaw);
    if (!Number.isInteger(abandoned) || abandoned < 1) return { ok: false, error: "ABANDONED_CARTS_PER_MONTH_INVALID (INTEGER >= 1)" };
    const cartRaw = q.avg_cart_usd;
    if (cartRaw === undefined || String(cartRaw).trim() === "") return { ok: false, error: "AVG_CART_USD_REQUIRED" };
    const cart = Number(cartRaw);
    if (!Number.isFinite(cart) || cart <= 0) return { ok: false, error: "AVG_CART_USD_INVALID (POSITIVE NUMBER)" };
    const rateRaw = q.recovery_rate_pct;
    if (rateRaw === undefined || String(rateRaw).trim() === "") return { ok: false, error: "RECOVERY_RATE_PCT_REQUIRED" };
    const rate = Number(rateRaw);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "RECOVERY_RATE_PCT_INVALID (NUMBER 0-100)" };
    const incentiveRaw = q.incentive_pct;
    if (incentiveRaw !== undefined && String(incentiveRaw).trim() !== "") {
      const incentive = Number(incentiveRaw);
      if (!Number.isFinite(incentive) || incentive < 0 || incentive > 100) return { ok: false, error: "INCENTIVE_PCT_INVALID (NUMBER 0-100)" };
    }
    const flowRaw = q.flow_cost_usd;
    if (flowRaw !== undefined && String(flowRaw).trim() !== "") {
      const flow = Number(flowRaw);
      if (!Number.isFinite(flow) || flow < 0) return { ok: false, error: "FLOW_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      abandoned_carts_per_month: abandoned,
      avg_cart_usd: cart,
      recovery_rate_pct: rate,
      incentive_pct: incentiveRaw === undefined || String(incentiveRaw).trim() === "" ? 10 : Number(incentiveRaw),
      flow_cost_usd: flowRaw === undefined || String(flowRaw).trim() === "" ? 15 : Number(flowRaw),
    } };
  },
  async run(v) {
    return cartRecovery(v);
  },
};

export default cartRecoveryTool;
