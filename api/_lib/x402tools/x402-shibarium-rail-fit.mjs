// x402-shibarium-rail-fit: should an x402 seller add the Shibarium rail?
// News (2026-12-16, U.Today + CoinDesk): Shibarium settled its first x402
// payment at 02:19 UTC (0.01 WBONE test), six tokens supported (USDC, USDT,
// DAI, SHIB, TREAT, WBONE), Permit2 one-time approval, x402 proxy and
// signature validator at the SAME addresses as Ethereum/Base so existing
// apps work unchanged, facilitator pays gas in BONE and its code is
// open-source on GitHub. Caveat reported the same morning: zero SHIB
// payments and no confirmed AI-agent payer yet - the rail works, demand is
// unproven. This tool grades the add/skip decision from your own volume,
// price and audience. Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep.

const SHIBARIUM_CHAIN = "shibarium";
const TOKENS = ["USDC", "USDT", "DAI", "SHIB", "TREAT", "WBONE"];

function shibariumRailFit(v) {
  const volume_ok = v.base_settlements_30d >= 100;
  const volume_tiny = v.base_settlements_30d < 10;
  const audience = v.shib_audience === 1;
  const already_multi = v.multi_rail_already === 1;
  const price_ok = v.price_usd <= 0.1;

  const checks = [
    {
      check: "demand_proof_unproven",
      pass: audience,
      note: audience
        ? "you report a SHIB-community audience, which covers the demand gap - as of 2026-12-16 morning the rail had zero SHIB payments and no confirmed AI-agent payer, so without your own audience the rail is unproven demand"
        : "no SHIB-audience buyers on your side - the rail settled its first test payment on 2026-12-16 and had zero SHIB payments and no confirmed AI-agent payer that morning, so demand is a hypothesis, not a fact",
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
      check: "same_addresses_no_code_change",
      pass: true,
      note: "Shibarium keeps Permit2, the x402 proxy and the signature validator at the same addresses as Ethereum/Base, so existing x402 clients work without code changes - the real cost is ops, not engineering",
    },
    {
      check: "facilitator_gas_budget",
      pass: true,
      note: "the Shibarium facilitator pays gas in BONE (first real settle cost ~0.0001 BONE) and its code is open-source on GitHub - budget BONE for gas and either run your own facilitator or use the community one",
    },
    {
      check: "token_choice",
      pass: true,
      note: `six tokens are supported (${TOKENS.join(", ")}) with a one-time Permit2 approval each; USDC keeps your accounting identical across rails`,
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
    money_note = `${v.base_settlements_30d} settlements in 30 days means the first rail has no proof of demand yet - a second rail adds a facilitator, a gas budget and two more failure modes before the first one sells`;
    action = "keep Shibarium on the roadmap, do not integrate now: get your Base rail past 100 settled calls in 30 days, then re-run this check";
  } else if (audience && volume_ok) {
    verdict = "add_shibarium_rail";
    money_note = `you have ${v.base_settlements_30d} settlements in 30 days plus a SHIB-audience claim - that is the one profile where an unproven rail is a cheap bet, because the engineering is near-zero (same contract addresses) and the ops cost is a small BONE gas budget`;
    action = `add Shibarium to accepts[] (${SHIBARIUM_CHAIN}, USDC first for accounting parity), keep Base as default, note the one-time Permit2 approval in your docs, and measure SHIB-token settlements for 30 days before advertising it`;
  } else if (volume_ok && !audience && price_ok) {
    verdict = "wait_for_demand_signal";
    money_note = `${v.base_settlements_30d} settlements in 30 days is healthy, but with no SHIB-audience buyers and zero SHIB payments on the whole rail as of 2026-12-16, adding the rail buys discoverability on an unproven network, not revenue`;
    action = "revisit when the rail shows organic SHIB or AI-agent payments (watch ShibWatch or the community explorer), or when a buyer asks for SHIB - the same-addresses design means you can add it in a day when that happens";
  } else {
    verdict = "skip_unproven_rail";
    money_note = `the rail works technically (first settlement 2026-12-16, 02:19 UTC) but neither volume (${v.base_settlements_30d}/30d on your side) nor audience supports the ops cost today`;
    action = "skip Shibarium for now; spend the effort on catalog distribution and a Use-when-first listing on the rails that already pay you";
  }

  const headline = `Shibarium rail fit: ${v.base_settlements_30d} base settlements 30d, price $${v.price_usd}, SHIB audience ${audience ? "yes" : "no"} - verdict ${verdict}`;

  return {
    shibarium_chain: SHIBARIUM_CHAIN,
    supported_tokens: TOKENS,
    base_settlements_30d: v.base_settlements_30d,
    price_usd: v.price_usd,
    shib_audience: audience,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "news anchors: Shibarium settled its first x402 payment 2026-12-16 02:19 UTC (0.01 WBONE, facilitator gas ~0.0001 BONE); six tokens (USDC/USDT/DAI/SHIB/TREAT/WBONE) with one-time Permit2 approval; Permit2/x402-proxy/signature-validator at the same addresses as Ethereum/Base; facilitator open-source on GitHub; zero SHIB payments and no confirmed AI-agent payer as of 2026-12-16 morning. verdict priority: fix_base_first (base settlements < 10), add_shibarium_rail (audience and volume >= 100), wait_for_demand_signal (volume >= 100, no audience, price <= 0.10), skip_unproven_rail (rest).",
  };
}

export const x402ShibariumRailFitTool = {
  slug: "x402-shibarium-rail-fit",
  path: "/api/x402/x402-shibarium-rail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Shibarium Rail Fit",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to decide whether to add the Shibarium x402 rail - it went live 2026-12-16 with six tokens and same-contract-addresses compatibility, but settled zero SHIB payments and no confirmed agent payer in its first morning, so the rail works and demand is unproven. Send base_settlements_30d=, price_usd=, shib_audience=, multi_rail_already= and get add, wait or skip with the ops cost spelled out. $0.002 on Base.",
  params: {
    base_settlements_30d: { description: "settled paid calls on your main rail in the last 30 days, integer, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    shib_audience: { description: "1 if your buyers include the SHIB community, else 0, required" },
    multi_rail_already: { description: "1 if you already accept payments on more than one network, else 0, required" },
  },
  required: ["base_settlements_30d", "price_usd", "shib_audience", "multi_rail_already"],
  exampleQuery: {
    base_settlements_30d: "140",
    price_usd: "0.005",
    shib_audience: "0",
    multi_rail_already: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      shibarium_chain: { type: "string" },
      supported_tokens: { type: "array", items: { type: "string" } },
      base_settlements_30d: { type: "number" },
      price_usd: { type: "number" },
      shib_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["shibarium_chain", "supported_tokens", "base_settlements_30d", "price_usd", "shib_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    shibarium_chain: "shibarium",
    supported_tokens: ["USDC", "USDT", "DAI", "SHIB", "TREAT", "WBONE"],
    base_settlements_30d: 140,
    price_usd: 0.005,
    shib_audience: false,
    checks: [
      { check: "demand_proof_unproven", pass: false, note: "no SHIB-audience buyers on your side - the rail settled its first test payment on 2026-12-16 and had zero SHIB payments and no confirmed AI-agent payer that morning, so demand is a hypothesis, not a fact" },
      { check: "base_volume_worth_extending", pass: true, note: "140 settlements in 30 days on your main rail - you have a working product worth extending to a second network" },
      { check: "same_addresses_no_code_change", pass: true, note: "Shibarium keeps Permit2, the x402 proxy and the signature validator at the same addresses as Ethereum/Base, so existing x402 clients work without code changes - the real cost is ops, not engineering" },
      { check: "facilitator_gas_budget", pass: true, note: "the Shibarium facilitator pays gas in BONE (first real settle cost ~0.0001 BONE) and its code is open-source on GitHub - budget BONE for gas and either run your own facilitator or use the community one" },
      { check: "token_choice", pass: true, note: "six tokens are supported (USDC, USDT, DAI, SHIB, TREAT, WBONE) with a one-time Permit2 approval each; USDC keeps your accounting identical across rails" },
      { check: "price_portability", pass: true, note: "price $0.005 is micro-priced, the band where a second rail makes sense" },
    ],
    verdict: "wait_for_demand_signal",
    money_note: "140 settlements in 30 days is healthy, but with no SHIB-audience buyers and zero SHIB payments on the whole rail as of 2026-12-16, adding the rail buys discoverability on an unproven network, not revenue",
    action: "revisit when the rail shows organic SHIB or AI-agent payments (watch ShibWatch or the community explorer), or when a buyer asks for SHIB - the same-addresses design means you can add it in a day when that happens",
    headline: "Shibarium rail fit: 140 base settlements 30d, price $0.005, SHIB audience no - verdict wait_for_demand_signal",
    formula_note:
      "news anchors: Shibarium settled its first x402 payment 2026-12-16 02:19 UTC (0.01 WBONE, facilitator gas ~0.0001 BONE); six tokens (USDC/USDT/DAI/SHIB/TREAT/WBONE) with one-time Permit2 approval; Permit2/x402-proxy/signature-validator at the same addresses as Ethereum/Base; facilitator open-source on GitHub; zero SHIB payments and no confirmed AI-agent payer as of 2026-12-16 morning. verdict priority: fix_base_first (base settlements < 10), add_shibarium_rail (audience and volume >= 100), wait_for_demand_signal (volume >= 100, no audience, price <= 0.10), skip_unproven_rail (rest).",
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
    const aud = num("shib_audience", { int: true, min: 0, max: 1 });
    if (!aud.ok) return aud;
    const multi = num("multi_rail_already", { int: true, min: 0, max: 1 });
    if (!multi.ok) return multi;
    return { ok: true, value: { base_settlements_30d: vol.n, price_usd: price.n, shib_audience: aud.n, multi_rail_already: multi.n } };
  },
  run(v) {
    return shibariumRailFit(v);
  },
};
