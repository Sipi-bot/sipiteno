// x402-xdc-rail-fit: should an x402 seller add the XDC Network rail?
// News (2026-12-17, OceanAlt/XDC announcement dated 2026-12-16): XDC Network
// announced x402 protocol support connecting its on-chain settlement to the
// x402 ecosystem as a channel for machine-to-machine payments. XDC is a
// trade-finance and enterprise-settlement chain. Caveats reported in the
// same article: integration is early-stage, NO transaction volumes, NO
// partners and NO launch timeline disclosed, and how KYA (know-your-agent)
// and payee whitelists embed into settlement is an open industry question.
// This tool grades the add/skip decision from your own volume, price and
// audience. Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep c).

const XDC_CHAIN = "xdc";
const FOCUS = "trade finance, cross-border settlement, supply chain finance";

function xdcRailFit(v) {
  const volume_ok = v.base_settlements_30d >= 100;
  const volume_tiny = v.base_settlements_30d < 10;
  const audience = v.xdc_audience === 1;
  const price_ok = v.price_usd <= 0.1;

  const checks = [
    {
      check: "demand_proof_unproven",
      pass: audience,
      note: audience
        ? "you report trade-finance or enterprise buyers - the one audience the XDC rail plausibly reaches, since the chain's focus is trade finance, cross-border settlement and supply chain finance"
        : "no trade-finance or enterprise-buyer audience on your side - XDC announced the integration with no volumes, no partners and no launch timeline, so demand is a hypothesis, not a fact",
    },
    {
      check: "base_volume_worth_extending",
      pass: volume_ok,
      note: volume_ok
        ? `${v.base_settlements_30d} settlements in 30 days on your main rail - you have a working product worth extending to a second network`
        : volume_tiny
          ? `only ${v.base_settlements_30d} settlements in 30 days on your main rail - extending rails multiplies maintenance before the first rail sells`
          : `${v.base_settlements_30d} settlements in 30 days - a second rail adds ops cost before demand is proven; fix distribution first`,
    },
    {
      check: "spec_gap_no_client_path",
      pass: false,
      note: "XDC disclosed no client integration path, no token list and no facilitator details yet - unlike Shibarium (same addresses as Base) there is no evidence a standard x402 client works unchanged, so budget real engineering time, not ops only",
    },
    {
      check: "kya_whitelist_open_question",
      pass: false,
      note: "how KYA (know-your-agent) and payee whitelists embed into XDC settlement is an open question per the announcement - enterprise chains may require compliance steps micro-payment sellers cannot run",
    },
    {
      check: "price_portability",
      pass: price_ok,
      note: price_ok
        ? `price $${v.price_usd} is micro-priced, the band where a second rail makes sense`
        : `price $${v.price_usd} is above the $0.10 band - big-ticket calls rarely benefit from a new micro-payment rail`,
    },
  ];

  let verdict, money_note, action;
  if (volume_tiny) {
    verdict = "fix_base_first";
    money_note = `${v.base_settlements_30d} settlements in 30 days means the first rail has no proof of demand yet - XDC adds an unmapped client path and open compliance questions on top`;
    action = "keep XDC on the watchlist, do not integrate now: get your Base rail past 100 settled calls in 30 days, then re-run this check";
  } else if (audience && volume_ok) {
    verdict = "watchlist_then_add";
    money_note = `you have ${v.base_settlements_30d} settlements in 30 days plus trade-finance buyers - the only profile where XDC fits, but the announcement shipped no client path, so you would be building the integration yourself`;
    action = `put XDC on a 2-week watch (their facilitator details and token list land first), then integrate when a standard x402 client works unchanged - price in USDC-equivalent for accounting parity on ${XDC_CHAIN}`;
  } else if (volume_ok && !audience) {
    verdict = "wait_for_demand_signal";
    money_note = `${v.base_settlements_30d} settlements in 30 days is healthy, but with no trade-finance audience and zero disclosed volumes on XDC, adding the rail buys a headline mention, not revenue`;
    action = "revisit when XDC publishes volumes or a buyer in trade finance asks for the rail - no integration path exists yet, so waiting costs nothing";
  } else {
    verdict = "skip_unproven_rail";
    money_note = `the announcement has no volumes, no partners, no timeline and an open KYA question - with ${v.base_settlements_30d}/30d on your side and no audience fit, this rail is pure ops cost today`;
    action = `skip XDC; ${FOCUS} buyers are the only fit and you report none - spend the effort on rails that already pay you`;
  }

  const headline = `XDC rail fit: ${v.base_settlements_30d} base settlements 30d, price $${v.price_usd}, trade-finance audience ${audience ? "yes" : "no"} - verdict ${verdict}`;

  return {
    xdc_chain: XDC_CHAIN,
    xdc_focus: FOCUS,
    base_settlements_30d: v.base_settlements_30d,
    price_usd: v.price_usd,
    xdc_audience: audience,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "news anchors (XDC Network x402 announcement, published 2026-12-16/17): support for the x402 protocol as an M2M settlement channel; chain focus trade finance, cross-border settlement, supply chain finance; no transaction volumes, no partners, no launch timeline disclosed; KYA and payee-whitelist compliance in settlement flow an open industry question. verdict priority: fix_base_first (base settlements < 10), watchlist_then_add (audience and volume >= 100 - no client path exists, so even adders wait for the facilitator spec), wait_for_demand_signal (volume >= 100, no audience), skip_unproven_rail (rest).",
  };
}

export const x402XdcRailFitTool = {
  slug: "x402-xdc-rail-fit",
  path: "/api/x402/x402-xdc-rail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 XDC Rail Fit",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to decide whether to add the XDC Network x402 rail - the trade-finance chain announced support on 2026-12-16 with no volumes, no partners, no timeline and an open KYA question, and no client integration path exists yet. Send base_settlements_30d=, price_usd=, xdc_audience=, multi_rail_already= to x402-xdc-rail-fit for watchlist, wait or skip. $0.002 on Base.",
  params: {
    base_settlements_30d: { description: "settled paid calls on your main rail in the last 30 days, integer, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    xdc_audience: { description: "1 if your buyers include trade-finance or enterprise settlement teams, else 0, required" },
    multi_rail_already: { description: "1 if you already accept payments on more than one network, else 0, required" },
  },
  required: ["base_settlements_30d", "price_usd", "xdc_audience", "multi_rail_already"],
  exampleQuery: {
    base_settlements_30d: "180",
    price_usd: "0.005",
    xdc_audience: "0",
    multi_rail_already: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      xdc_chain: { type: "string" },
      xdc_focus: { type: "string" },
      base_settlements_30d: { type: "number" },
      price_usd: { type: "number" },
      xdc_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["xdc_chain", "xdc_focus", "base_settlements_30d", "price_usd", "xdc_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    xdc_chain: "xdc",
    xdc_focus: "trade finance, cross-border settlement, supply chain finance",
    base_settlements_30d: 180,
    price_usd: 0.005,
    xdc_audience: false,
    checks: [
      { check: "demand_proof_unproven", pass: false, note: "no trade-finance or enterprise-buyer audience on your side - XDC announced the integration with no volumes, no partners and no launch timeline, so demand is a hypothesis, not a fact" },
      { check: "base_volume_worth_extending", pass: true, note: "180 settlements in 30 days on your main rail - you have a working product worth extending to a second network" },
      { check: "spec_gap_no_client_path", pass: false, note: "XDC disclosed no client integration path, no token list and no facilitator details yet - unlike Shibarium (same addresses as Base) there is no evidence a standard x402 client works unchanged, so budget real engineering time, not ops only" },
      { check: "kya_whitelist_open_question", pass: false, note: "how KYA (know-your-agent) and payee whitelists embed into XDC settlement is an open question per the announcement - enterprise chains may require compliance steps micro-payment sellers cannot run" },
      { check: "price_portability", pass: true, note: "price $0.005 is micro-priced, the band where a second rail makes sense" },
    ],
    verdict: "wait_for_demand_signal",
    money_note: "180 settlements in 30 days is healthy, but with no trade-finance audience and zero disclosed volumes on XDC, adding the rail buys a headline mention, not revenue",
    action: "revisit when XDC publishes volumes or a buyer in trade finance asks for the rail - no integration path exists yet, so waiting costs nothing",
    headline: "XDC rail fit: 180 base settlements 30d, price $0.005, trade-finance audience no - verdict wait_for_demand_signal",
    formula_note: "news anchors (XDC Network x402 announcement, published 2026-12-16/17): support for the x402 protocol as an M2M settlement channel; chain focus trade finance, cross-border settlement, supply chain finance; no transaction volumes, no partners, no launch timeline disclosed; KYA and payee-whitelist compliance in settlement flow an open industry question. verdict priority: fix_base_first (base settlements < 10), watchlist_then_add (audience and volume >= 100 - no client path exists, so even adders wait for the facilitator spec), wait_for_demand_signal (volume >= 100, no audience), skip_unproven_rail (rest).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const vol = num("base_settlements_30d", { int: true, min: 0, max: 100000000 });
    if (!vol.ok) return vol;
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const aud = num("xdc_audience", { int: true, min: 0, max: 1 });
    if (!aud.ok) return aud;
    const multi = num("multi_rail_already", { int: true, min: 0, max: 1 });
    if (!multi.ok) return multi;
    return { ok: true, value: { base_settlements_30d: vol.n, price_usd: price.n, xdc_audience: aud.n, multi_rail_already: multi.n } };
  },
  run(v) {
    return xdcRailFit(v);
  },
};
