// x402-channel-payback-fit: before an agent budgeting growth spend scales an
// acquisition channel, ask the CFO question - does a customer bought in this
// channel pay back its CAC inside the margin-adjusted window, or is growth
// just renting customers? CAC from monthly spend and customers won,
// contribution from ARPU x gross margin, payback months plus the ramp the
// customer burns before paying full price. One call answers
// scale_channel / tune_cac / kill_channel. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function paybackVerdict(payback_months, margin_per_customer) {
  if (!(margin_per_customer > 0)) return "kill_channel";
  if (payback_months <= 6) return "scale_channel";
  if (payback_months <= 12) return "tune_cac";
  return "kill_channel";
}

export function channelPaybackFit({ monthly_spend_usd, customers_per_month, arpu_usd, gross_margin_pct, churn_months_avg, ramp_months } = {}) {
  const spend = Number(monthly_spend_usd);
  const customers = Number(customers_per_month);
  const arpu = Number(arpu_usd) || 100;
  const marginPct = Number(gross_margin_pct);
  const marginRate = Number.isFinite(marginPct) ? marginPct : 70;
  const churn = Number(churn_months_avg) || 24;
  const ramp = Number(ramp_months);
  const rampMonths = Number.isFinite(ramp) ? ramp : 0;

  const cac = customers > 0 ? r2(spend / customers) : 0;
  const margin_per_customer = r2((arpu * marginRate) / 100);
  const adjusted_ltv = r2(margin_per_customer * churn);
  const payback_months = margin_per_customer > 0 ? r2(rampMonths + cac / margin_per_customer) : 0;
  const verdict = paybackVerdict(payback_months, margin_per_customer);

  const copy = {
    scale_channel: {
      money_note: `channel payback: at ${marginRate}% gross margin each customer contributes ${margin_per_customer.toFixed(2)} USD/month against a CAC of ${cac.toFixed(2)} USD - the channel pays for itself in ${payback_months.toFixed(2)} months, inside the 6-month bar and the ${churn}-month churn window, so every dollar deployed here compounds; scale the channel`,
      headline: `scale_channel: ${spend.toFixed(2)} USD/month buys ${customers} customers at CAC ${cac.toFixed(2)} USD; margin-adjusted payback ${payback_months.toFixed(2)} months (ramp ${rampMonths} + cac/contribution) vs ${churn}-month churn window - contribution ${margin_per_customer.toFixed(2)} USD/customer/month`,
      action: "raise budget on this channel while CAC holds; re-run monthly and treat payback drifting past 6 months as the trigger to renegotiate creative or targeting costs",
    },
    tune_cac: {
      money_note: `channel payback: CAC ${cac.toFixed(2)} USD only clears in ${payback_months.toFixed(2)} months of ${margin_per_customer.toFixed(2)} USD/month contribution - the channel pays back inside the year but ties up working capital most of it; until CAC drops this is renting customers at zero interest, not compounding`,
      headline: `tune_cac: ${spend.toFixed(2)} USD/month buys ${customers} customers at CAC ${cac.toFixed(2)} USD; margin-adjusted payback ${payback_months.toFixed(2)} months (ramp ${rampMonths} + cac/contribution) vs ${churn}-month churn window - payback lands past the 6-month bar but inside 12`,
      action: "hold spend flat and attack CAC - cheaper creative, tighter targeting, better landing conversion - then re-run; the channel is fundable at scale only under a 6-month payback",
    },
    kill_channel: {
      money_note: margin_per_customer <= 0
        ? `channel payback: ${marginRate}% gross margin on ${arpu.toFixed(2)} USD ARPU leaves ${margin_per_customer.toFixed(2)} USD contribution per customer, so CAC of ${cac.toFixed(2)} USD can never pay back - spending here buys churn, not growth; kill the channel`
        : `channel payback: CAC ${cac.toFixed(2)} USD needs ${payback_months.toFixed(2)} months of ${margin_per_customer.toFixed(2)} USD/month contribution to break even - past the 12-month line the channel never returns its cash inside a sane capital cycle; kill the channel and redeploy`,
      headline: margin_per_customer <= 0
        ? `kill_channel: ${spend.toFixed(2)} USD/month buys ${customers} customers at CAC ${cac.toFixed(2)} USD but contribution is ${margin_per_customer.toFixed(2)} USD/customer/month - no margin, no payback, ever`
        : `kill_channel: ${spend.toFixed(2)} USD/month buys ${customers} customers at CAC ${cac.toFixed(2)} USD; margin-adjusted payback ${payback_months.toFixed(2)} months (ramp ${rampMonths} + cac/contribution) vs ${churn}-month churn window - payback blows past 12 months`,
      action: "cut spend to zero and reallocate to a channel with sub-6-month payback; revisit only if ARPU, gross margin, or the CAC itself moves materially",
    },
  };

  const chosen = copy[verdict];

  return {
    monthly_spend: spend,
    customers,
    cac,
    margin_per_customer,
    adjusted_ltv,
    payback_months,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const channelPaybackFitTool = {
  slug: "x402-channel-payback-fit",
  path: "/api/x402/x402-channel-payback-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Channel Payback Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-channel-payback-fit stress-tests an acquisition channel before scaling it: CAC from monthly spend and customers won, margin-adjusted contribution from ARPU x gross margin, payback months including ramp, vs the churn window. Verdict scale_channel (payback <= 6) / tune_cac (<= 12) / kill_channel (> 12 or no margin). Pure math, no network. $0.002 on Base. Params: monthly_spend_usd= (required), customers_per_month= (required), arpu_usd=, gross_margin_pct=, churn_months_avg=, ramp_months=.",
  params: {
    monthly_spend_usd: { description: "monthly spend on the acquisition channel in USD, required, > 0" },
    customers_per_month: { description: "customers won from that spend per month, required, > 0" },
    arpu_usd: { description: "average revenue per user per month in USD, default 100" },
    gross_margin_pct: { description: "gross margin in %, default 70" },
    churn_months_avg: { description: "average customer lifetime in months before churn, default 24" },
    ramp_months: { description: "months a new customer spends below full ARPU before paying full price, default 0" },
  },
  required: ["monthly_spend_usd", "customers_per_month"],
  exampleQuery: {
    monthly_spend_usd: "5000",
    customers_per_month: "250",
    arpu_usd: "60",
    gross_margin_pct: "70",
    churn_months_avg: "24",
    ramp_months: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_spend: { type: "number" },
      customers: { type: "number" },
      cac: { type: "number" },
      margin_per_customer: { type: "number" },
      adjusted_ltv: { type: "number" },
      payback_months: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["monthly_spend", "customers", "cac", "margin_per_customer", "adjusted_ltv", "payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "monthly_spend": 5000,
      "customers": 250,
      "cac": 20,
      "margin_per_customer": 42,
      "adjusted_ltv": 1008,
      "payback_months": 1.48,
      "verdict": "scale_channel",
      "money_note": "channel payback: at 70% gross margin each customer contributes 42.00 USD/month against a CAC of 20.00 USD - the channel pays for itself in 1.48 months, inside the 6-month bar and the 24-month churn window, so every dollar deployed here compounds; scale the channel",
      "headline": "scale_channel: 5000.00 USD/month buys 250 customers at CAC 20.00 USD; margin-adjusted payback 1.48 months (ramp 1 + cac/contribution) vs 24-month churn window - contribution 42.00 USD/customer/month",
      "action": "raise budget on this channel while CAC holds; re-run monthly and treat payback drifting past 6 months as the trigger to renegotiate creative or targeting costs"
    },
  validate(q) {
    if (q?.monthly_spend_usd === undefined || String(q.monthly_spend_usd).trim() === "") return { ok: false, error: "MONTHLY_SPEND_USD_REQUIRED" };
    const spend = Number(q.monthly_spend_usd);
    if (!Number.isFinite(spend) || spend <= 0) return { ok: false, error: "MONTHLY_SPEND_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.customers_per_month === undefined || String(q.customers_per_month).trim() === "") return { ok: false, error: "CUSTOMERS_PER_MONTH_REQUIRED" };
    const customers = Number(q.customers_per_month);
    if (!Number.isFinite(customers) || customers <= 0) return { ok: false, error: "CUSTOMERS_PER_MONTH_INVALID (POSITIVE NUMBER)" };
    const arpuRaw = q.arpu_usd;
    if (arpuRaw !== undefined && String(arpuRaw).trim() !== "") {
      const arpu = Number(arpuRaw);
      if (!Number.isFinite(arpu) || arpu <= 0) return { ok: false, error: "ARPU_USD_INVALID (POSITIVE NUMBER)" };
    }
    const marginRaw = q.gross_margin_pct;
    if (marginRaw !== undefined && String(marginRaw).trim() !== "") {
      const margin = Number(marginRaw);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) return { ok: false, error: "GROSS_MARGIN_PCT_INVALID (NUMBER 0..100)" };
    }
    const churnRaw = q.churn_months_avg;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn <= 0) return { ok: false, error: "CHURN_MONTHS_AVG_INVALID (POSITIVE NUMBER)" };
    }
    const rampRaw = q.ramp_months;
    if (rampRaw !== undefined && String(rampRaw).trim() !== "") {
      const ramp = Number(rampRaw);
      if (!Number.isFinite(ramp) || ramp < 0) return { ok: false, error: "RAMP_MONTHS_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_spend_usd: spend,
      customers_per_month: customers,
      arpu_usd: arpuRaw === undefined || String(arpuRaw).trim() === "" ? 100 : Number(arpuRaw),
      gross_margin_pct: marginRaw === undefined || String(marginRaw).trim() === "" ? 70 : Number(marginRaw),
      churn_months_avg: churnRaw === undefined || String(churnRaw).trim() === "" ? 24 : Number(churnRaw),
      ramp_months: rampRaw === undefined || String(rampRaw).trim() === "" ? 0 : Number(rampRaw),
    } };
  },
  async run(v) {
    return channelPaybackFit(v);
  },
};

export default channelPaybackFitTool;
