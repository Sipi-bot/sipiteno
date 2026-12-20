// x402-agentic-checkout-fit: should your business open an agent-facing checkout now?
// News (2026-12-14..18): MoneyHash launched a-stream (Dec 14) connecting a
// business's catalog, checkout and payments to every agentic channel; Kakao
// launched an AI agent platform with in-chat payments for business partners
// (Dec 17); Visa extended its Agentic Ready programme to CEMEA with 50+
// acceptance partners (Dec 17); Wio Bank partnered with Mastercard on agentic
// commerce for cardholders in the UAE (Dec 18). The merchant-side agentic
// checkout wave is shipping. This tool grades whether YOUR business should
// join now or prepare first. Deterministic, offline, no network.
// News -> product lane from the 20 Dec 2026 agentic-economy sweep (sweep h).

function agenticCheckoutFit(v) {
  const volume_ok = v.monthly_orders >= 500;
  const volume_small = v.monthly_orders < 50;
  const aov_ok = v.avg_order_usd >= 20;
  const feed = v.has_product_feed === 1;
  const human_gate = v.human_approval === 1;

  const checks = [
    {
      check: "rail_wave_live",
      pass: true,
      note: "the rails exist now: MoneyHash a-stream (2026-12-14) connects catalog, checkout and payments to every agentic channel; Visa Agentic Ready reached CEMEA with 50+ acceptance partners (Dec 17); Wio Bank x Mastercard live in the UAE (Dec 18); Kakao runs in-chat payments for business partners (Dec 17)",
    },
    {
      check: "order_volume_worth_piloting",
      pass: volume_ok,
      note: volume_ok
        ? `${v.monthly_orders} orders a month - even a low single-digit agent share is measurable revenue`
        : volume_small
          ? `only ${v.monthly_orders} orders a month - agent-driven checkout needs a measurable baseline or you cannot attribute anything`
          : `${v.monthly_orders} orders a month - piloting now is possible but attribution will be noisy; a clean baseline matters more`,
    },
    {
      check: "product_feed_ready",
      pass: feed,
      note: feed
        ? "you have a structured product feed - the first thing every agentic channel (a-stream, ACP/UCP-style discovery) reads"
        : "no structured product feed - agent discovery reads feeds first, so without one you are invisible to the channel regardless of checkout rails",
    },
    {
      check: "aov_vs_agent_tolerance",
      pass: aov_ok,
      note: aov_ok
        ? `average order $${v.avg_order_usd} - above the band where agent payment-error handling costs dominate`
        : `average order $${v.avg_order_usd} - below ~$20, payment failure handling on agent rails can eat the margin; micro-payment rails like x402 fit this band better than card rails`,
    },
    {
      check: "human_approval_gate",
      pass: human_gate,
      note: human_gate
        ? "you plan a human approval step on agent-placed orders - matches the guidance across the agentic commerce protocols and keeps chargeback risk sane"
        : "no human approval step planned - every protocol guide and card-network agentic programme expects merchant-side human control; full autonomy now is chargeback exposure",
    },
  ];

  let verdict, money_note, action;
  if (!feed) {
    verdict = "prepare_feed_first";
    money_note = "the agentic checkout rails are live (a-stream, Visa Agentic Ready, Mastercard programmes), but agents discover through structured feeds - without one, opening a checkout is a door with no aisle to it";
    action = "publish a structured product feed first, then connect one agentic channel as a pilot and re-run this check";
  } else if (volume_ok && human_gate) {
    verdict = "pilot_now";
    money_note = `${v.monthly_orders} orders a month, a $${v.avg_order_usd} average order, a feed in place and a human approval step - the profile where an agentic channel pilot is measurable revenue, not an experiment`;
    action = "pilot one agentic channel (a-stream or a marketplace agent) for one quarter, keep human approval on orders, and attribute agent-driven orders separately from day one";
  } else if (volume_small) {
    verdict = "build_baseline_first";
    money_note = `${v.monthly_orders} orders a month is too small a baseline to attribute agent-driven revenue - you would not be able to tell a channel win from noise`;
    action = "ship the feed now (cheap, compounding), defer the checkout pilot until monthly orders pass ~500 or an agent channel brings qualified traffic on its own";
  } else {
    verdict = "pilot_with_guardrails";
    money_note = `the rails are live and you have a feed, but ${v.monthly_orders} orders a month at $${v.avg_order_usd} needs guardrails: human approval and strict attribution or the pilot teaches you nothing`;
    action = "pilot one channel with a hard cap (max agent-placed orders per day), human approval on every order, weekly attribution review";
  }

  const headline = `agentic checkout fit: ${v.monthly_orders} orders/mo, $${v.avg_order_usd} AOV, feed ${feed ? "yes" : "no"}, human gate ${human_gate ? "yes" : "no"} - verdict ${verdict}`;

  return {
    monthly_orders: v.monthly_orders,
    avg_order_usd: v.avg_order_usd,
    has_product_feed: feed,
    human_approval: human_gate,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "news anchors (published 2026-12-14..18): MoneyHash a-stream connects catalog, checkout and payments to every agentic channel (Dec 14); Kakao AI agent platform with in-chat payments for business partners (Dec 17); Visa Agentic Ready expanded to CEMEA with 50+ acceptance partners (Dec 17); Wio Bank x Mastercard agentic commerce for UAE cardholders (Dec 18). verdict priority: prepare_feed_first (no structured feed), build_baseline_first (orders < 50), pilot_now (orders >= 500 and human gate), pilot_with_guardrails (rest).",
  };
}

export const x402AgenticCheckoutFitTool = {
  slug: "x402-agentic-checkout-fit",
  path: "/api/x402/x402-agentic-checkout-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Agentic Checkout Fit",
  tags: ["x402", "payments", "apis"],
  description: "Use when a business must decide whether to open an agent-facing checkout now - MoneyHash a-stream (Dec 14), Visa Agentic Ready CEMEA with 50+ partners (Dec 17), Wio Bank x Mastercard (Dec 18) and Kakao in-chat payments (Dec 17) made the rails live. Send monthly_orders=, avg_order_usd=, has_product_feed=, human_approval= to x402-agentic-checkout-fit for pilot, prepare or wait. Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_orders: { description: "orders per month, integer, required" },
    avg_order_usd: { description: "average order value in USD, number, required" },
    has_product_feed: { description: "1 if you publish a structured product feed, else 0, required" },
    human_approval: { description: "1 if you plan a human approval step on agent-placed orders, else 0, required" },
  },
  required: ["monthly_orders", "avg_order_usd", "has_product_feed", "human_approval"],
  exampleQuery: {
    monthly_orders: "1200",
    avg_order_usd: "45",
    has_product_feed: "1",
    human_approval: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_orders: { type: "number" },
      avg_order_usd: { type: "number" },
      has_product_feed: { type: "boolean" },
      human_approval: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["monthly_orders", "avg_order_usd", "has_product_feed", "human_approval", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    monthly_orders: 1200,
    avg_order_usd: 45,
    has_product_feed: true,
    human_approval: true,
    checks: [
      { check: "rail_wave_live", pass: true, note: "the rails exist now: MoneyHash a-stream (2026-12-14) connects catalog, checkout and payments to every agentic channel; Visa Agentic Ready reached CEMEA with 50+ acceptance partners (Dec 17); Wio Bank x Mastercard live in the UAE (Dec 18); Kakao runs in-chat payments for business partners (Dec 17)" },
      { check: "order_volume_worth_piloting", pass: true, note: "1200 orders a month - even a low single-digit agent share is measurable revenue" },
      { check: "product_feed_ready", pass: true, note: "you have a structured product feed - the first thing every agentic channel (a-stream, ACP/UCP-style discovery) reads" },
      { check: "aov_vs_agent_tolerance", pass: true, note: "average order $45 - above the band where agent payment-error handling costs dominate" },
      { check: "human_approval_gate", pass: true, note: "you plan a human approval step on agent-placed orders - matches the guidance across the agentic commerce protocols and keeps chargeback risk sane" },
    ],
    verdict: "pilot_now",
    money_note: "1200 orders a month, a $45 average order, a feed in place and a human approval step - the profile where an agentic channel pilot is measurable revenue, not an experiment",
    action: "pilot one agentic channel (a-stream or a marketplace agent) for one quarter, keep human approval on orders, and attribute agent-driven orders separately from day one",
    headline: "agentic checkout fit: 1200 orders/mo, $45 AOV, feed yes, human gate yes - verdict pilot_now",
    formula_note: "news anchors (published 2026-12-14..18): MoneyHash a-stream connects catalog, checkout and payments to every agentic channel (Dec 14); Kakao AI agent platform with in-chat payments for business partners (Dec 17); Visa Agentic Ready expanded to CEMEA with 50+ acceptance partners (Dec 17); Wio Bank x Mastercard agentic commerce for UAE cardholders (Dec 18). verdict priority: prepare_feed_first (no structured feed), build_baseline_first (orders < 50), pilot_now (orders >= 500 and human gate), pilot_with_guardrails (rest).",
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
    const orders = num("monthly_orders", { int: true, min: 0, max: 10000000 });
    if (!orders.ok) return orders;
    const aov = num("avg_order_usd", { min: 1, max: 100000 });
    if (!aov.ok) return aov;
    const feed = num("has_product_feed", { int: true, min: 0, max: 1 });
    if (!feed.ok) return feed;
    const gate = num("human_approval", { int: true, min: 0, max: 1 });
    if (!gate.ok) return gate;
    return { ok: true, value: { monthly_orders: orders.n, avg_order_usd: aov.n, has_product_feed: feed.n, human_approval: gate.n } };
  },
  run(v) {
    return agenticCheckoutFit(v);
  },
};
