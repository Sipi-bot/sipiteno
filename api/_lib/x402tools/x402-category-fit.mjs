// x402-category-fit: before an agent ships a paid x402 endpoint, position it
// in the Artemis x402 category taxonomy and read the demand share. The Visa x
// Artemis report shows agent_to_agent_services as the largest named category
// by transaction count, while the uncategorized 'other' long tail carries the
// majority of recent volume - and names discovery/aggregation for that tail as
// the ecosystem's gap. One call answers "which verdict fits my call volume":
// head_category / long_tail_opportunity / thin_category. Pure math, no
// network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export const TAXONOMY = [
  "agent_to_agent_services",
  "data_as_a_service",
  "infrastructure_utilities",
  "ai_generated_content",
  "premium_content_paywalls",
  "token_launches_fair_mints",
  "other",
];

export const MARKET_NOTE =
  "by transaction count agent_to_agent_services is the largest named x402 category, while the uncategorized 'other' long tail carries the majority of recent volume (~70% in Mar/Apr 2026) and the report names discovery/aggregation for that tail as the ecosystem's gap. Source: Visa x Artemis, Agentic Payments from the Ground Up, Apr 2026";

export function categoryTier(monthly_calls) {
  if (monthly_calls >= 10000) return "head";
  if (monthly_calls >= 1000) return "mid";
  return "long_tail";
}

export function categoryFit({ category, monthly_calls } = {}) {
  const calls = Number(monthly_calls) || 0;
  const tier = categoryTier(calls);

  let verdict;
  if (calls < 10) verdict = "thin_category";
  else if (category === "other") verdict = "long_tail_opportunity";
  else verdict = "head_category";

  const copy = {
    head_category: {
      money_note: "category fit: a named Artemis category is where catalog discovery already works - agents browsing x402 catalogs can find you by category, so spend the effort on a sharp machine-readable description instead of distribution",
      headline: `head_category: ${category} is a named category with catalog discovery and your ${calls.toLocaleString("en-US")}/month call volume sits in the ${tier} tier - list it and let catalogs do the finding`,
      action: "list in x402 catalogs under this category; keep the description machine-readable and re-run after a quarter to check the volume tier moved up",
    },
    long_tail_opportunity: {
      money_note: "category fit: the 'other' tail carries most of the recent volume but is fragmented - catalogs cannot discover you, so differentiate with a named slug and a machine-readable description agents can match on",
      headline: `long_tail_opportunity: 'other' holds ~70% of recent x402 volume yet is the fragmented tail catalogs miss - your ${calls.toLocaleString("en-US")}/month (${tier} tier) can own a niche if it is named`,
      action: "differentiate: pick a specific named slug for the endpoint, write a machine-readable description with exact params, and publish where the tail's buyers already search",
    },
    thin_category: {
      money_note: "category fit: under 10 calls a month is too little volume to learn anything from the category data - positioning now would be guessing, so build usage first",
      headline: `thin_category: ${calls}/month calls is too low to learn from - no category verdict is meaningful at this volume`,
      action: "ship to a few real callers first; re-run this check once monthly_calls clears 10 so the category signal is real",
    },
  };

  return {
    category,
    monthly_calls: calls,
    tier,
    verdict,
    market_note: MARKET_NOTE,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const categoryFitTool = {
  slug: "x402-category-fit",
  path: "/api/x402/x402-category-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Category Fit",
  tags: ["agent-tools", "x402"],
  description:
    "Position a paid x402 endpoint in the Artemis taxonomy before you ship it. x402-category-fit checks the category against Visa x Artemis demand data - agent_to_agent_services leads named categories, the uncategorized 'other' tail carries ~70% of recent volume - and returns a verdict: head_category, long_tail_opportunity or thin_category. Pure math, no network. $0.002 on Base. Params: category= (required, taxonomy value), monthly_calls= (required, integer >= 0).",
  params: {
    category: { description: "Artemis x402 category, required, one of: agent_to_agent_services, data_as_a_service, infrastructure_utilities, ai_generated_content, premium_content_paywalls, token_launches_fair_mints, other" },
    monthly_calls: { description: "expected calls per month, required, integer >= 0" },
  },
  required: ["category", "monthly_calls"],
  exampleQuery: {
    category: "other",
    monthly_calls: "5000",
  },
  outputSchema: {
    type: "object",
    properties: {
      category: { type: "string" },
      monthly_calls: { type: "number" },
      tier: { type: "string" },
      verdict: { type: "string" },
      market_note: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["category", "monthly_calls", "tier", "verdict", "market_note", "money_note", "headline", "action"],
  },
  outputExample: {
      "category": "other",
      "monthly_calls": 5000,
      "tier": "mid",
      "verdict": "long_tail_opportunity",
      "market_note": "by transaction count agent_to_agent_services is the largest named x402 category, while the uncategorized 'other' long tail carries the majority of recent volume (~70% in Mar/Apr 2026) and the report names discovery/aggregation for that tail as the ecosystem's gap. Source: Visa x Artemis, Agentic Payments from the Ground Up, Apr 2026",
      "money_note": "category fit: the 'other' tail carries most of the recent volume but is fragmented - catalogs cannot discover you, so differentiate with a named slug and a machine-readable description agents can match on",
      "headline": "long_tail_opportunity: 'other' holds ~70% of recent x402 volume yet is the fragmented tail catalogs miss - your 5,000/month (mid tier) can own a niche if it is named",
      "action": "differentiate: pick a specific named slug for the endpoint, write a machine-readable description with exact params, and publish where the tail's buyers already search"
    },
  validate(q) {
    if (q?.category === undefined || String(q.category).trim() === "") return { ok: false, error: "CATEGORY_REQUIRED" };
    const category = String(q.category).trim();
    if (!TAXONOMY.includes(category)) return { ok: false, error: "CATEGORY_INVALID" };
    if (q?.monthly_calls === undefined || String(q.monthly_calls).trim() === "") return { ok: false, error: "MONTHLY_CALLS_REQUIRED" };
    const monthly_calls = Number(q.monthly_calls);
    if (!Number.isInteger(monthly_calls) || monthly_calls < 0) return { ok: false, error: "MONTHLY_CALLS_INVALID (INTEGER >= 0)" };
    return { ok: true, value: { category, monthly_calls } };
  },
  async run(v) {
    return categoryFit(v);
  },
};

export default categoryFitTool;
