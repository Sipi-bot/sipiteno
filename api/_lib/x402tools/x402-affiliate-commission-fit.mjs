// x402-affiliate-commission-fit: before an agent budgeting growth spend keeps
// funding a ShareASale/Impact-style affiliate program, ask the only question
// that matters - are commissions buying incremental sales, or renting sales
// that would have happened anyway? Commission payout from attributed sales and
// rate, commissions lost to fraudulent/refunded orders, platform fee, then the
// cannibalization haircut: the share of attributed sales that would have
// closed organically. What survives is incremental margin; subtract net
// program cost for true incremental profit. One call answers "scale it,
// renegotiate the rate, or kill it": scale_affiliates /
// renegotiate_commission / kill_program. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function affiliateFitVerdict(true_profit_usd, program_cost_usd) {
  if (true_profit_usd <= 0) return "kill_program";
  if (true_profit_usd <= program_cost_usd * 2) return "renegotiate_commission";
  return "scale_affiliates";
}

export function affiliateCommissionFit({ affiliate_sales_monthly, aov_usd, commission_pct, affiliate_platform_cost_usd, fraudulent_refund_pct, margin_pct, cannibalization_pct } = {}) {
  const sales = Number(affiliate_sales_monthly);
  const aov = Number(aov_usd);
  const rate = Number(commission_pct);
  const platform = Number(affiliate_platform_cost_usd) || 0;
  const fraud = Number(fraudulent_refund_pct) || 0;
  const margin = Number(margin_pct) || 0;
  const cannib = Number(cannibalization_pct) || 0;

  const orders = r2(sales / aov);
  const commission_payout_usd = r2((sales * rate) / 100);
  const fraud_commission_usd = r2((commission_payout_usd * fraud) / 100);
  const net_commission_usd = r2(commission_payout_usd - fraud_commission_usd);
  const program_cost_usd = r2(net_commission_usd + platform);
  const fraudulent_sales_usd = r2((sales * fraud) / 100);
  const cannibalized_sales_usd = r2((sales * cannib) / 100);
  const cannibalized_margin_usd = r2((cannibalized_sales_usd * margin) / 100);
  const incremental_sales_usd = r2(Math.max(0, sales - cannibalized_sales_usd - fraudulent_sales_usd));
  const incremental_margin_usd = r2((incremental_sales_usd * margin) / 100);
  const true_incremental_profit_usd = r2(incremental_margin_usd - program_cost_usd);

  const verdict = affiliateFitVerdict(true_incremental_profit_usd, program_cost_usd);

  const copy = {
    scale_affiliates: {
      money_note: "affiliate commission fit: after stripping cannibalized orders and fraud, true incremental profit clears more than twice the all-in program cost - these commissions are buying sales, not renting them, so the channel earns a bigger budget",
      headline: `scale_affiliates: ${orders.toLocaleString("en-US")} orders worth ${incremental_sales_usd.toFixed(2)} USD are truly incremental after ${cannib}% cannibalization and ${fraud}% fraud - incremental margin ${incremental_margin_usd.toFixed(2)} USD clears program cost ${program_cost_usd.toFixed(2)} USD (profit > 2x cost), true incremental profit ${true_incremental_profit_usd.toFixed(2)} USD/month`,
      action: "hold the rate, recruit more partners in the same vertical, and re-run quarterly - if cannibalization_pct climbs past 40 the incremental story collapses fast",
    },
    renegotiate_commission: {
      money_note: "affiliate commission fit: the program pays back but true incremental profit is under twice the all-in cost - the margin is real but thin, and the commission rate is the lever, not the channel",
      headline: `renegotiate_commission: ${orders.toLocaleString("en-US")} orders worth ${incremental_sales_usd.toFixed(2)} USD are truly incremental after ${cannib}% cannibalization and ${fraud}% fraud - incremental margin ${incremental_margin_usd.toFixed(2)} USD only covers program cost ${program_cost_usd.toFixed(2)} USD (profit <= 2x cost), true incremental profit ${true_incremental_profit_usd.toFixed(2)} USD/month`,
      action: "counter-offer a lower commission_pct or move top partners to tiered rates, then re-run at the new rate - you want true_incremental_profit above 2x program cost before scaling",
    },
    kill_program: {
      money_note: "affiliate commission fit: after cannibalization and fraud there is no true incremental profit left - the commissions are renting sales that would have happened anyway while payouts and the platform bill stack on top - kill it",
      headline: `kill_program: of ${sales.toFixed(2)} USD attributed sales, ${cannibalized_sales_usd.toFixed(2)} USD would have closed organically (${cannib}%) and ${fraudulent_sales_usd.toFixed(2)} USD are fraud/refunds (${fraud}%) - incremental margin ${incremental_margin_usd.toFixed(2)} USD cannot cover program cost ${program_cost_usd.toFixed(2)} USD, true incremental profit ${true_incremental_profit_usd.toFixed(2)} USD/month`,
      action: "wind the program down and redirect budget to channels you can measure incrementally - only re-open if commission_pct and cannibalization_pct both drop materially",
    },
  };

  const chosen = copy[verdict];

  return {
    orders,
    commission_payout_usd,
    fraud_commission_usd,
    net_commission_usd,
    platform_cost_usd: r2(platform),
    program_cost_usd,
    fraudulent_sales_usd,
    cannibalized_sales_usd,
    cannibalized_margin_usd,
    incremental_sales_usd,
    incremental_margin_usd,
    true_incremental_profit_usd,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const affiliateCommissionFitTool = {
  slug: "x402-affiliate-commission-fit",
  path: "/api/x402/x402-affiliate-commission-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Affiliate Commission Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-affiliate-commission-fit stress-tests an affiliate program (ShareASale/Impact analog): commission payout, fraud/refund losses, platform fee, cannibalization haircut for sales that would have happened anyway, then true incremental profit. Verdicts scale_affiliates / renegotiate_commission / kill_program. Pure math, no network. $0.002 on Base. Params: affiliate_sales_monthly=, aov_usd=, commission_pct= required; four optional pct/cost inputs.",
  params: {
    affiliate_sales_monthly: { description: "affiliate-attributed sales revenue per month in USD, required, > 0" },
    aov_usd: { description: "average order value in USD, required, > 0" },
    commission_pct: { description: "affiliate commission rate in %, required, 0..100" },
    affiliate_platform_cost_usd: { description: "monthly network/platform fee (ShareASale, Impact) in USD, default 0" },
    fraudulent_refund_pct: { description: "share of attributed sales that are fraudulent or refunded in %, default 5" },
    margin_pct: { description: "gross margin on affiliate sales in %, default 35" },
    cannibalization_pct: { description: "share of attributed sales that would have happened anyway (organic) in %, default 30" },
  },
  required: ["affiliate_sales_monthly", "aov_usd", "commission_pct"],
  exampleQuery: {
    affiliate_sales_monthly: "40000",
    aov_usd: "80",
    commission_pct: "6",
    affiliate_platform_cost_usd: "95",
    fraudulent_refund_pct: "6",
    margin_pct: "35",
    cannibalization_pct: "30",
  },
  outputSchema: {
    type: "object",
    properties: {
      orders: { type: "number" },
      commission_payout_usd: { type: "number" },
      fraud_commission_usd: { type: "number" },
      net_commission_usd: { type: "number" },
      platform_cost_usd: { type: "number" },
      program_cost_usd: { type: "number" },
      fraudulent_sales_usd: { type: "number" },
      cannibalized_sales_usd: { type: "number" },
      cannibalized_margin_usd: { type: "number" },
      incremental_sales_usd: { type: "number" },
      incremental_margin_usd: { type: "number" },
      true_incremental_profit_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["orders", "commission_payout_usd", "fraud_commission_usd", "net_commission_usd", "platform_cost_usd", "program_cost_usd", "fraudulent_sales_usd", "cannibalized_sales_usd", "cannibalized_margin_usd", "incremental_sales_usd", "incremental_margin_usd", "true_incremental_profit_usd", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "orders": 500,
      "commission_payout_usd": 2400,
      "fraud_commission_usd": 144,
      "net_commission_usd": 2256,
      "platform_cost_usd": 95,
      "program_cost_usd": 2351,
      "fraudulent_sales_usd": 2400,
      "cannibalized_sales_usd": 12000,
      "cannibalized_margin_usd": 4200,
      "incremental_sales_usd": 25600,
      "incremental_margin_usd": 8960,
      "true_incremental_profit_usd": 6609,
      "verdict": "scale_affiliates",
      "money_note": "affiliate commission fit: after stripping cannibalized orders and fraud, true incremental profit clears more than twice the all-in program cost - these commissions are buying sales, not renting them, so the channel earns a bigger budget",
      "headline": "scale_affiliates: 500 orders worth 25600.00 USD are truly incremental after 30% cannibalization and 6% fraud - incremental margin 8960.00 USD clears program cost 2351.00 USD (profit > 2x cost), true incremental profit 6609.00 USD/month",
      "action": "hold the rate, recruit more partners in the same vertical, and re-run quarterly - if cannibalization_pct climbs past 40 the incremental story collapses fast"
    },
  validate(q) {
    if (q?.affiliate_sales_monthly === undefined || String(q.affiliate_sales_monthly).trim() === "") return { ok: false, error: "AFFILIATE_SALES_MONTHLY_REQUIRED" };
    const sales = Number(q.affiliate_sales_monthly);
    if (!Number.isFinite(sales) || sales <= 0) return { ok: false, error: "AFFILIATE_SALES_MONTHLY_INVALID (POSITIVE NUMBER)" };
    if (q?.aov_usd === undefined || String(q.aov_usd).trim() === "") return { ok: false, error: "AOV_USD_REQUIRED" };
    const aov = Number(q.aov_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AOV_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.commission_pct === undefined || String(q.commission_pct).trim() === "") return { ok: false, error: "COMMISSION_PCT_REQUIRED" };
    const rate = Number(q.commission_pct);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "COMMISSION_PCT_INVALID (0-100)" };
    const platformRaw = q.affiliate_platform_cost_usd;
    if (platformRaw !== undefined && String(platformRaw).trim() !== "") {
      const platform = Number(platformRaw);
      if (!Number.isFinite(platform) || platform < 0) return { ok: false, error: "AFFILIATE_PLATFORM_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const fraudRaw = q.fraudulent_refund_pct;
    if (fraudRaw !== undefined && String(fraudRaw).trim() !== "") {
      const fraud = Number(fraudRaw);
      if (!Number.isFinite(fraud) || fraud < 0 || fraud > 100) return { ok: false, error: "FRAUDULENT_REFUND_PCT_INVALID (NUMBER 0..100)" };
    }
    const marginRaw = q.margin_pct;
    if (marginRaw !== undefined && String(marginRaw).trim() !== "") {
      const margin = Number(marginRaw);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) return { ok: false, error: "MARGIN_PCT_INVALID (NUMBER 0..100)" };
    }
    const cannibRaw = q.cannibalization_pct;
    if (cannibRaw !== undefined && String(cannibRaw).trim() !== "") {
      const cannib = Number(cannibRaw);
      if (!Number.isFinite(cannib) || cannib < 0 || cannib > 100) return { ok: false, error: "CANNIBALIZATION_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      affiliate_sales_monthly: sales,
      aov_usd: aov,
      commission_pct: rate,
      affiliate_platform_cost_usd: platformRaw === undefined || String(platformRaw).trim() === "" ? 0 : Number(platformRaw),
      fraudulent_refund_pct: fraudRaw === undefined || String(fraudRaw).trim() === "" ? 5 : Number(fraudRaw),
      margin_pct: marginRaw === undefined || String(marginRaw).trim() === "" ? 35 : Number(marginRaw),
      cannibalization_pct: cannibRaw === undefined || String(cannibRaw).trim() === "" ? 30 : Number(cannibRaw),
    } };
  },
  async run(v) {
    return affiliateCommissionFit(v);
  },
};

export default affiliateCommissionFitTool;
