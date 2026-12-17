// x402-chat-commerce-fit: sell through a chat-agent commerce channel or keep the direct store?
// News (2026-12-16, Kakao): Kanana Business Connect launched - businesses link
// their KakaoTalk channel and online store, an AI agent handles consultations,
// recommendations and orders in the chat, payments are agent-initiated but
// user-approved (KakaoPay settles, biometrics supported). 14 partners across
// 20+ brand channels on day one, built on the Universal Commerce Protocol;
// merchants keep control of listings, order records and customer data.
// This tool grades whether a chat-agent commerce channel pays for a seller.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep f).

const NEWS_ANCHORS = "news anchor (Kakao Kanana Business Connect, launched 2026-12-16): businesses link a KakaoTalk channel and online store, an AI agent handles consultations, recommendations and orders in chat with user-approved payments settled by KakaoPay, built on the Universal Commerce Protocol with 14 partners across 20+ brand channels on day one";

function chatCommerceFit(v) {
  const chat_audience = v.audience_on_chat === 1;
  const catalog = v.catalog_data_ready === 1;
  const support = v.support_capacity === 1;
  const order_ok = v.avg_order_usd >= 15;

  const checks = [
    {
      check: "chat_audience",
      pass: chat_audience,
      note: chat_audience
        ? "your audience lives on the chat platform - the channel Kanana-style agents sell into"
        : "your audience is not on the chat platform - a chat storefront would sell to nobody",
    },
    {
      check: "catalog_data_ready",
      pass: catalog,
      note: catalog
        ? "product data is structured and agent-readable - the agent can search, recommend and order from your catalog in real time"
        : "product data is not structured for agents - a chat agent cannot recommend or order what it cannot read",
    },
    {
      check: "conversational_support",
      pass: support,
      note: support
        ? "you can handle conversational inquiries and returns that arrive inside the chat"
        : "no conversational support capacity - chat commerce raises the inquiry load and unanswered chats kill conversion",
    },
    {
      check: "order_value_supports_fees",
      pass: order_ok,
      note: order_ok
        ? `average order $${v.avg_order_usd} covers chat-channel payment and settlement fees`
        : `average order $${v.avg_order_usd} is too small to cover chat-channel payment and settlement fees`,
    },
  ];

  let verdict, money_note, action;
  if (!chat_audience) {
    verdict = "direct_store_first";
    money_note = `no chat-platform audience - the Kanana model sells to people already inside the channel, and building one from zero costs more than any chat agent earns for you`;
    action = "grow the direct channel and the chat audience first; revisit chat commerce once the platform audience exists";
  } else if (!catalog || !support || !order_ok) {
    verdict = "prepare_then_launch";
    money_note = `the audience exists but ${!catalog ? "product data is not agent-readable" : !support ? "conversational support capacity is missing" : "the order value cannot carry channel fees"} - launching now converts a channel opportunity into support debt`;
    action = "structure the catalog for agent search, staff conversational support, and confirm unit economics before linking the store";
  } else {
    verdict = "launch_chat_channel";
    money_note = `chat audience, agent-readable catalog, support capacity and $${v.avg_order_usd} orders - the profile Kanana Business Connect (16 Dec) is built for: the agent sells while you keep listings, order records and customer data`;
    action = "link the store to the chat channel with agent-initiated, user-approved payments, and measure chat-attributed orders against the direct-store baseline weekly";
  }

  const headline = `chat commerce fit: audience ${chat_audience ? "yes" : "no"}, catalog ${catalog ? "ready" : "no"}, order $${v.avg_order_usd} - verdict ${verdict}`;

  return {
    audience_on_chat: chat_audience,
    catalog_data_ready: catalog,
    support_capacity: support,
    avg_order_usd: v.avg_order_usd,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: direct_store_first (no chat audience), prepare_then_launch (audience exists, catalog or support or order value missing), launch_chat_channel (all four pass).`,
  };
}

export const x402ChatCommerceFitTool = {
  slug: "x402-chat-commerce-fit",
  path: "/api/x402/x402-chat-commerce-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Chat Commerce Fit",
  tags: ["x402", "agent-commerce", "apis"],
  description: "Use when you need to decide whether to sell through a chat-agent commerce channel - Kakao's Kanana Business Connect (16 Dec) links a chat channel and online store so an AI agent consults, orders and settles with user-approved payments, and the channel only pays if audience, catalog data, support and order value clear the bar. Send audience_on_chat=, catalog_data_ready=, support_capacity=, avg_order_usd= to x402-chat-commerce-fit. $0.002 on Base.",
  params: {
    audience_on_chat: { description: "1 if your buyers are on the chat platform, else 0, required" },
    catalog_data_ready: { description: "1 if product data is structured and agent-readable, else 0, required" },
    support_capacity: { description: "1 if you can handle conversational inquiries, else 0, required" },
    avg_order_usd: { description: "your average order value in USD, number, required" },
  },
  required: ["audience_on_chat", "catalog_data_ready", "support_capacity", "avg_order_usd"],
  exampleQuery: {
    audience_on_chat: "1",
    catalog_data_ready: "1",
    support_capacity: "1",
    avg_order_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      audience_on_chat: { type: "boolean" },
      catalog_data_ready: { type: "boolean" },
      support_capacity: { type: "boolean" },
      avg_order_usd: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["audience_on_chat", "catalog_data_ready", "support_capacity", "avg_order_usd", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    audience_on_chat: true,
    catalog_data_ready: true,
    support_capacity: true,
    avg_order_usd: 35,
    checks: [
      { check: "chat_audience", pass: true, note: "your audience lives on the chat platform - the channel Kanana-style agents sell into" },
      { check: "catalog_data_ready", pass: true, note: "product data is structured and agent-readable - the agent can search, recommend and order from your catalog in real time" },
      { check: "conversational_support", pass: true, note: "you can handle conversational inquiries and returns that arrive inside the chat" },
      { check: "order_value_supports_fees", pass: true, note: "average order $35 covers chat-channel payment and settlement fees" },
    ],
    verdict: "launch_chat_channel",
    money_note: "chat audience, agent-readable catalog, support capacity and $35 orders - the profile Kanana Business Connect (16 Dec) is built for: the agent sells while you keep listings, order records and customer data",
    action: "link the store to the chat channel with agent-initiated, user-approved payments, and measure chat-attributed orders against the direct-store baseline weekly",
    headline: "chat commerce fit: audience yes, catalog ready, order $35 - verdict launch_chat_channel",
    formula_note: "news anchor (Kakao Kanana Business Connect, launched 2026-12-16): businesses link a KakaoTalk channel and online store, an AI agent handles consultations, recommendations and orders in chat with user-approved payments settled by KakaoPay, built on the Universal Commerce Protocol with 14 partners across 20+ brand channels on day one. verdict priority: direct_store_first (no chat audience), prepare_then_launch (audience exists, catalog or support or order value missing), launch_chat_channel (all four pass).",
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
    const aud = num("audience_on_chat", { int: true, min: 0, max: 1 });
    if (!aud.ok) return aud;
    const cat = num("catalog_data_ready", { int: true, min: 0, max: 1 });
    if (!cat.ok) return cat;
    const sup = num("support_capacity", { int: true, min: 0, max: 1 });
    if (!sup.ok) return sup;
    const order = num("avg_order_usd", { min: 0.01, max: 1000000 });
    if (!order.ok) return order;
    return { ok: true, value: { audience_on_chat: aud.n, catalog_data_ready: cat.n, support_capacity: sup.n, avg_order_usd: order.n } };
  },
  run(v) {
    return chatCommerceFit(v);
  },
};
