// x402-promo-agent-exposure: will deal-watching agents strip your promotion?
// News (2026-12-16, Finextra via Digital Influence): Google's revamped Gemini
// agent now buys for users, checking out with Google Pay the moment a
// promotion goes live - deal-watching agents watch any product and convert
// instantly when a promo hits. A deep, limited-stock promotion published
// where agents can see it gets consumed by machines within seconds, not by
// the loyal customers it was meant to reward.
// This tool grades whether a promotion survives agent exposure.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep f).

const NEWS_ANCHORS = "news anchor (Google Gemini deal-watching agent, 2026-12-16): the agent watches any product for deals and checks out with Google Pay the moment a promotion goes live, so published promos are now consumed by machines at promo speed, not by the customers they were meant to reward";

function promoExposure(v) {
  const agents = v.agent_audience === 1;
  const stock_ok = v.stock_units >= 500;
  const margin_ok = v.promo_depth_pct <= 20;
  const deep = v.promo_depth_pct > 10;

  const checks = [
    {
      check: "stock_coverage",
      pass: stock_ok,
      note: stock_ok
        ? `${v.stock_units} promo units - enough stock that instant machine buying cannot strip the offer in the first minutes`
        : `only ${v.stock_units} promo units - deal-watching agents buy the moment a promo goes live, and this stock is gone before human customers see it`,
    },
    {
      check: "margin_survival",
      pass: margin_ok,
      note: margin_ok
        ? `${v.promo_depth_pct}% depth survives machine-speed conversion - even a fully agent-consumed promo stays inside margin`
        : `${v.promo_depth_pct}% depth cannot survive machine-speed conversion - agents consume deep promos wholesale and the discount becomes pure margin loss`,
    },
    {
      check: "agent_audience",
      pass: agents,
      note: agents
        ? "agents can already buy from you - exposure to deal-watching agents (Gemini-style) is a fact to plan for"
        : "agents do not buy from you today - promo stripping risk is low right now, but the Gemini pattern says that can change overnight",
    },
    {
      check: "depth_calibration",
      pass: !deep || stock_ok,
      note: deep && !stock_ok
        ? "deep promo (over 10%) on thin stock - the exact profile deal-watching agents strip first"
        : "depth and stock are balanced for the audience you actually have",
    },
  ];

  let verdict, money_note, action;
  if (!margin_ok) {
    verdict = "margin_unsafe_promo";
    money_note = `a ${v.promo_depth_pct}% discount consumed at machine speed is margin loss without the marketing benefit - deal-watching agents buy the instant a promo goes live and they buy the whole allocation`;
    action = "cap the depth at 20% or cap the allocation per buyer identity; never publish an uncapped deep promo where agents can see it";
  } else if (agents && !stock_ok) {
    verdict = "promo_strip_risk";
    money_note = `${v.stock_units} units at ${v.promo_depth_pct}% with agent buyers watching - the Gemini deal-watcher pattern (16 Dec) means machines consume this in minutes and the loyal customers the promo targeted get nothing`;
    action = "raise stock, gate the promo behind login or purchase history, or cap per-identity purchases before publishing";
  } else {
    verdict = "agent_safe_promo";
    money_note = `depth ${v.promo_depth_pct}%, ${v.stock_units} units, ${agents ? "agent buyers planned for" : "no agent buyers yet"} - this promo survives the deal-watching-agent era and still reaches humans`;
    action = "publish as planned, but log the share of promo units bought within the first hour to detect machine-speed consumption early";
  }

  const headline = `promo exposure: ${v.promo_depth_pct}% depth, ${v.stock_units} units, agents ${agents ? "yes" : "no"} - verdict ${verdict}`;

  return {
    promo_depth_pct: v.promo_depth_pct,
    stock_units: v.stock_units,
    agent_audience: agents,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: margin_unsafe_promo (depth > 20), promo_strip_risk (agent audience and stock < 500), agent_safe_promo (rest).`,
  };
}

export const x402PromoAgentExposureTool = {
  slug: "x402-promo-agent-exposure",
  path: "/api/x402/x402-promo-agent-exposure",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Promo Agent Exposure",
  tags: ["x402", "pricing", "apis"],
  description: "Use when you need to know if a promotion survives deal-watching agents - Google's Gemini agent now buys the moment a promo goes live via Google Pay (2026-12-16), so a deep, limited-stock promo gets stripped by machines in minutes and never reaches the customers it targeted. Send promo_depth_pct=, stock_units=, agent_audience= to x402-promo-agent-exposure. $0.002 on Base.",
  params: {
    promo_depth_pct: { description: "discount depth of the promotion in percent, number, required" },
    stock_units: { description: "number of promo allocation units, integer, required" },
    agent_audience: { description: "1 if agents can buy from you today, else 0, required" },
  },
  required: ["promo_depth_pct", "stock_units", "agent_audience"],
  exampleQuery: {
    promo_depth_pct: "30",
    stock_units: "120",
    agent_audience: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      promo_depth_pct: { type: "number" },
      stock_units: { type: "number" },
      agent_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["promo_depth_pct", "stock_units", "agent_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    promo_depth_pct: 30,
    stock_units: 120,
    agent_audience: true,
    checks: [
      { check: "stock_coverage", pass: false, note: "only 120 promo units - deal-watching agents buy the moment a promo goes live, and this stock is gone before human customers see it" },
      { check: "margin_survival", pass: false, note: "30% depth cannot survive machine-speed conversion - agents consume deep promos wholesale and the discount becomes pure margin loss" },
      { check: "agent_audience", pass: true, note: "agents can already buy from you - exposure to deal-watching agents (Gemini-style) is a fact to plan for" },
      { check: "depth_calibration", pass: false, note: "deep promo (over 10%) on thin stock - the exact profile deal-watching agents strip first" },
    ],
    verdict: "margin_unsafe_promo",
    money_note: "a 30% discount consumed at machine speed is margin loss without the marketing benefit - deal-watching agents buy the instant a promo goes live and they buy the whole allocation",
    action: "cap the depth at 20% or cap the allocation per buyer identity; never publish an uncapped deep promo where agents can see it",
    headline: "promo exposure: 30% depth, 120 units, agents yes - verdict margin_unsafe_promo",
    formula_note: "news anchor (Google Gemini deal-watching agent, 2026-12-16): the agent watches any product for deals and checks out with Google Pay the moment a promotion goes live, so published promos are now consumed by machines at promo speed, not by the customers they were meant to reward. verdict priority: margin_unsafe_promo (depth > 20), promo_strip_risk (agent audience and stock < 500), agent_safe_promo (rest).",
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
    const depth = num("promo_depth_pct", { min: 0, max: 100 });
    if (!depth.ok) return depth;
    const stock = num("stock_units", { int: true, min: 0, max: 100000000 });
    if (!stock.ok) return stock;
    const agents = num("agent_audience", { int: true, min: 0, max: 1 });
    if (!agents.ok) return agents;
    return { ok: true, value: { promo_depth_pct: depth.n, stock_units: stock.n, agent_audience: agents.n } };
  },
  run(v) {
    return promoExposure(v);
  },
};
