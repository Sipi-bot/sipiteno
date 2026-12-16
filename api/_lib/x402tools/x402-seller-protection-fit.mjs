// x402-seller-protection-fit: November-December 2026 made seller-side
// dispute risk from AI agent orders concrete. PayPal's new Agentic Virtual
// Card terms (published 23 Nov 2026) tell eligible US sellers that agent
// orders settled with that card type sit OUTSIDE Seller Protection, a House
// Financial Services hearing on 2 Dec 2026 asked who pays when an agent
// buys wrong, and a 3 Dec 2026 Venable analysis walked the same gap on card
// rails. This tool prices the seller's monthly dispute-liability exposure
// for one payment rail, scores the protection level, and returns the
// cheapest containment path. News -> product lane from the December 2026
// agentic-economy sweep. Deterministic math, no account, $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;
const RAILS = {
  paypal_agentic_vcard: { liability_share: 1.0, protection: "none - Agentic Virtual Card orders are excluded from Seller Protection" },
  card_network: { liability_share: 0.6, protection: "partial - seller protection applies but agent orders carry not-authorized chargeback risk and representment often fails" },
  x402_usdc: { liability_share: 0.0, protection: "full - on-chain finality, no chargeback mechanism, refund handling is voluntary policy" },
};

function sellerProtectionFit(v) {
  const rail = RAILS[v.payment_rail];
  const eff_rate = v.agent_identity_verified === "yes" ? v.agent_dispute_rate_pct * 0.5 : v.agent_dispute_rate_pct;
  const exposure_usd_month = round2(v.monthly_agent_orders * v.order_value_usd * (eff_rate / 100) * rail.liability_share);
  const x402_savings_usd_month = round2(v.monthly_agent_orders * v.order_value_usd * (eff_rate / 100));
  const verdict = v.payment_rail === "x402_usdc" ? "zero_chargeback" : v.payment_rail === "paypal_agentic_vcard" ? "unprotected_agentic_orders" : "partial_protection";

  const copy = {
    zero_chargeback: {
      money_note:
        "seller protection: your agent orders settle on-chain with finality, so chargebacks cannot touch you - keep a voluntary refund policy as your only giveback and charge a small premium for the guarantee",
      action: "market the no-chargeback property to merchants burned by agent disputes and re-run this tool when you consider card checkouts again",
    },
    unprotected_agentic_orders: {
      money_note:
        "seller protection: PayPal excludes Agentic Virtual Card orders from Seller Protection, so every agent dispute lands on you at full value - your exposure is the whole expected dispute volume with no recourse",
      action:
        "verify buyer-agent identity to halve the effective dispute rate, cap per-order value for agent buyers, keep delivery and authorization evidence for representment, and steer agent traffic to stablecoin checkout where you can",
    },
    partial_protection: {
      money_note:
        "seller protection: card-network protection still applies to your orders, but agent purchases are exposed to not-authorized chargebacks where representment wins are rare - you carry roughly 60% of expected dispute value",
      action:
        "require agent identity signals at checkout, document delivery proof for every agent order, and add a stablecoin checkout so agents can settle with finality instead of a chargeable card",
    },
  };

  const headline = `seller protection: $${exposure_usd_month}/mo dispute exposure on ${v.payment_rail} across ${v.monthly_agent_orders} agent orders at ${eff_rate}% effective dispute rate (liability ${rail.liability_share * 100}%) - verdict ${verdict}; moving agent traffic to x402 USDC avoids $${x402_savings_usd_month}/mo of it`;
  return {
    exposure_usd_month,
    x402_savings_usd_month,
    liability_share: rail.liability_share,
    protection_level: rail.protection,
    effective_dispute_rate_pct: round2(eff_rate),
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "effective_dispute_rate_pct = agent_dispute_rate_pct * 0.5 if agent_identity_verified == yes else agent_dispute_rate_pct; exposure_usd_month = monthly_agent_orders * order_value_usd * effective_dispute_rate_pct/100 * liability_share where liability_share is 1.0 for paypal_agentic_vcard (excluded from Seller Protection), 0.6 for card_network (partial, representment risk), 0.0 for x402_usdc (on-chain finality); x402_savings_usd_month = monthly_agent_orders * order_value_usd * effective_dispute_rate_pct/100.",
  };
}

export const sellerProtectionFitTool = {
  slug: "x402-seller-protection-fit",
  path: "/api/x402/x402-seller-protection-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Seller Protection Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-seller-protection-fit: PayPal's Agentic Virtual Card terms (23 Nov) put agent orders OUTSIDE Seller Protection, plus the 2 Dec House hearing on agent errors - sellers carry the risk. Send payment_rail=paypal_agentic_vcard|card_network|x402_usdc, agent_identity_verified=yes|no, digital_delivery=yes|no, order_value_usd=, monthly_agent_orders=, agent_dispute_rate_pct= to price your monthly dispute-liability exposure and get the containment path. Deterministic math, no account, $0.002 on Base.",
  params: {
    payment_rail: { description: "paypal_agentic_vcard|card_network|x402_usdc, required" },
    agent_identity_verified: { description: "is the buying agent identity verified, yes|no, required" },
    digital_delivery: { description: "is the product delivered digitally, yes|no, required" },
    order_value_usd: { description: "average agent order value, USD, required" },
    monthly_agent_orders: { description: "agent orders per month, integer, required" },
    agent_dispute_rate_pct: { description: "historical dispute rate on agent orders, percent, required" },
  },
  required: ["payment_rail", "agent_identity_verified", "digital_delivery", "order_value_usd", "monthly_agent_orders", "agent_dispute_rate_pct"],
  exampleQuery: {
    payment_rail: "paypal_agentic_vcard",
    agent_identity_verified: "no",
    digital_delivery: "yes",
    order_value_usd: "38.5",
    monthly_agent_orders: "400",
    agent_dispute_rate_pct: "1.2",
  },
  outputSchema: {
    type: "object",
    properties: {
      exposure_usd_month: { type: "number" },
      x402_savings_usd_month: { type: "number" },
      liability_share: { type: "number" },
      protection_level: { type: "string" },
      effective_dispute_rate_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["exposure_usd_month", "x402_savings_usd_month", "liability_share", "protection_level", "effective_dispute_rate_pct", "verdict", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    exposure_usd_month: 184.8,
    x402_savings_usd_month: 184.8,
    liability_share: 1,
    protection_level: "none - Agentic Virtual Card orders are excluded from Seller Protection",
    effective_dispute_rate_pct: 1.2,
    verdict: "unprotected_agentic_orders",
    money_note:
      "seller protection: PayPal excludes Agentic Virtual Card orders from Seller Protection, so every agent dispute lands on you at full value - your exposure is the whole expected dispute volume with no recourse",
    headline:
      "seller protection: $184.8/mo dispute exposure on paypal_agentic_vcard across 400 agent orders at 1.2% effective dispute rate (liability 100%) - verdict unprotected_agentic_orders; moving agent traffic to x402 USDC avoids $184.8/mo of it",
    action:
      "verify buyer-agent identity to halve the effective dispute rate, cap per-order value for agent buyers, keep delivery and authorization evidence for representment, and steer agent traffic to stablecoin checkout where you can",
    formula_note:
      "effective_dispute_rate_pct = agent_dispute_rate_pct * 0.5 if agent_identity_verified == yes else agent_dispute_rate_pct; exposure_usd_month = monthly_agent_orders * order_value_usd * effective_dispute_rate_pct/100 * liability_share where liability_share is 1.0 for paypal_agentic_vcard (excluded from Seller Protection), 0.6 for card_network (partial, representment risk), 0.0 for x402_usdc (on-chain finality); x402_savings_usd_month = monthly_agent_orders * order_value_usd * effective_dispute_rate_pct/100.",
  },
  validate(q) {
    const raw = q?.payment_rail;
    if (raw === undefined || raw === "") return { ok: false, error: "missing_payment_rail", hint: "send payment_rail=paypal_agentic_vcard|card_network|x402_usdc" };
    const rail = String(raw).toLowerCase();
    if (!["paypal_agentic_vcard", "card_network", "x402_usdc"].includes(rail)) return { ok: false, error: "bad_payment_rail", hint: "payment_rail must be paypal_agentic_vcard, card_network or x402_usdc" };
    const yn = (k) => {
      const r = q?.[k];
      if (r === undefined || r === "") return { ok: false, error: `missing_${k}`, hint: `send ${k}=yes or ${k}=no` };
      const s = String(r).toLowerCase();
      if (s !== "yes" && s !== "no") return { ok: false, error: `bad_${k}`, hint: `${k} must be yes or no` };
      return { ok: true, n: s };
    };
    const idv = yn("agent_identity_verified");
    if (!idv.ok) return idv;
    const dd = yn("digital_delivery");
    if (!dd.ok) return dd;
    const num = (k, opts = {}) => {
      const r = q?.[k];
      const n = Number(r);
      if (r === undefined || r === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const val = num("order_value_usd", { min: 0.01, max: 1000000 });
    if (!val.ok) return val;
    const orders = num("monthly_agent_orders", { int: true, min: 1, max: 10000000 });
    if (!orders.ok) return orders;
    const rate = num("agent_dispute_rate_pct", { min: 0, max: 100 });
    if (!rate.ok) return rate;
    return {
      ok: true,
      value: {
        payment_rail: rail,
        agent_identity_verified: idv.n,
        digital_delivery: dd.n,
        order_value_usd: val.n,
        monthly_agent_orders: orders.n,
        agent_dispute_rate_pct: rate.n,
      },
    };
  },
  run(v) {
    return sellerProtectionFit(v);
  },
};
