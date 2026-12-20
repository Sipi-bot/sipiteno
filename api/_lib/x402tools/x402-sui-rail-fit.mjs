// x402-sui-rail-fit: should an x402 seller add the Sui rail?
// News (2026-12-17): Sui Agent Payments launched in public beta on Sui -
// 50+ services at launch for AI agents to discover, access and pay for
// autonomously. Unlike the XDC announcement (no volumes, no timeline) this
// one is LIVE with a shipped catalog, but Sui is a Move-based chain, not
// EVM: address formats and client SDKs differ, so a standard x402 client
// is not guaranteed to work unchanged. This tool grades the add/skip
// decision from your own volume, price and audience. Deterministic, offline, no network.
// News -> product lane from the 20 Dec 2026 agentic-economy sweep (sweep h).

const SUI_CHAIN = "sui";
const FOCUS = "agentic payments discovery, autonomous agent purchasing";

function suiRailFit(v) {
  const volume_ok = v.base_settlements_30d >= 100;
  const volume_tiny = v.base_settlements_30d < 10;
  const audience = v.sui_audience === 1;
  const price_ok = v.price_usd <= 0.1;

  const checks = [
    {
      check: "launch_evidence_live",
      pass: true,
      note: "Sui Agent Payments shipped as a public beta on 2026-12-17 with 50+ services listed at launch - unlike unlaunched rail announcements, demand here has at least a shipped catalog behind it",
    },
    {
      check: "audience_fit",
      pass: audience,
      note: audience
        ? "you report buyers on the Sui agentic-payments side - the audience the beta already serves, so a rail extension lands in front of existing discovery traffic"
        : "no Sui-side buyer audience on your side - the beta's 50+ services are the supply side; without a reason your buyers are there, an extra rail buys a directory row, not revenue",
    },
    {
      check: "base_volume_worth_extending",
      pass: volume_ok,
      note: volume_ok
        ? `${v.base_settlements_30d} settlements in 30 days on your main rail - a working product worth extending`
        : volume_tiny
          ? `only ${v.base_settlements_30d} settlements in 30 days on your main rail - extending rails multiplies maintenance before the first rail sells`
          : `${v.base_settlements_30d} settlements in 30 days - a second rail adds ops cost before demand is proven; fix distribution first`,
    },
    {
      check: "client_path_not_evm",
      pass: false,
      note: "Sui is Move-based, not EVM: address formats, signing and client SDKs differ from Base, and the beta launch notes do not confirm a standard x402 client works unchanged - budget real engineering time, not ops only",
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
    money_note = `${v.base_settlements_30d} settlements in 30 days means the first rail has no proof of demand yet - a non-EVM port multiplies integration cost on top`;
    action = "keep Sui on the watchlist, do not integrate now: get your Base rail past 100 settled calls in 30 days, then re-run this check";
  } else if (audience && volume_ok) {
    verdict = "add_with_engineering_budget";
    money_note = `you have ${v.base_settlements_30d} settlements in 30 days plus Sui-side buyers, and the beta is live with 50+ services - the one profile where the rail can pay for itself, but the Move-based client path is real engineering`;
    action = `integrate only after confirming the beta's client SDK matches your x402 client, price in USDC-equivalent for accounting parity on ${SUI_CHAIN}, and measure paid calls weekly for the first month`;
  } else if (volume_ok && !audience) {
    verdict = "wait_for_demand_signal";
    money_note = `${v.base_settlements_30d} settlements in 30 days is healthy, but with no Sui-side audience the rail buys a listing in their catalog, not revenue`;
    action = "list in the Sui beta catalog if it is self-serve and free, and revisit integration when a Sui-side buyer asks for the rail - waiting costs nothing";
  } else {
    verdict = "skip_unproven_rail";
    money_note = `with ${v.base_settlements_30d}/30d on your side, no Sui audience and a non-EVM client path, the rail is pure engineering cost today despite the live beta`;
    action = `skip Sui; ${FOCUS} buyers are the only fit and you report none - spend the effort on rails that already pay you`;
  }

  const headline = `Sui rail fit: ${v.base_settlements_30d} base settlements 30d, price $${v.price_usd}, Sui audience ${audience ? "yes" : "no"} - verdict ${verdict}`;

  return {
    sui_chain: SUI_CHAIN,
    sui_focus: FOCUS,
    base_settlements_30d: v.base_settlements_30d,
    price_usd: v.price_usd,
    sui_audience: audience,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "news anchors (Sui Agent Payments public beta, published 2026-12-17): live public beta on Sui, 50+ services at launch for AI agents to discover, access and pay for autonomously; chain is Move-based (non-EVM), so no evidence a standard x402 client works unchanged. verdict priority: fix_base_first (base settlements < 10), add_with_engineering_budget (audience and volume >= 100), wait_for_demand_signal (volume >= 100, no audience), skip_unproven_rail (rest).",
  };
}

export const x402SuiRailFitTool = {
  slug: "x402-sui-rail-fit",
  path: "/api/x402/x402-sui-rail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Sui Rail Fit",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to decide whether to add the Sui rail - Sui Agent Payments shipped as a live public beta on 2026-12-17 with 50+ services at launch, but Sui is Move-based so no evidence a standard x402 client works unchanged. Send base_settlements_30d=, price_usd=, sui_audience=, multi_rail_already= to x402-sui-rail-fit for add, wait or skip. Deterministic math, no account, $0.002 on Base.",
  params: {
    base_settlements_30d: { description: "settled paid calls on your main rail in the last 30 days, integer, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    sui_audience: { description: "1 if your buyers include Sui agentic-payments users, else 0, required" },
    multi_rail_already: { description: "1 if you already accept payments on more than one network, else 0, required" },
  },
  required: ["base_settlements_30d", "price_usd", "sui_audience", "multi_rail_already"],
  exampleQuery: {
    base_settlements_30d: "180",
    price_usd: "0.005",
    sui_audience: "0",
    multi_rail_already: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      sui_chain: { type: "string" },
      sui_focus: { type: "string" },
      base_settlements_30d: { type: "number" },
      price_usd: { type: "number" },
      sui_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["sui_chain", "sui_focus", "base_settlements_30d", "price_usd", "sui_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    sui_chain: "sui",
    sui_focus: "agentic payments discovery, autonomous agent purchasing",
    base_settlements_30d: 180,
    price_usd: 0.005,
    sui_audience: false,
    checks: [
      { check: "launch_evidence_live", pass: true, note: "Sui Agent Payments shipped as a public beta on 2026-12-17 with 50+ services listed at launch - unlike unlaunched rail announcements, demand here has at least a shipped catalog behind it" },
      { check: "audience_fit", pass: false, note: "no Sui-side buyer audience on your side - the beta's 50+ services are the supply side; without a reason your buyers are there, an extra rail buys a directory row, not revenue" },
      { check: "base_volume_worth_extending", pass: true, note: "180 settlements in 30 days on your main rail - a working product worth extending" },
      { check: "client_path_not_evm", pass: false, note: "Sui is Move-based, not EVM: address formats, signing and client SDKs differ from Base, and the beta launch notes do not confirm a standard x402 client works unchanged - budget real engineering time, not ops only" },
      { check: "price_portability", pass: true, note: "price $0.005 is micro-priced, the band where a second rail makes sense" },
    ],
    verdict: "wait_for_demand_signal",
    money_note: "180 settlements in 30 days is healthy, but with no Sui-side audience the rail buys a listing in their catalog, not revenue",
    action: "list in the Sui beta catalog if it is self-serve and free, and revisit integration when a Sui-side buyer asks for the rail - waiting costs nothing",
    headline: "Sui rail fit: 180 base settlements 30d, price $0.005, Sui audience no - verdict wait_for_demand_signal",
    formula_note: "news anchors (Sui Agent Payments public beta, published 2026-12-17): live public beta on Sui, 50+ services at launch for AI agents to discover, access and pay for autonomously; chain is Move-based (non-EVM), so no evidence a standard x402 client works unchanged. verdict priority: fix_base_first (base settlements < 10), add_with_engineering_budget (audience and volume >= 100), wait_for_demand_signal (volume >= 100, no audience), skip_unproven_rail (rest).",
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
    const aud = num("sui_audience", { int: true, min: 0, max: 1 });
    if (!aud.ok) return aud;
    const multi = num("multi_rail_already", { int: true, min: 0, max: 1 });
    if (!multi.ok) return multi;
    return { ok: true, value: { base_settlements_30d: vol.n, price_usd: price.n, sui_audience: aud.n, multi_rail_already: multi.n } };
  },
  run(v) {
    return suiRailFit(v);
  },
};
