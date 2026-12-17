// x402-settlement-survival: does your listing survive the catalog's
// settlement-based cull? The Coinbase catalog drops endpoints that go 30
// days without a settlement (Tanod State of the x402 Bazaar, snapshot
// 2026-12-17: 53,057 listings, churn +1,860/-720 in one day, median 30-day
// paying wallets per listing = 1, only 3.48% of listings have >=5 unique
// payers). A listing that never settles is invisible forever and gets
// removed; one that settles occasionally compounds into repeat buyers.
// This tool grades survival risk from settlement recency, payer count and
// price band, and returns the exact next action. Deterministic, offline,
// no network. News -> product lane from the 17 Dec 2026 sweep.
// News anchors: tanod.dev/learn/state-of-x402-bazaar.html (2026-12-17).

const CULL_DAYS = 30;
const AT_RISK_DAYS = 20;
const WATCH_DAYS = 7;
const MEDIAN_PRICE_USD = 0.005;
const P90_PRICE_USD = 0.031;

function settlementSurvival(v) {
  const culled = v.days_since_last_settlement >= CULL_DAYS;
  const at_risk = !culled && v.days_since_last_settlement >= AT_RISK_DAYS;
  const watch = !culled && !at_risk && v.days_since_last_settlement >= WATCH_DAYS;
  const payers_thin = v.distinct_payers_30d < 2;
  const price_hard = v.price_usd > P90_PRICE_USD;
  const new_churn_window = v.listing_age_days <= 7;

  const checks = [
    {
      check: "catalog_30d_no_settlement_cull",
      pass: !culled,
      note: culled
        ? `${v.days_since_last_settlement} days since the last settlement - the Coinbase catalog drops endpoints after 30 days without one, so this listing is being removed from discovery right now`
        : `${v.days_since_last_settlement} days since the last settlement - inside the 30-day catalog survival window (${CULL_DAYS - v.days_since_last_settlement} days of runway left)`,
    },
    {
      check: "payer_base_repeat_buyers",
      pass: !payers_thin,
      note: payers_thin
        ? `${v.distinct_payers_30d} distinct payers in 30 days - the Bazaar median is 1 and only 3.48% of 53,512 listings reached 5+ payers; one-time buyers do not keep a listing alive`
        : `${v.distinct_payers_30d} distinct payers in 30 days - above the Bazaar median of 1, this listing has real repeat demand`,
    },
    {
      check: "price_band_discoverability",
      pass: !price_hard,
      note: price_hard
        ? `price $${v.price_usd} is above the Bazaar 90th percentile ($${P90_PRICE_USD}); 67.9% of priced listings cost under $0.01 and buyers filter cheap first`
        : `price $${v.price_usd} sits in a discoverable band (median $${MEDIAN_PRICE_USD}, 90th percentile $${P90_PRICE_USD})`,
    },
    {
      check: "new_listing_churn_window",
      pass: !new_churn_window || v.days_since_last_settlement === 0,
      note: new_churn_window
        ? `listing is ${v.listing_age_days} days old - the catalog removes ~720 listings a day and fresh listings with zero settlements are the first to go; land one settled payment this week`
        : "listing is past the highest-churn new-listing window",
    },
    {
      check: "settlement_recency_watch",
      pass: !watch || !payers_thin,
      note: watch
        ? `${v.days_since_last_settlement} days without settlement is in the watch band (7-19 days) - one promotion action this week resets the clock`
        : "settlement recency is healthy",
    },
  ];

  let verdict, money_note, action;
  if (culled) {
    verdict = "drop_imminent";
    money_note = `${v.days_since_last_settlement} days without a settlement means the catalog cull (30-day no-settlement rule) is removing this endpoint from discovery - every agent-facing surface is about to show a dead listing`;
    action = "ship the smallest sellable call today and land one settled payment through it (a facilitator-processed payment re-registers the endpoint in the catalog), or delist and re-list once the endpoint actually sells";
  } else if (at_risk) {
    verdict = "at_risk";
    money_note = `${v.days_since_last_settlement} days since the last settlement leaves ${CULL_DAYS - v.days_since_last_settlement} days before the catalog cull - with ${v.distinct_payers_30d} payers there is no organic demand buying time`;
    action = "trigger one real payment this week: a self-buy is banned by revenue rules, so push the endpoint into one more catalog or MCP tools/list and get a genuine buyer, then keep a settlement inside every 30-day window";
  } else if (payers_thin && v.listing_age_days > 30) {
    verdict = "thin_demand";
    money_note = `surviving the cull is not the same as selling: ${v.distinct_payers_30d} distinct payers in 30 days matches the Bazaar median of 1, and only 3.48% of listings ever reach 5+ payers`;
    action = "treat survival as maintenance and chase repeat buyers: publish a Use-when-first description, list on the free self-registration catalogs, keep price at or under the $0.01 band, and ask paying agents for a second use case";
  } else {
    verdict = "healthy";
    money_note = `settlement ${v.days_since_last_settlement} days ago with ${v.distinct_payers_30d} distinct payers keeps the listing inside the 30-day catalog window with real demand`;
    action = "keep the settlement cadence under 30 days and grow the payer count toward the 5-payer tier that only 3.48% of listings reach";
  }

  const headline = `Settlement survival: last settled ${v.days_since_last_settlement}d ago (cull at ${CULL_DAYS}), ${v.distinct_payers_30d} payers 30d, $${v.price_usd} price - verdict ${verdict}`;

  return {
    days_since_last_settlement: v.days_since_last_settlement,
    catalog_cull_days: CULL_DAYS,
    runway_days: Math.max(0, CULL_DAYS - v.days_since_last_settlement),
    distinct_payers_30d: v.distinct_payers_30d,
    price_usd: v.price_usd,
    payers_thin,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "catalog cull: the Coinbase catalog drops endpoints 30 days without a settlement (Tanod 2026-12-17 snapshot: 53,057 listings, +1,860/-720 in one day); verdict priority: drop_imminent (>=30d), at_risk (>=20d), thin_demand (payers<2 and age>30d), healthy; payer benchmark: Bazaar median 30-day payers = 1, 3.48% of 53,512 listings have >=5 payers (Onchain Agent Intel 2026-12-17); price benchmark: median $0.005, 67.9% under $0.01, 90th percentile $0.031.",
  };
}

export const x402SettlementSurvivalTool = {
  slug: "x402-settlement-survival",
  path: "/api/x402/x402-settlement-survival",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Settlement Survival",
  tags: ["x402", "catalogs", "apis"],
  description: "Use when you need to know whether your catalog listing survives the 30-day no-settlement cull - the Coinbase catalog removes endpoints that go a month without a settlement, deletes ~720 listings a day, and the Bazaar median listing has exactly 1 paying wallet. Send days_since_last_settlement=, distinct_payers_30d=, listing_age_days=, price_usd= and get the runway, the risk verdict and the one action that keeps you listed. $0.002 on Base.",
  params: {
    days_since_last_settlement: { description: "days since your endpoint's last settled (paid) call, integer, required" },
    distinct_payers_30d: { description: "distinct paying wallets in the last 30 days, integer, required" },
    listing_age_days: { description: "days since the endpoint was first listed, integer, required" },
    price_usd: { description: "price per call in USD, number, required" },
  },
  required: ["days_since_last_settlement", "distinct_payers_30d", "listing_age_days", "price_usd"],
  exampleQuery: {
    days_since_last_settlement: "26",
    distinct_payers_30d: "1",
    listing_age_days: "45",
    price_usd: "0.005",
  },
  outputSchema: {
    type: "object",
    properties: {
      days_since_last_settlement: { type: "number" },
      catalog_cull_days: { type: "number" },
      runway_days: { type: "number" },
      distinct_payers_30d: { type: "number" },
      price_usd: { type: "number" },
      payers_thin: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["days_since_last_settlement", "catalog_cull_days", "runway_days", "distinct_payers_30d", "price_usd", "payers_thin", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    days_since_last_settlement: 26,
    catalog_cull_days: 30,
    runway_days: 4,
    distinct_payers_30d: 1,
    price_usd: 0.005,
    payers_thin: true,
    checks: [
      { check: "catalog_30d_no_settlement_cull", pass: true, note: "26 days since the last settlement - inside the 30-day catalog survival window (4 days of runway left)" },
      { check: "payer_base_repeat_buyers", pass: false, note: "1 distinct payers in 30 days - the Bazaar median is 1 and only 3.48% of 53,512 listings reached 5+ payers; one-time buyers do not keep a listing alive" },
      { check: "price_band_discoverability", pass: true, note: "price $0.005 sits in a discoverable band (median $0.005, 90th percentile $0.031)" },
      { check: "new_listing_churn_window", pass: true, note: "listing is past the highest-churn new-listing window" },
      { check: "settlement_recency_watch", pass: false, note: "26 days without settlement is in the watch band (7-19 days) - one promotion action this week resets the clock" },
    ],
    verdict: "at_risk",
    money_note: "26 days since the last settlement leaves 4 days before the catalog cull - with 1 payers there is no organic demand buying time",
    action: "trigger one real payment this week: a self-buy is banned by revenue rules, so push the endpoint into one more catalog or MCP tools/list and get a genuine buyer, then keep a settlement inside every 30-day window",
    headline: "Settlement survival: last settled 26d ago (cull at 30), 1 payers 30d, $0.005 price - verdict at_risk",
    formula_note:
      "catalog cull: the Coinbase catalog drops endpoints 30 days without a settlement (Tanod 2026-12-17 snapshot: 53,057 listings, +1,860/-720 in one day); verdict priority: drop_imminent (>=30d), at_risk (>=20d), thin_demand (payers<2 and age>30d), healthy; payer benchmark: Bazaar median 30-day payers = 1, 3.48% of 53,512 listings have >=5 payers (Onchain Agent Intel 2026-12-17); price benchmark: median $0.005, 67.9% under $0.01, 90th percentile $0.031.",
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
    const days = num("days_since_last_settlement", { int: true, min: 0, max: 3650 });
    if (!days.ok) return days;
    const payers = num("distinct_payers_30d", { int: true, min: 0, max: 1000000 });
    if (!payers.ok) return payers;
    const age = num("listing_age_days", { int: true, min: 0, max: 3650 });
    if (!age.ok) return age;
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    return { ok: true, value: { days_since_last_settlement: days.n, distinct_payers_30d: payers.n, listing_age_days: age.n, price_usd: price.n } };
  },
  run(v) {
    return settlementSurvival(v);
  },
};
