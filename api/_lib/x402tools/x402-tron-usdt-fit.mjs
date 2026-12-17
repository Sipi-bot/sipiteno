// x402-tron-usdt-fit: should an x402 seller add the TRON USDT rail?
// News (2026-12-08, x402 Foundation spec merge): the Foundation merged a
// TRON binding for the exact scheme into the protocol specification. Default
// method tip3009: the payer signs a TIP-712 TransferWithAuthorization the
// facilitator submits to the token contract (TIP-3009 is TRON's adaptation
// of EIP-3009 and still a Draft). Tokens without TIP-3009, such as USDT,
// must select permit2 explicitly, and the payer must first grant the Permit2
// contract an allowance in a separate transaction the binding does not
// cover. The facilitator pays settlement Energy and Bandwidth.
// Unlike chain announcements with no client path (XDC), this one is merged
// spec text, so integration is real but USDT adds a pre-transaction.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep d).

const NEWS_ANCHORS = "news anchors (x402 Foundation spec, merged 2026-12-08): TRON binding for the exact scheme; tip3009 default signs TIP-712 TransferWithAuthorization (TIP-3009 still Draft); USDT without TIP-3009 must use permit2 explicitly plus a separate allowance transaction; facilitator pays settlement Energy and Bandwidth";

function tronFit(v) {
  const volume_ok = v.base_settlements_30d >= 100;
  const volume_tiny = v.base_settlements_30d < 10;
  const audience = v.usdt_audience === 1;
  const micro = v.price_usd <= 0.1;

  const checks = [
    {
      check: "spec_binding_merged",
      pass: true,
      note: "the TRON binding is merged spec text, not a press announcement - unlike announcements with no client path, a seller can start integrating today",
    },
    {
      check: "tip3009_draft_status",
      pass: false,
      note: "TIP-3009 is still a Draft - the default tip3009 method rests on an unfinished standard, so pin the spec commit you build against and expect churn",
    },
    {
      check: "usdt_permit2_allowance_tx",
      pass: false,
      note: "USDT lacks TIP-3009, so permit2 is required and the payer must grant the Permit2 contract an allowance in a separate transaction - your buyer docs must spell out the extra step or first payments fail silently",
    },
    {
      check: "facilitator_energy_bandwidth",
      pass: true,
      note: "the facilitator pays settlement Energy and Bandwidth - seller-side settlement cost stays near zero, the cost is integration and support, not gas",
    },
    {
      check: "usdt_audience_fit",
      pass: audience,
      note: audience
        ? "you report USDT-paying buyers - the one audience the TRON rail reaches that Base USDC does not"
        : "no USDT-paying buyers reported - the rail serves USDT holders, and none of your buyers are",
    },
    {
      check: "base_volume_gate",
      pass: volume_ok,
      note: volume_ok
        ? `${v.base_settlements_30d} settlements in 30 days on your main rail - a working product worth extending`
        : volume_tiny
          ? `only ${v.base_settlements_30d} settlements in 30 days on your main rail - extending rails before the first rail sells multiplies maintenance`
          : `${v.base_settlements_30d} settlements in 30 days - a second rail adds ops cost before demand is proven`,
    },
    {
      check: "micro_price_portability",
      pass: micro,
      note: micro
        ? `price $${v.price_usd} is micro-priced, the band a second rail serves`
        : `price $${v.price_usd} exceeds the $0.10 micro band - large calls rarely need a new rail`,
    },
  ];

  let verdict, money_note, action;
  if (volume_tiny) {
    verdict = "fix_exact_rail_first";
    money_note = `${v.base_settlements_30d} settlements in 30 days means the Base rail has no proof of demand - TRON adds spec churn (TIP-3009 Draft) and an allowance pre-transaction on top`;
    action = "stay on exact/Base until you clear 100 settled calls in 30 days, then re-run this check; the spec will have moved by then anyway";
  } else if (audience && volume_ok) {
    verdict = "tron_usdt_add";
    money_note = `real spec text plus ${v.base_settlements_30d} settlements in 30 days plus USDT buyers is the full add case - the binding exists, the facilitator covers Energy and Bandwidth, and your buyers already want USDT`;
    action = "integrate on Base Sepolia first, pin the spec commit, document the permit2 allowance step in buyer docs, and ship tip3009 for TIP-3009 tokens alongside permit2 for USDT";
  } else if (volume_ok && !audience) {
    verdict = "wait_for_usdt_buyers";
    money_note = `${v.base_settlements_30d} settlements in 30 days is healthy, but with no USDT buyers the rail would sit at zero until one asks - integration cost now buys nothing`;
    action = "note the permit2 allowance requirement, and add TRON when a USDT-paying buyer materializes - the binding is in spec and will still be there next month";
  } else {
    verdict = "skip_unproven_rail";
    money_note = `no USDT audience and ${v.base_settlements_30d} settlements in 30 days on your side, with TIP-3009 still a Draft - this rail is pure ops cost today`;
    action = "skip TRON; spend the effort on rails that already pay you and revisit if USDT demand appears";
  }

  const headline = `TRON USDT rail fit: ${v.base_settlements_30d} base settlements 30d, price $${v.price_usd}, USDT buyers ${audience ? "yes" : "no"} - verdict ${verdict}`;

  return {
    tron_chain: "tron",
    tron_methods: ["tip3009", "permit2"],
    base_settlements_30d: v.base_settlements_30d,
    price_usd: v.price_usd,
    usdt_audience: audience,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: fix_exact_rail_first (base settlements < 10), tron_usdt_add (USDT audience and settlements >= 100), wait_for_usdt_buyers (settlements >= 100, no audience), skip_unproven_rail (rest).`,
  };
}

export const x402TronUsdtFitTool = {
  slug: "x402-tron-usdt-fit",
  path: "/api/x402/x402-tron-usdt-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 TRON USDT Fit",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to decide whether to add a TRON USDT rail - the x402 Foundation merged the TRON binding into the spec on 2026-12-08 with tip3009 default (TIP-3009 still Draft) and permit2 for USDT, which needs a separate payer allowance transaction, while the facilitator pays settlement Energy and Bandwidth. Send base_settlements_30d=, price_usd=, usdt_audience=, multi_rail_already= to x402-tron-usdt-fit for add, wait or skip. $0.002 on Base.",
  params: {
    base_settlements_30d: { description: "settled paid calls on your main rail in the last 30 days, integer, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    usdt_audience: { description: "1 if any of your buyers want to pay in USDT on TRON, else 0, required" },
    multi_rail_already: { description: "1 if you already accept payments on more than one network, else 0, required" },
  },
  required: ["base_settlements_30d", "price_usd", "usdt_audience", "multi_rail_already"],
  exampleQuery: {
    base_settlements_30d: "140",
    price_usd: "0.005",
    usdt_audience: "1",
    multi_rail_already: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      tron_chain: { type: "string" },
      tron_methods: { type: "array", items: { type: "string" } },
      base_settlements_30d: { type: "number" },
      price_usd: { type: "number" },
      usdt_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["tron_chain", "tron_methods", "base_settlements_30d", "price_usd", "usdt_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    tron_chain: "tron",
    tron_methods: ["tip3009", "permit2"],
    base_settlements_30d: 140,
    price_usd: 0.005,
    usdt_audience: true,
    checks: [
      { check: "spec_binding_merged", pass: true, note: "the TRON binding is merged spec text, not a press announcement - unlike announcements with no client path, a seller can start integrating today" },
      { check: "tip3009_draft_status", pass: false, note: "TIP-3009 is still a Draft - the default tip3009 method rests on an unfinished standard, so pin the spec commit you build against and expect churn" },
      { check: "usdt_permit2_allowance_tx", pass: false, note: "USDT lacks TIP-3009, so permit2 is required and the payer must grant the Permit2 contract an allowance in a separate transaction - your buyer docs must spell out the extra step or first payments fail silently" },
      { check: "facilitator_energy_bandwidth", pass: true, note: "the facilitator pays settlement Energy and Bandwidth - seller-side settlement cost stays near zero, the cost is integration and support, not gas" },
      { check: "usdt_audience_fit", pass: true, note: "you report USDT-paying buyers - the one audience the TRON rail reaches that Base USDC does not" },
      { check: "base_volume_gate", pass: true, note: "140 settlements in 30 days on your main rail - a working product worth extending" },
      { check: "micro_price_portability", pass: true, note: "price $0.005 is micro-priced, the band a second rail serves" },
    ],
    verdict: "tron_usdt_add",
    money_note: "real spec text plus 140 settlements in 30 days plus USDT buyers is the full add case - the binding exists, the facilitator covers Energy and Bandwidth, and your buyers already want USDT",
    action: "integrate on Base Sepolia first, pin the spec commit, document the permit2 allowance step in buyer docs, and ship tip3009 for TIP-3009 tokens alongside permit2 for USDT",
    headline: "TRON USDT rail fit: 140 base settlements 30d, price $0.005, USDT buyers yes - verdict tron_usdt_add",
    formula_note: "news anchors (x402 Foundation spec, merged 2026-12-08): TRON binding for the exact scheme; tip3009 default signs TIP-712 TransferWithAuthorization (TIP-3009 still Draft); USDT without TIP-3009 must use permit2 explicitly plus a separate allowance transaction; facilitator pays settlement Energy and Bandwidth. verdict priority: fix_exact_rail_first (base settlements < 10), tron_usdt_add (USDT audience and settlements >= 100), wait_for_usdt_buyers (settlements >= 100, no audience), skip_unproven_rail (rest).",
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
    const aud = num("usdt_audience", { int: true, min: 0, max: 1 });
    if (!aud.ok) return aud;
    const multi = num("multi_rail_already", { int: true, min: 0, max: 1 });
    if (!multi.ok) return multi;
    return { ok: true, value: { base_settlements_30d: vol.n, price_usd: price.n, usdt_audience: aud.n, multi_rail_already: multi.n } };
  },
  run(v) {
    return tronFit(v);
  },
};
