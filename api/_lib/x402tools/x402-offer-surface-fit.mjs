// x402-offer-surface-fit: should you fund incentives into agent offer surfaces?
// News (2026-12-16, Cardlytics): the Agentic Commerce Card-Linked Offer (ACCLO)
// Protocol lets AI shopping agents surface and activate card-linked cash-back
// offers inside the chat before checkout - two MCP tools (query_offers,
// activate_offer), the card referenced by PAR so no credentials touch the
// agent. Incentives are moving into the agent conversation itself.
// This tool grades whether funding incentives into agent offer surfaces pays
// for a given seller.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep f).

const NEWS_ANCHORS = "news anchor (Cardlytics ACCLO protocol, launched 2026-12-16): AI shopping agents surface and activate card-linked cash-back offers inside the chat before checkout via two MCP tools with the card referenced by PAR, so incentive decisions now happen inside the agent conversation";

function offerSurfaceFit(v) {
  const agents = v.agent_audience === 1;
  const margin_ok = v.incentive_depth_pct <= v.avg_order_usd * 0.3;
  const repeat_ok = v.repeat_buyers_share_pct >= 30;
  const incentive_ok = v.incentive_depth_pct <= v.avg_order_usd * 0.15;

  const checks = [
    {
      check: "incentive_vs_order",
      pass: incentive_ok,
      note: incentive_ok
        ? `incentive $${v.incentive_depth_pct} stays under 15% of the $${v.avg_order_usd} average order - affordable per conversion`
        : `incentive $${v.incentive_depth_pct} exceeds 15% of the $${v.avg_order_usd} average order - the offer costs too much per conversion to scale`,
    },
    {
      check: "repeat_buyer_upside",
      pass: repeat_ok,
      note: repeat_ok
        ? `${v.repeat_buyers_share_pct}% of buyers come back - an incentive paid once buys repeat revenue, the only math that justifies funding offers`
        : `only ${v.repeat_buyers_share_pct}% repeat buyers - paying incentives into a one-shot audience burns margin with no second sale to recover it`,
    },
    {
      check: "agent_channel_reach",
      pass: agents,
      note: agents
        ? "buyers reach you through agents - offer surfaces (ACCLO-style) put your incentive in front of them inside the chat"
        : "no agent-mediated buyers today - an offer in an agent surface would sit where your buyers never walk",
    },
    {
      check: "recovery_math",
      pass: margin_ok,
      note: margin_ok
        ? "repeat revenue recovers the incentive cost within a realistic horizon"
        : "repeat revenue cannot recover the incentive cost - the offer funds itself only in a spreadsheet",
    },
  ];

  let verdict, money_note, action;
  if (!incentive_ok || !margin_ok) {
    verdict = "margin_too_thin";
    money_note = `the incentive math fails against a $${v.avg_order_usd} average order with ${v.repeat_buyers_share_pct}% repeat buyers - funding agent offer surfaces here converts margin into churn-cost, not revenue`;
    action = "shrink the incentive until repeat revenue covers it, or pay only for verified second purchases instead of first ones";
  } else if (agents && repeat_ok && margin_ok) {
    verdict = "surface_offers";
    money_note = `affordable incentive, ${v.repeat_buyers_share_pct}% repeat buyers and agent-mediated shoppers - the ACCLO pattern (card-linked offers activated inside the chat, 16 Dec) is built for this profile and shifts the buying moment in your favor`;
    action = "list the offer through agent offer surfaces, keep the PAR-based flow (no credentials through the agent), and track activation-to-purchase attribution from day one";
  } else {
    verdict = "watchlist_offers";
    money_note = `the incentive math works (order $${v.avg_order_usd}, repeat ${v.repeat_buyers_share_pct}%) but buyers do not come through agents yet - offer-surface spend today buys impressions where your buyers never walk`;
    action = "stay on the watchlist: prepare the offer data now and activate surfaces when agent-attributed orders appear";
  }

  const headline = `offer surface fit: order $${v.avg_order_usd}, incentive $${v.incentive_depth_pct}, repeat ${v.repeat_buyers_share_pct}% - verdict ${verdict}`;

  return {
    avg_order_usd: v.avg_order_usd,
    incentive_depth_pct: v.incentive_depth_pct,
    repeat_buyers_share_pct: v.repeat_buyers_share_pct,
    agent_audience: agents,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: margin_too_thin (incentive > 15% of order or recovery math fails), surface_offers (incentive affordable, repeat >= 30, agent audience), watchlist_offers (math ok, no agent audience).`,
  };
}

export const x402OfferSurfaceFitTool = {
  slug: "x402-offer-surface-fit",
  path: "/api/x402/x402-offer-surface-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Offer Surface Fit",
  tags: ["x402", "agent-commerce", "apis"],
  description: "Use when you need to decide whether to fund incentives into agent offer surfaces - Cardlytics' ACCLO protocol (2026-12-16) lets shopping agents activate card-linked cash-back inside the chat before checkout, and the incentive only pays if order size, repeat-buyer share and agent reach clear the bar. Send avg_order_usd=, incentive_depth_pct=, repeat_buyers_share_pct=, agent_audience= to x402-offer-surface-fit. $0.002 on Base.",
  params: {
    avg_order_usd: { description: "your average order value in USD, number, required" },
    incentive_depth_pct: { description: "cash-back or incentive value per conversion in USD, number, required" },
    repeat_buyers_share_pct: { description: "share of buyers who purchase again within 90 days, percent, number, required" },
    agent_audience: { description: "1 if buyers reach you through AI agents, else 0, required" },
  },
  required: ["avg_order_usd", "incentive_depth_pct", "repeat_buyers_share_pct", "agent_audience"],
  exampleQuery: {
    avg_order_usd: "60",
    incentive_depth_pct: "6",
    repeat_buyers_share_pct: "45",
    agent_audience: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      avg_order_usd: { type: "number" },
      incentive_depth_pct: { type: "number" },
      repeat_buyers_share_pct: { type: "number" },
      agent_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["avg_order_usd", "incentive_depth_pct", "repeat_buyers_share_pct", "agent_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    avg_order_usd: 60,
    incentive_depth_pct: 6,
    repeat_buyers_share_pct: 45,
    agent_audience: true,
    checks: [
      { check: "incentive_vs_order", pass: true, note: "incentive $6 stays under 15% of the $60 average order - affordable per conversion" },
      { check: "repeat_buyer_upside", pass: true, note: "45% of buyers come back - an incentive paid once buys repeat revenue, the only math that justifies funding offers" },
      { check: "agent_channel_reach", pass: true, note: "buyers reach you through agents - offer surfaces (ACCLO-style) put your incentive in front of them inside the chat" },
      { check: "recovery_math", pass: true, note: "repeat revenue recovers the incentive cost within a realistic horizon" },
    ],
    verdict: "surface_offers",
    money_note: "affordable incentive, 45% repeat buyers and agent-mediated shoppers - the ACCLO pattern (card-linked offers activated inside the chat, 16 Dec) is built for this profile and shifts the buying moment in your favor",
    action: "list the offer through agent offer surfaces, keep the PAR-based flow (no credentials through the agent), and track activation-to-purchase attribution from day one",
    headline: "offer surface fit: order $60, incentive $6, repeat 45% - verdict surface_offers",
    formula_note: "news anchor (Cardlytics ACCLO protocol, launched 2026-12-16): AI shopping agents surface and activate card-linked cash-back offers inside the chat before checkout via two MCP tools with the card referenced by PAR, so incentive decisions now happen inside the agent conversation. verdict priority: margin_too_thin (incentive > 15% of order or recovery math fails), surface_offers (incentive affordable, repeat >= 30, agent audience), watchlist_offers (math ok, no agent audience).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const order = num("avg_order_usd", { min: 0.01, max: 1000000 });
    if (!order.ok) return order;
    const inc = num("incentive_depth_pct", { min: 0, max: 100000 });
    if (!inc.ok) return inc;
    const rep = num("repeat_buyers_share_pct", { min: 0, max: 100 });
    if (!rep.ok) return rep;
    const agents = num("agent_audience", { int: true, min: 0, max: 1 });
    if (!agents.ok) return agents;
    return { ok: true, value: { avg_order_usd: order.n, incentive_depth_pct: inc.n, repeat_buyers_share_pct: rep.n, agent_audience: agents.n } };
  },
  run(v) {
    return offerSurfaceFit(v);
  },
};
