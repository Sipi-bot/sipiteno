// x402-net-terms-vs-instant-fit: should a seller offer agent buyers net-30/60
// invoice terms (with capital carry and default risk) or push instant x402
// settlement with a discount? The true cost of each rail and a verdict,
// returning push_instant / test_both / offer_terms.

const round2 = (n) => Math.round(n * 100) / 100;

function netTermsVsInstantFit(v) {
  const carry_cost_usd = round2(v.invoice_usd_month * v.capital_apr_pct / 100 * v.net_days / 365);
  const expected_default_usd = round2(v.invoice_usd_month * v.default_rate_pct / 100);
  const terms_total_cost_usd = round2(carry_cost_usd + expected_default_usd);
  const instant_cost_usd = round2(v.invoice_usd_month * v.instant_discount_pct / 100);
  let verdict;
  if (instant_cost_usd * 2 < terms_total_cost_usd) verdict = "push_instant";
  else if (terms_total_cost_usd * 2 < instant_cost_usd) verdict = "offer_terms";
  else verdict = "test_both";
  const copy = {
    push_instant: {
      money_note:
        "net terms vs instant fit: the instant-settlement discount costs less than half what invoice terms cost in capital carry plus expected defaults - instant rails win outright",
      action:
        "make x402 the default rail with the discount baked in, gate invoice terms behind approval for proven buyers only, and re-run this tool when your cost of capital moves",
    },
    test_both: {
      money_note:
        "net terms vs instant fit: invoice terms and the instant discount land within 2x of each other - the right rail depends on the buyer, so run both and measure",
      action:
        "offer both rails, track realized cost per rail for one quarter, then re-run this tool with real default rates instead of estimates",
    },
    offer_terms: {
      money_note:
        "net terms vs instant fit: expected defaults plus carry run at least twice the instant discount - at this risk profile, invoice terms are the expensive courtesy",
      action:
        "push instant settlement hard: full price for instant pay, terms only with upfront risk pricing, and re-run this tool once defaults reprice the trade",
    },
  };
  const headline = `net terms vs instant fit: ${v.invoice_usd_month} USD/month invoiced at net ${v.net_days} costs ${terms_total_cost_usd} USD in carry plus expected defaults (${carry_cost_usd} + ${expected_default_usd}); instant settlement at a ${v.instant_discount_pct}% discount costs ${instant_cost_usd} USD`;
  return {
    carry_cost_usd,
    expected_default_usd,
    terms_total_cost_usd,
    instant_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "carry_cost_usd = invoice_usd_month * capital_apr_pct/100 * net_days/365; expected_default_usd = invoice_usd_month * default_rate_pct/100; terms_total_cost_usd = carry_cost_usd + expected_default_usd; instant_cost_usd = invoice_usd_month * instant_discount_pct/100; verdict = push_instant if instant_cost_usd*2 < terms_total_cost_usd, offer_terms if terms_total_cost_usd*2 < instant_cost_usd, else test_both.",
  };
}

export const netTermsVsInstantFitTool = {
  slug: "x402-net-terms-vs-instant-fit",
  path: "/api/x402/x402-net-terms-vs-instant-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Net Terms vs Instant Fit",
  tags: ["agentic-commerce", "payments", "cost"],
  description:
    "x402-net-terms-vs-instant-fit: should a seller offer agent buyers net-30/60 invoice terms or push instant x402 settlement with a discount? Capital carry plus default risk versus the discount cost and a verdict, returning push_instant / test_both / offer_terms. Params: invoice_usd_month=, net_days=, capital_apr_pct=, default_rate_pct=, instant_discount_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    invoice_usd_month: { description: "USD monthly invoiced sales volume, required" },
    net_days: { description: "payment terms length in days (30, 60), required" },
    capital_apr_pct: { description: "your annual cost of capital, percent, required" },
    default_rate_pct: { description: "expected share of invoiced revenue never collected, 0-100, required" },
    instant_discount_pct: { description: "discount you would give for instant x402 settlement, 0-100, required" },
  },
  required: [
    "invoice_usd_month",
    "net_days",
    "capital_apr_pct",
    "default_rate_pct",
    "instant_discount_pct",
  ],
  exampleQuery: {
    invoice_usd_month: "50000",
    net_days: "30",
    capital_apr_pct: "12",
    default_rate_pct: "1",
    instant_discount_pct: "1.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      carry_cost_usd: { type: "number" },
      expected_default_usd: { type: "number" },
      terms_total_cost_usd: { type: "number" },
      instant_cost_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "terms_total_cost_usd"],
  },
  outputExample: {
    carry_cost_usd: 493.15,
    expected_default_usd: 500,
    terms_total_cost_usd: 993.15,
    instant_cost_usd: 750,
    verdict: "test_both",
    money_note:
      "net terms vs instant fit: invoice terms and the instant discount land within 2x of each other - the right rail depends on the buyer, so run both and measure",
    headline:
      "net terms vs instant fit: 50000 USD/month invoiced at net 30 costs 993.15 USD in carry plus expected defaults (493.15 + 500); instant settlement at a 1.5% discount costs 750 USD",
    action:
      "offer both rails, track realized cost per rail for one quarter, then re-run this tool with real default rates instead of estimates",
    formula_note:
      "carry_cost_usd = invoice_usd_month * capital_apr_pct/100 * net_days/365; expected_default_usd = invoice_usd_month * default_rate_pct/100; terms_total_cost_usd = carry_cost_usd + expected_default_usd; instant_cost_usd = invoice_usd_month * instant_discount_pct/100; verdict = push_instant if instant_cost_usd*2 < terms_total_cost_usd, offer_terms if terms_total_cost_usd*2 < instant_cost_usd, else test_both.",
  },
  validate(q) {
    const invoice_usd_month = Number(q?.invoice_usd_month);
    if (!Number.isFinite(invoice_usd_month) || invoice_usd_month < 0) return { ok: false, error: "INVOICE_USD_MONTH_INVALID (number >= 0)" };
    const net_days = Number(q?.net_days);
    if (!Number.isFinite(net_days) || net_days < 0) return { ok: false, error: "NET_DAYS_INVALID (number >= 0)" };
    const capital_apr_pct = Number(q?.capital_apr_pct);
    if (!Number.isFinite(capital_apr_pct) || capital_apr_pct < 0) return { ok: false, error: "CAPITAL_APR_PCT_INVALID (number >= 0)" };
    const default_rate_pct = Number(q?.default_rate_pct);
    if (!Number.isFinite(default_rate_pct) || default_rate_pct < 0 || default_rate_pct > 100) return { ok: false, error: "DEFAULT_RATE_PCT_INVALID (number 0-100)" };
    const instant_discount_pct = Number(q?.instant_discount_pct);
    if (!Number.isFinite(instant_discount_pct) || instant_discount_pct < 0 || instant_discount_pct > 100) return { ok: false, error: "INSTANT_DISCOUNT_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        invoice_usd_month,
        net_days,
        capital_apr_pct,
        default_rate_pct,
        instant_discount_pct,
      },
    };
  },
  run(v) {
    const check = netTermsVsInstantFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return netTermsVsInstantFit(check.value);
  },
};
