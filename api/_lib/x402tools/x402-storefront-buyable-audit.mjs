// x402-storefront-buyable-audit: can AI shopping agents actually buy from your storefront?
// News (2026-12-17, CloudWalk JIM.com): tens of thousands of small US businesses across
// all 50 states now accept orders directly from AI shopping agents on JIM.com - every
// storefront is open to AI discovery BY DEFAULT, publishing structured business data,
// an llms.txt machine-readable guide and live product/price catalogs in Markdown and
// JSON, so agents read availability and prices instead of scraping pages. A live flower
// purchase in San Francisco used Visa Intelligent Commerce tokenized credentials.
// Large retailers hire engineers to become AI-ready; one-person shops cannot. The
// default is flipping: if your storefront does not publish machine-readable data and
// does not allow AI crawlers, agents cannot see you, and the shops that do will take
// the order instead.
// This tool grades storefront AI-buyability in four checks.
// Deterministic, offline, no network.
// News -> product lane from the 18 Dec 2026 agentic-economy sweep (sweep h).

const NEWS_ANCHORS = "news anchor (CloudWalk JIM.com, 2026-12-17): tens of thousands of small US shops accept orders from AI shopping agents because every JIM.com storefront publishes llms.txt, structured business data and live product and price catalogs in Markdown and JSON by default - agents read availability and prices instead of scraping; a live flower purchase ran on Visa Intelligent Commerce tokenized credentials";

function storefrontBuyableAudit(v) {
  const llms = Number(v.has_llms_txt) === 1;  // coerce: raw exampleQuery strings must match the router path
  const jsonCat = Number(v.has_json_catalog) === 1;  // coerce: raw exampleQuery strings must match the router path
  const structured = Number(v.has_structured_business_data) === 1;  // coerce: raw exampleQuery strings must match the router path
  const bots = Number(v.allows_ai_bots) === 1;  // coerce: raw exampleQuery strings must match the router path

  const checks = [
    {
      check: "machine_discovery",
      pass: llms,
      note: llms
        ? "llms.txt present - agents can discover what the store sells without guessing at page structure"
        : "no llms.txt - agents must scrape HTML pages and guess what you sell; JIM-style storefronts publish it by default",
    },
    {
      check: "machine_catalog",
      pass: jsonCat,
      note: jsonCat
        ? "JSON product and price catalog present - agents check availability and price directly and complete checkout on your site"
        : "no JSON price catalog - an agent cannot quote your prices without scraping, which most shopping agents refuse or misread",
    },
    {
      check: "structured_business_data",
      pass: structured,
      note: structured
        ? "structured business data present - the store is a first-class entry in agent directories and answer engines"
        : "no structured business data - the shop is invisible to agent directories and AI answer engines that list sellers",
    },
    {
      check: "crawler_access",
      pass: bots,
      note: bots
        ? "robots.txt allows AI bots - shopping agents can legally fetch your catalog"
        : "robots.txt blocks AI bots - shopping agents are explicitly told to stay away, so the store loses every agent-initiated order",
    },
  ];

  const passed = [llms, jsonCat, structured, bots].filter(Boolean).length;

  let verdict, money_note, action;
  if (passed === 4) {
    verdict = "agent_buyable";
    money_note = "all four signals live - agents can discover, quote and buy from this storefront the same way they buy from JIM.com shops, which took agent orders across all 50 US states without a tech team";
    action = "keep catalog freshness automated (prices change, agents quote stale prices and lose trust) and list the store in agent directories and answer engines";
  } else if (passed >= 2) {
    verdict = "partially_buyable";
    money_note = `${passed} of 4 signals live - agents may find the store but cannot reliably quote or order from it; every missing signal is an order that goes to a JIM-style default-open competitor instead`;
    action = "close the failing checks in order: llms.txt, then JSON price catalog, then structured business data, then robots.txt AI-bot rules - each is a one-file change";
  } else {
    verdict = "agent_invisible";
    money_note = `${passed} of 4 signals live - shopping agents effectively cannot see this store; the market is moving to default-open storefronts (2.6M agent tasks on JIM.com in nine months) and an invisible store gets zero agent orders`;
    action = "publish llms.txt, a JSON product and price catalog, structured business data and AI-bot-allowing robots.txt this week - a one-person shop can do all four without hiring engineers";
  }

  const headline = `storefront buyability: ${passed}/4 machine signals - verdict ${verdict}`;

  return {
    has_llms_txt: llms,
    has_json_catalog: jsonCat,
    has_structured_business_data: structured,
    allows_ai_bots: bots,
    signals_passed: passed,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: agent_buyable (4/4), partially_buyable (2-3/4), agent_invisible (0-1/4).`,
  };
}

export const x402StorefrontBuyableAuditTool = {
  slug: "x402-storefront-buyable-audit",
  path: "/api/x402/x402-storefront-buyable-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Storefront Buyable Audit",
  tags: ["x402", "commerce", "storefronts"],
  description: "Use when you need to grade whether AI shopping agents can discover and buy from a storefront - CloudWalk JIM.com (17 Dec) opened tens of thousands of small US shops to agent orders by publishing llms.txt, structured business data and JSON price catalogs by default, so missing signals mean agent orders go elsewhere. Send has_llms_txt=, has_json_catalog=, has_structured_business_data=, allows_ai_bots= to x402-storefront-buyable-audit. $0.002 on Base.",
  params: {
    has_llms_txt: { description: "1 if the storefront publishes llms.txt, else 0, required" },
    has_json_catalog: { description: "1 if a live JSON product and price catalog exists, else 0, required" },
    has_structured_business_data: { description: "1 if structured business data is published, else 0, required" },
    allows_ai_bots: { description: "1 if robots.txt allows AI shopping crawlers, else 0, required" },
  },
  required: ["has_llms_txt", "has_json_catalog", "has_structured_business_data", "allows_ai_bots"],
  exampleQuery: {
    has_llms_txt: "0",
    has_json_catalog: "0",
    has_structured_business_data: "1",
    allows_ai_bots: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      has_llms_txt: { type: "boolean" },
      has_json_catalog: { type: "boolean" },
      has_structured_business_data: { type: "boolean" },
      allows_ai_bots: { type: "boolean" },
      signals_passed: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["has_llms_txt", "has_json_catalog", "has_structured_business_data", "allows_ai_bots", "signals_passed", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    has_llms_txt: false,
    has_json_catalog: false,
    has_structured_business_data: true,
    allows_ai_bots: false,
    signals_passed: 1,
    checks: [
      { check: "machine_discovery", pass: false, note: "no llms.txt - agents must scrape HTML pages and guess what you sell; JIM-style storefronts publish it by default" },
      { check: "machine_catalog", pass: false, note: "no JSON price catalog - an agent cannot quote your prices without scraping, which most shopping agents refuse or misread" },
      { check: "structured_business_data", pass: true, note: "structured business data present - the store is a first-class entry in agent directories and answer engines" },
      { check: "crawler_access", pass: false, note: "robots.txt blocks AI bots - shopping agents are explicitly told to stay away, so the store loses every agent-initiated order" },
    ],
    verdict: "agent_invisible",
    money_note: "1 of 4 signals live - shopping agents effectively cannot see this store; the market is moving to default-open storefronts (2.6M agent tasks on JIM.com in nine months) and an invisible store gets zero agent orders",
    action: "publish llms.txt, a JSON product and price catalog, structured business data and AI-bot-allowing robots.txt this week - a one-person shop can do all four without hiring engineers",
    headline: "storefront buyability: 1/4 machine signals - verdict agent_invisible",
    formula_note: "news anchor (CloudWalk JIM.com, 2026-12-17): tens of thousands of small US shops accept orders from AI shopping agents because every JIM.com storefront publishes llms.txt, structured business data and live product and price catalogs in Markdown and JSON by default - agents read availability and prices instead of scraping; a live flower purchase ran on Visa Intelligent Commerce tokenized credentials. verdict priority: agent_buyable (4/4), partially_buyable (2-3/4), agent_invisible (0-1/4).",
  },
  validate(q) {
    const flag = (k) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as 1 or 0` };
      if (!Number.isInteger(n) || n < 0 || n > 1) return { ok: false, error: `bad_${k}`, hint: `${k} must be 1 or 0` };
      return { ok: true, n };
    };
    const a = flag("has_llms_txt");
    if (!a.ok) return a;
    const b = flag("has_json_catalog");
    if (!b.ok) return b;
    const c = flag("has_structured_business_data");
    if (!c.ok) return c;
    const d = flag("allows_ai_bots");
    if (!d.ok) return d;
    return { ok: true, value: { has_llms_txt: a.n, has_json_catalog: b.n, has_structured_business_data: c.n, allows_ai_bots: d.n } };
  },
  run(v) {
    return storefrontBuyableAudit(v);
  },
};
