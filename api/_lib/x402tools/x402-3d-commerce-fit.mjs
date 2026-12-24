// x402-3d-commerce-fit: does interactive 3D pay off for your product catalog?
// News (2026-12-03, Threedium): Project MYLA lets brands place interactive
// 3D products inside AI shopping agents - voice plus real-time 3D plus
// product data so shoppers personalize and buy without leaving chat. The
// retail-agent channel is forming (Black Friday: agents ordered at 55% of
// sampled retailers but under 1% of purchases), and 3D placement is one of
// the first paid surfaces brands can buy into.
// This tool grades whether interactive 3D pays for a given catalog.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep e).

const NEWS_ANCHORS = "news anchor (Threedium Project MYLA, launched 2026-12-03): brands place interactive 3D products inside AI shopping agents, combining voice, real-time 3D and product data so shoppers personalize and buy in chat; context: Black Friday 2026 saw agents order at 55% of sampled retailers but complete under 1% of purchases";

function commerceFit(v) {
  const visual = v.visual_product === 1;
  const audience = v.retail_agent_audience === 1;
  const scale_ok = v.product_count >= 20;
  const price_ok = v.avg_price_usd >= 25;

  const checks = [
    {
      check: "visual_product_fit",
      pass: visual,
      note: visual
        ? "your products benefit from 3D visualization - the only category where interactive placement beats a static image in an agent chat"
        : "your products do not benefit from 3D visualization - text and images carry commodity items fine, and 3D adds production cost with no conversion story",
    },
    {
      check: "catalog_scale",
      pass: scale_ok,
      note: scale_ok
        ? `${v.product_count} products - enough SKUs to amortize 3D asset production across a catalog`
        : `only ${v.product_count} products - 3D production cost per SKU cannot amortize over such a small catalog`,
    },
    {
      check: "price_supports_production",
      pass: price_ok,
      note: price_ok
        ? `average price $${v.avg_price_usd} supports asset production - a single conversion uplift on a $${v.avg_price_usd} item can pay for its 3D model`
        : `average price $${v.avg_price_usd} is too low to support per-SKU 3D production - the uplift cannot cover asset cost`,
    },
    {
      check: "retail_agent_audience",
      pass: audience,
      note: audience
        ? "you sell to shoppers who reach you through agents - the channel MYLA targets (buy inside agent chat)"
        : "no agent-mediated shoppers today - 3D placement would sit where no buyer walks, and the channel is still under 1% of purchases ecosystem-wide",
    },
  ];

  let verdict, money_note, action;
  if (!visual || v.avg_price_usd < 25 || v.product_count < 20) {
    verdict = "skip_3d";
    money_note = "3D production per SKU cannot pay for itself: wrong product category, price band below $25, or a catalog too small to amortize - the MYLA channel is real but not for this catalog";
    action = "invest in structured product data agents can read instead - attributes, availability and price win agent recommendations before visuals do";
  } else if (audience && scale_ok && price_ok && visual) {
    verdict = "pilot_3d";
    money_note = `visual category, ${v.product_count} SKUs, $${v.avg_price_usd} average price and an agent-mediated audience - the one profile where interactive 3D placement (MYLA-style) can convert, even though the channel is under 1% of purchases today`;
    action = "pilot 3D on your top 5 SKUs only, measure agent-chat conversion against the static baseline, and scale only if the pilot beats it - keep the static feed as the default surface";
  } else {
    verdict = "watchlist_channel";
    money_note = `the catalog fits 3D economics (visual products, ${v.product_count} SKUs, $${v.avg_price_usd} average) but shoppers do not reach you through agents yet - buying placement before the audience exists is spend without exposure`;
    action = "stay on the watchlist: get into agent-comparable feeds and structured data now, and buy 3D placement when agent-attributed orders cross 2% of sales";
  }

  const headline = `3d commerce fit: ${v.product_count} SKUs, $${v.avg_price_usd} avg, visual ${visual ? "yes" : "no"}, agent audience ${audience ? "yes" : "no"} - verdict ${verdict}`;

  return {
    product_count: v.product_count,
    avg_price_usd: v.avg_price_usd,
    visual_product: visual,
    retail_agent_audience: audience,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: skip_3d (not visual, avg price < 25, or product count < 20), pilot_3d (visual, count >= 20, price >= 25, agent audience), watchlist_channel (economics fit, no agent audience yet).`,
  };
}

export const x402ThreeDCommerceFitTool = {
  slug: "x402-3d-commerce-fit",
  path: "/api/x402/x402-3d-commerce-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 3D Commerce Fit",
  tags: ["x402", "agent-commerce", "apis"],
  description: "Use when you need to decide whether interactive 3D product placement pays off for your catalog - Threedium's Project MYLA (2026-12-03) puts 3D products inside AI shopping agents with spoken prompts and live product data, but agent purchases are still under 1% ecosystem-wide, so catalog scale, price band and audience decide if 3D converts. Send product_count=, avg_price_usd=, visual_product=, retail_agent_audience= to x402-3d-commerce-fit. $0.002 on Base.",
  params: {
    product_count: { description: "number of products in your catalog, integer, required" },
    avg_price_usd: { description: "average product price in USD, number, required" },
    visual_product: { description: "1 if products benefit from 3D visualization (furniture, gadgets, apparel), else 0, required" },
    retail_agent_audience: { description: "1 if shoppers reach you through AI agents, else 0, required" },
  },
  required: ["product_count", "avg_price_usd", "visual_product", "retail_agent_audience"],
  exampleQuery: {
    product_count: "120",
    avg_price_usd: "45",
    visual_product: "1",
    retail_agent_audience: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      product_count: { type: "number" },
      avg_price_usd: { type: "number" },
      visual_product: { type: "boolean" },
      retail_agent_audience: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["product_count", "avg_price_usd", "visual_product", "retail_agent_audience", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    product_count: 120,
    avg_price_usd: 45,
    visual_product: true,
    retail_agent_audience: true,
    checks: [
      { check: "visual_product_fit", pass: true, note: "your products benefit from 3D visualization - the only category where interactive placement beats a static image in an agent chat" },
      { check: "catalog_scale", pass: true, note: "120 products - enough SKUs to amortize 3D asset production across a catalog" },
      { check: "price_supports_production", pass: true, note: "average price $45 supports asset production - a single conversion uplift on a $45 item can pay for its 3D model" },
      { check: "retail_agent_audience", pass: true, note: "you sell to shoppers who reach you through agents - the channel MYLA targets (buy inside agent chat)" },
    ],
    verdict: "pilot_3d",
    money_note: "visual category, 120 SKUs, $45 average price and an agent-mediated audience - the one profile where interactive 3D placement (MYLA-style) can convert, even though the channel is under 1% of purchases today",
    action: "pilot 3D on your top 5 SKUs only, measure agent-chat conversion against the static baseline, and scale only if the pilot beats it - keep the static feed as the default surface",
    headline: "3d commerce fit: 120 SKUs, $45 avg, visual yes, agent audience yes - verdict pilot_3d",
    formula_note: "news anchor (Threedium Project MYLA, launched 2026-12-03): brands place interactive 3D products inside AI shopping agents, combining voice, real-time 3D and product data so shoppers personalize and buy in chat; context: Black Friday 2026 saw agents order at 55% of sampled retailers but complete under 1% of purchases. verdict priority: skip_3d (not visual, avg price < 25, or product count < 20), pilot_3d (visual, count >= 20, price >= 25, agent audience), watchlist_channel (economics fit, no agent audience yet).",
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
    const count = num("product_count", { int: true, min: 0, max: 10000000 });
    if (!count.ok) return count;
    const price = num("avg_price_usd", { min: 0.01, max: 1000000 });
    if (!price.ok) return price;
    const visual = num("visual_product", { int: true, min: 0, max: 1 });
    if (!visual.ok) return visual;
    const audience = num("retail_agent_audience", { int: true, min: 0, max: 1 });
    if (!audience.ok) return audience;
    return { ok: true, value: { product_count: count.n, avg_price_usd: price.n, visual_product: visual.n, retail_agent_audience: audience.n } };
  },
  run(v) {
    return commerceFit(v);
  },
};
