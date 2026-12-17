// x402-free-competitor-fit: a free open-source agent covers your paid tool's job - now what?
// News (2026-12-11, TrackingTime): the company launched five free,
// open-source agents for timesheets, HR, payroll, billing and project setup
// that work on live business data through its MCP server inside seven AI
// platforms. This is the recurring pattern in the agent economy: vendors
// give away agents that overlap paid micro-tools, compressing prices at the
// low end (ecosystem average payment is about $0.05 per Allium Q3).
// This tool grades the seller's response to a free clone of their tool.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep e).

const NEWS_ANCHORS = "news anchor (TrackingTime, launched 2026-12-11): five free open-source agents for timesheets, HR, payroll, billing and project setup running on live business data via MCP inside seven AI platforms - free agent launches are compressing the floor price of paid micro-tools (ecosystem average payment about $0.05 per Allium Q3)";

function freeCompetitorFit(v) {
  const clone = v.free_clone_exists === 1;
  const distinct = v.distinct_value_prop === 1;
  const revenue_ok = v.paid_settlements_30d >= 50;
  const micro = v.your_price_usd <= 0.05;

  const checks = [
    {
      check: "free_clone_pressure",
      pass: !clone,
      note: clone
        ? "a free or open-source clone of your tool exists - the TrackingTime pattern (5 free agents, 11 Dec) applied directly to your niche"
        : "no free clone of your tool yet - the pressure is ecosystem-wide but not pointed at you",
    },
    {
      check: "distinct_value_prop",
      pass: distinct,
      note: distinct
        ? "you do something the free clone cannot (live data, guarantees, support, accuracy SLA) - differentiation is your shield"
        : "no stated value beyond the commodity job - buyers pick the free option when the paid one is indistinguishable",
    },
    {
      check: "paid_demand_survives",
      pass: revenue_ok,
      note: revenue_ok
        ? `${v.paid_settlements_30d} paid settlements in 30 days - buyers still pay you despite free alternatives in the ecosystem`
        : `only ${v.paid_settlements_30d} paid settlements in 30 days - thin demand leaves no buffer when a free alternative appears`,
    },
    {
      check: "micro_price_realism",
      pass: micro,
      note: micro
        ? `price $${v.your_price_usd} is at or under the $0.05 ecosystem average - you are not priced out of the impulse band even next to free`
        : `price $${v.your_price_usd} is above the $0.05 average - next to a free clone, the premium must be justified per call`,
    },
  ];

  let verdict, money_note, action;
  if (!clone) {
    verdict = "hold_and_watch";
    money_note = `no free clone of your job yet and ${v.paid_settlements_30d} settlements in 30 days - free-agent launches (TrackingTime shipped five on 11 Dec) will reach most niches eventually, so pre-position rather than react`;
    action = "write down the one thing buyers pay you for that a free agent cannot copy, and instrument it - you will need it when the clone lands";
  } else if (clone && distinct && revenue_ok) {
    verdict = "differentiate_now";
    money_note = `free clone exists but you hold ${v.paid_settlements_30d} settlements in 30 days and a value the clone lacks - paid demand survives differentiation, and TrackingTime's own data tools show free agents anchor the floor, not the ceiling`;
    action = "name the differentiated capability in your listing headline, add a free tier only for the commodity part if conversion requires it, and never race the clone to $0";
  } else if (clone && !distinct) {
    verdict = "pivot_or_bundle";
    money_note = "a free clone covers the same job with no differentiated value on your side - every settlement you keep is charity the clone will take once buyers find it";
    action = "pivot the tool to the data or workflow layer the clone cannot reach (live sources, verification, chaining), or bundle it into a higher-value suite within one month";
  } else {
    verdict = "price_react_carefully";
    money_note = `clone exists, you differentiate, but only ${v.paid_settlements_30d} settlements in 30 days - the problem is discovery and proof, not price, and cutting price next to free cannot fix either`;
    action = "keep the price, prove the difference with verifiable output samples, and re-run after 30 days - drop the price only if settlements still shrink";
  }

  const headline = `free competitor fit: clone ${clone ? "yes" : "no"}, distinct ${distinct ? "yes" : "no"}, price $${v.your_price_usd} - verdict ${verdict}`;

  return {
    free_clone_exists: clone,
    distinct_value_prop: distinct,
    your_price_usd: v.your_price_usd,
    paid_settlements_30d: v.paid_settlements_30d,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: hold_and_watch (no clone), differentiate_now (clone, distinct value, settlements >= 50), pivot_or_bundle (clone, no distinct value), price_react_carefully (clone, distinct, settlements < 50).`,
  };
}

export const x402FreeCompetitorFitTool = {
  slug: "x402-free-competitor-fit",
  path: "/api/x402/x402-free-competitor-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Free Competitor Fit",
  tags: ["x402", "pricing", "apis"],
  description: "Use when a free or open-source agent starts covering your paid tool's job - TrackingTime shipped five free open-source agents via MCP on 2026-12-11 and the ecosystem average payment is only about $0.05, so free clones compress the floor and the right response depends on your distinct value and paid demand. Send free_clone_exists=, distinct_value_prop=, your_price_usd=, paid_settlements_30d= to x402-free-competitor-fit. $0.002 on Base.",
  params: {
    free_clone_exists: { description: "1 if a free or open-source agent covers your tool's job, else 0, required" },
    distinct_value_prop: { description: "1 if you offer something the free clone cannot (live data, SLA, verification), else 0, required" },
    your_price_usd: { description: "your price per call in USD, number, required" },
    paid_settlements_30d: { description: "your settled paid calls in 30 days, integer, required" },
  },
  required: ["free_clone_exists", "distinct_value_prop", "your_price_usd", "paid_settlements_30d"],
  exampleQuery: {
    free_clone_exists: "1",
    distinct_value_prop: "1",
    your_price_usd: "0.004",
    paid_settlements_30d: "70",
  },
  outputSchema: {
    type: "object",
    properties: {
      free_clone_exists: { type: "boolean" },
      distinct_value_prop: { type: "boolean" },
      your_price_usd: { type: "number" },
      paid_settlements_30d: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["free_clone_exists", "distinct_value_prop", "your_price_usd", "paid_settlements_30d", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    free_clone_exists: true,
    distinct_value_prop: true,
    your_price_usd: 0.004,
    paid_settlements_30d: 70,
    checks: [
      { check: "free_clone_pressure", pass: false, note: "a free or open-source clone of your tool exists - the TrackingTime pattern (5 free agents, 11 Dec) applied directly to your niche" },
      { check: "distinct_value_prop", pass: true, note: "you do something the free clone cannot (live data, guarantees, support, accuracy SLA) - differentiation is your shield" },
      { check: "paid_demand_survives", pass: true, note: "70 paid settlements in 30 days - buyers still pay you despite free alternatives in the ecosystem" },
      { check: "micro_price_realism", pass: true, note: "price $0.004 is at or under the $0.05 ecosystem average - you are not priced out of the impulse band even next to free" },
    ],
    verdict: "differentiate_now",
    money_note: "free clone exists but you hold 70 settlements in 30 days and a value the clone lacks - paid demand survives differentiation, and TrackingTime's own data tools show free agents anchor the floor, not the ceiling",
    action: "name the differentiated capability in your listing headline, add a free tier only for the commodity part if conversion requires it, and never race the clone to $0",
    headline: "free competitor fit: clone yes, distinct yes, price $0.004 - verdict differentiate_now",
    formula_note: "news anchor (TrackingTime, launched 2026-12-11): five free open-source agents for timesheets, HR, payroll, billing and project setup running on live business data via MCP inside seven AI platforms - free agent launches are compressing the floor price of paid micro-tools (ecosystem average payment about $0.05 per Allium Q3). verdict priority: hold_and_watch (no clone), differentiate_now (clone, distinct value, settlements >= 50), pivot_or_bundle (clone, no distinct value), price_react_carefully (clone, distinct, settlements < 50).",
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
    const clone = num("free_clone_exists", { int: true, min: 0, max: 1 });
    if (!clone.ok) return clone;
    const distinct = num("distinct_value_prop", { int: true, min: 0, max: 1 });
    if (!distinct.ok) return distinct;
    const price = num("your_price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const setts = num("paid_settlements_30d", { int: true, min: 0, max: 100000000 });
    if (!setts.ok) return setts;
    return { ok: true, value: { free_clone_exists: clone.n, distinct_value_prop: distinct.n, your_price_usd: price.n, paid_settlements_30d: setts.n } };
  },
  run(v) {
    return freeCompetitorFit(v);
  },
};
