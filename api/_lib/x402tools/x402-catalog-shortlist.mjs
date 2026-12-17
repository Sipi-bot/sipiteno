// x402-catalog-shortlist: which x402 catalogs will actually accept your
// listing, in what order, and what blocks the rest? A measured audit of 22
// facilitator/catalog domains (hum.pub, 2026-12-15) tried to list 46 paid
// endpoints everywhere and found: 4 accept self-registration (PayAI,
// UltravioletaDAO, Dexter/OpenDexter, Questflow), Coinbase CDP Bazaar
// needs an account key (HTTP 401), Heurist is read-only and feed-fed
// (405 on every POST), 402104 is down (502), the rest publish no
// registration route at all. The CDP catalog is settle-driven: it lists an
// endpoint only after a facilitator processes a payment for it (Tanod,
// 2026-12-17). This tool turns your endpoint's state into a ranked,
// no-spend submission plan. Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep.

const FREE_SELF_REG = ["payai", "ultravioleta_dao", "dexter_opendexter", "questflow"];

function catalogShortlist(v) {
  const use_when_ok = v.use_when_present === 1;
  const desc_ok = use_when_ok && v.description_len <= 500;
  const settled = v.settled_ever === 1;
  const mcp_ok = v.has_mcp === 1;
  const price_ok = v.price_usd > 0 && v.price_usd <= 0.1;

  const checks = [
    {
      check: "free_self_registration_open",
      pass: true,
      note: `4 catalogs accepted all 46 test endpoints via self-registration (audit 2026-12-15): ${FREE_SELF_REG.join(", ")} - zero cost, submit today`,
    },
    {
      check: "cdp_bazaar_settle_driven",
      pass: settled,
      note: settled
        ? "at least one payment has settled through a facilitator, so the settle-driven Coinbase catalog can pick the endpoint up (submit via the CDP console key path)"
        : "no settlement ever processed - the Coinbase catalog lists endpoints only after a facilitator-processed payment, so CDP is blocked until the first real payment moves",
    },
    {
      check: "description_use_when_and_500",
      pass: desc_ok,
      note: desc_ok
        ? "description opens with a Use-when sentence and is within the 500-character CDP limit - catalog ranking and client selection both read it"
        : use_when_ok
          ? `description is ${v.description_len} characters, over the 500-character CDP limit - trim trailing sentences before submitting`
          : "description has no Use-when sentence - 82.9% of Bazaar listings lack one and clients select on it; write 'Use when <agent situation>.' as the first sentence",
    },
    {
      check: "read_only_catalogs_no_submit",
      pass: true,
      note: "Heurist answers 405 on every POST (read-only, feed-fed) and 402104 is down (502) - do not waste submissions there; they ingest from other sources",
    },
    {
      check: "mcp_tools_surface",
      pass: mcp_ok,
      note: mcp_ok
        ? "an MCP tools/list surface exists, so agents that find you through MCP can route to the paid endpoint"
        : "no MCP tools/list surface - agents increasingly find sellers through MCP; publish one, it is the discovery layer the paid endpoint needs",
    },
    {
      check: "price_band_for_directories",
      pass: price_ok,
      note: price_ok
        ? `price $${v.price_usd} is in the band directories and buyers default to (Bazaar median $0.005, 67.9% of priced listings under $0.01)`
        : `price $${v.price_usd} is outside the micro-call band - directories sort cheap-first and the $1 default client cap blocks anything over $1`,
    },
  ];

  const plan = [];
  plan.push({ step: 1, catalog: FREE_SELF_REG.join(" + "), status: "submit_now", note: "free self-registration, accepted all 46 audited endpoints" });
  if (settled) {
    plan.push({ step: 2, catalog: "coinbase_cdp_bazaar", status: "submit_now", note: "a settlement exists, the settle-driven catalog can index the endpoint via the CDP console key" });
  } else {
    plan.push({ step: 2, catalog: "coinbase_cdp_bazaar", status: "blocked_until_first_settlement", note: "settle-driven: land one facilitator-processed payment, then submit" });
  }
  plan.push({ step: 3, catalog: "heurist_and_feed_fed", status: "no_action", note: "read-only ingest (405 on POST) - they pick listings up from other sources" });
  plan.push({ step: 4, catalog: "own_mcp_tools_list", status: mcp_ok ? "done" : "build_next", note: "MCP is the agent discovery layer; the paid endpoint must appear in tools/list with checkout terms" });

  let verdict, money_note, action;
  if (!settled && v.catalog_listings === 0) {
    verdict = "invisible_until_first_sale";
    money_note = "no catalog listings and no settlement ever - the biggest catalog is settle-driven and the four free ones are the only open doors, so this endpoint is currently undiscoverable by agents";
    action = "submit to the four free self-registration catalogs today, then get one real settled payment to unlock the Coinbase catalog (no self-buys - a probe wallet settlement is not a sale and does not build demand)";
  } else if (!desc_ok) {
    verdict = "listed_but_losing_selection";
    money_note = `endpoint is listed but the description ${use_when_ok ? "exceeds the 500-character limit" : "lacks a Use-when sentence"} - 82.9% of Bazaar listings fail this and clients that select tools read descriptions first`;
    action = "rewrite the first sentence as 'Use when <agent situation>.' from the route's own job and keep the whole description at or under 500 characters, then resubmit the updated listing";
  } else if (settled && mcp_ok) {
    verdict = "fully_distributed";
    money_note = "free catalogs + a settlement (CDP-eligible) + an MCP tools surface is the full no-spend distribution stack; the remaining lever is keeping a settlement inside every 30-day catalog window";
    action = "maintain: one settlement per 30 days per listing, refresh the Use-when description when the job changes, and watch the free catalogs for policy changes";
  } else {
    verdict = "partial_distribution";
    money_note = `${settled ? "CDP-eligible" : "not yet CDP-eligible (no settlement)"} and ${mcp_ok ? "MCP surface present" : "no MCP surface"} - distribution is real but incomplete`;
    action = settled ? "publish an MCP tools/list surface with checkout cross-links, then keep the 30-day settlement cadence" : "complete the MCP surface and land one real settled payment to unlock the settle-driven catalog";
  }

  const headline = `Catalog shortlist: ${v.catalog_listings} listings, settled ${settled ? "yes" : "no"}, description ${desc_ok ? "ok" : "needs fix"} - verdict ${verdict}`;

  return {
    catalog_listings: v.catalog_listings,
    free_self_registration_catalogs: FREE_SELF_REG,
    cdp_bazaar_eligible: settled,
    submission_plan: plan,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "evidence: hum.pub measured audit 2026-12-15 (22 facilitator/catalog domains probed with 46 endpoints: 4 accept self-registration - payai, ultravioleta_dao, dexter/opendexter, questflow; CDP Bazaar 401 account-key; Heurist 405 read-only; 402104 down 502; others no registration route); Coinbase catalog is settle-driven, lists endpoints only after a facilitator-processed payment (Tanod 2026-12-17); description benchmarks: 82.9% of Bazaar listings lack a Use-when sentence, CDP limit 500 characters; verdict priority: invisible_until_first_sale (no listings and no settlement), listed_but_losing_selection (description fails), partial_distribution, fully_distributed.",
  };
}

export const x402CatalogShortlistTool = {
  slug: "x402-catalog-shortlist",
  path: "/api/x402/x402-catalog-shortlist",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Catalog Shortlist",
  tags: ["x402", "distribution", "apis"],
  description: "Use when you need to know which x402 catalogs will actually accept your listing - a measured audit of 22 facilitator domains found only 4 accept self-registration (PayAI, UltravioletaDAO, Dexter, Questflow), the Coinbase catalog is settle-driven and read-only ones waste submissions. Send catalog_listings=, settled_ever=, use_when_present=, description_len=, price_usd=, has_mcp= and get a ranked no-spend submission plan. $0.003 on Base.",
  params: {
    catalog_listings: { description: "how many agent catalogs currently list this endpoint, integer, required" },
    settled_ever: { description: "1 if at least one facilitator-processed payment ever settled, else 0, required" },
    use_when_present: { description: "1 if the description opens with a Use-when sentence, else 0, required" },
    description_len: { description: "description length in characters, integer, required" },
    price_usd: { description: "price per call in USD, number, required" },
    has_mcp: { description: "1 if an MCP tools/list surface exists for this endpoint, else 0, required" },
  },
  required: ["catalog_listings", "settled_ever", "use_when_present", "description_len", "price_usd", "has_mcp"],
  exampleQuery: {
    catalog_listings: "0",
    settled_ever: "0",
    use_when_present: "0",
    description_len: "620",
    price_usd: "0.004",
    has_mcp: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      catalog_listings: { type: "number" },
      free_self_registration_catalogs: { type: "array", items: { type: "string" } },
      cdp_bazaar_eligible: { type: "boolean" },
      submission_plan: { type: "array", items: { type: "object" } },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["catalog_listings", "free_self_registration_catalogs", "cdp_bazaar_eligible", "submission_plan", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    catalog_listings: 0,
    free_self_registration_catalogs: ["payai", "ultravioleta_dao", "dexter_opendexter", "questflow"],
    cdp_bazaar_eligible: false,
    submission_plan: [
      { step: 1, catalog: "payai + ultravioleta_dao + dexter_opendexter + questflow", status: "submit_now", note: "free self-registration, accepted all 46 audited endpoints" },
      { step: 2, catalog: "coinbase_cdp_bazaar", status: "blocked_until_first_settlement", note: "settle-driven: land one facilitator-processed payment, then submit" },
      { step: 3, catalog: "heurist_and_feed_fed", status: "no_action", note: "read-only ingest (405 on POST) - they pick listings up from other sources" },
      { step: 4, catalog: "own_mcp_tools_list", status: "done", note: "MCP is the agent discovery layer; the paid endpoint must appear in tools/list with checkout terms" },
    ],
    checks: [
      { check: "free_self_registration_open", pass: true, note: "4 catalogs accepted all 46 test endpoints via self-registration (audit 2026-12-15): payai, ultravioleta_dao, dexter_opendexter, questflow - zero cost, submit today" },
      { check: "cdp_bazaar_settle_driven", pass: false, note: "no settlement ever processed - the Coinbase catalog lists endpoints only after a facilitator-processed payment, so CDP is blocked until the first real payment moves" },
      { check: "description_use_when_and_500", pass: false, note: "description has no Use-when sentence - 82.9% of Bazaar listings lack one and clients select on it; write 'Use when <agent situation>.' as the first sentence" },
      { check: "read_only_catalogs_no_submit", pass: true, note: "Heurist answers 405 on every POST (read-only, feed-fed) and 402104 is down (502) - do not waste submissions there; they ingest from other sources" },
      { check: "mcp_tools_surface", pass: true, note: "an MCP tools/list surface exists, so agents that find you through MCP can route to the paid endpoint" },
      { check: "price_band_for_directories", pass: true, note: "price $0.004 is in the band directories and buyers default to (Bazaar median $0.005, 67.9% of priced listings under $0.01)" },
    ],
    verdict: "invisible_until_first_sale",
    money_note: "no catalog listings and no settlement ever - the biggest catalog is settle-driven and the four free ones are the only open doors, so this endpoint is currently undiscoverable by agents",
    action: "submit to the four free self-registration catalogs today, then get one real settled payment to unlock the Coinbase catalog (no self-buys - a probe wallet settlement is not a sale and does not build demand)",
    headline: "Catalog shortlist: 0 listings, settled no, description needs fix - verdict invisible_until_first_sale",
    formula_note:
      "evidence: hum.pub measured audit 2026-12-15 (22 facilitator/catalog domains probed with 46 endpoints: 4 accept self-registration - payai, ultravioleta_dao, dexter/opendexter, questflow; CDP Bazaar 401 account-key; Heurist 405 read-only; 402104 down 502; others no registration route); Coinbase catalog is settle-driven, lists endpoints only after a facilitator-processed payment (Tanod 2026-12-17); description benchmarks: 82.9% of Bazaar listings lack a Use-when sentence, CDP limit 500 characters; verdict priority: invisible_until_first_sale (no listings and no settlement), listed_but_losing_selection (description fails), partial_distribution, fully_distributed.",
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
    const listings = num("catalog_listings", { int: true, min: 0, max: 200 });
    if (!listings.ok) return listings;
    const settled = num("settled_ever", { int: true, min: 0, max: 1 });
    if (!settled.ok) return settled;
    const uw = num("use_when_present", { int: true, min: 0, max: 1 });
    if (!uw.ok) return uw;
    const dlen = num("description_len", { int: true, min: 0, max: 10000 });
    if (!dlen.ok) return dlen;
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const mcp = num("has_mcp", { int: true, min: 0, max: 1 });
    if (!mcp.ok) return mcp;
    return { ok: true, value: { catalog_listings: listings.n, settled_ever: settled.n, use_when_present: uw.n, description_len: dlen.n, price_usd: price.n, has_mcp: mcp.n } };
  },
  run(v) {
    return catalogShortlist(v);
  },
};
