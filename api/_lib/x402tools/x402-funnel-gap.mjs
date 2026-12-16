// x402-funnel-gap: a live paid endpoint is a three-stage funnel - discovery
// (anyone at all calls it), retention (payers come back), scale (revenue vs
// target) - and a 30-day snapshot of 92,364 Bazaar endpoints (hum.pub live
// audit, Dec 16 2026) shows 96.7% stuck with fewer than 10 calls and a median
// of one. Most sellers cannot tell WHICH stage is broken, so they price-cut
// when the problem is visibility or list in more catalogs when the problem is
// retention. This tool takes the seller's own 30-day numbers, finds the ONE
// bottleneck stage, and returns the highest-impact fix for that stage with
// concrete counts. Deterministic, offline, no network. News -> product lane
// from the 16 Dec 2026 agentic-economy sweep (hum.pub funnel audit; Shibarium
// day-one zero agent volume as the discovery-stage cautionary case).

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function funnelGap(v) {
  const current_monthly = round2(v.paid_calls_30d * v.price_per_call_usd);
  const repeat_pct = round1((v.repeat_payers_30d / v.unique_payers_30d) * 100);
  const freq = round1(v.paid_calls_30d / v.unique_payers_30d);
  const demand_calls = v.preview_calls_30d + v.paid_calls_30d;
  const gap_usd = round2(Math.max(v.target_monthly_revenue_usd - current_monthly, 0));

  // stage triage: one bottleneck at a time, highest-impact first
  let stage, stage_status, money_note, action;
  if (demand_calls < 30) {
    stage = "discovery";
    stage_status = "broken";
    money_note =
      "Discovery is the bottleneck: your endpoint gets under 30 demand calls a month while the market median is ONE call per endpoint and 96.7% of 92,364 Bazaar endpoints sit under 10 - almost nobody has found you, so price and quality changes cannot help yet";
    const listings_needed = Math.max(8 - v.catalog_listings, 1);
    action = `list in ${listings_needed} more free agent catalogs this week (jaypay/402directory, x402dash 5/hour cap, 402index, agent402, nohumans.directory, agenticplug scan) with a use-when sentence in the description, and add llms.txt + an MCP tools/list entry so agents can find you without a catalog`;
  } else if (repeat_pct < 20) {
    stage = "retention";
    stage_status = "broken";
    money_note =
      `Retention is the bottleneck: ${v.unique_payers_30d} unique payers found you but only ${repeat_pct}% came back - discovery works, so the leak is value after the first payment, not visibility`;
    action = `pick your 3 most-called inputs and make the answer fresher or faster (live data, better precision, cache under 60s), then tell past payers what changed - one repeat payer already brings ${freq} paid calls a month at your current frequency`;
  } else if (current_monthly < v.target_monthly_revenue_usd) {
    stage = "scale";
    stage_status = "working_gap";
    money_note =
      `The funnel works: ${repeat_pct}% repeat rate means payers come back, but $${current_monthly}/mo is $${gap_usd} short of your $${v.target_monthly_revenue_usd} target - the fix is more of the same discovery, not a redesign`;
    const calls_needed = Math.ceil(v.target_monthly_revenue_usd / Math.max(v.price_per_call_usd, 0.0001));
    action = `you need ${calls_needed} paid calls a month at $${v.price_per_call_usd} to hit target: add catalog listings for your sibling tools, cross-link from your best-ranked pages, and keep the repeat engine running`;
  } else {
    stage = "scale";
    stage_status = "hit_target";
    money_note =
      `Funnel healthy and target hit: $${current_monthly}/mo at ${repeat_pct}% repeat - defend it: keep freshness, watch price competitors monthly, and bank the surplus before adding rails`;
    action = "lock in what works: publish a public changelog, keep the repeat payer engine (freshness + speed), and defend the position before spending on new surfaces";
  }

  const stages = [
    {
      stage: "discovery",
      metric: "demand_calls_30d",
      value: demand_calls,
      market_bar: "median endpoint: 1 call/month; 96.7% of 92,364 Bazaar endpoints under 10",
      healthy: demand_calls >= 30,
      status: demand_calls >= 30 ? "ok" : stage === "discovery" ? "broken" : "ok",
    },
    {
      stage: "retention",
      metric: "repeat_payer_pct",
      value: repeat_pct,
      market_bar: "20%+ repeat payers = payers see ongoing value",
      healthy: repeat_pct >= 20,
      status: repeat_pct >= 20 ? "ok" : stage === "retention" ? "broken" : "ok",
    },
    {
      stage: "scale",
      metric: "monthly_revenue_usd",
      value: current_monthly,
      market_bar: `your target: $${v.target_monthly_revenue_usd}/mo`,
      healthy: current_monthly >= v.target_monthly_revenue_usd,
      status: current_monthly >= v.target_monthly_revenue_usd ? "ok" : stage === "scale" ? "gap" : "ok",
    },
  ];

  const headline = `Funnel gap: ${demand_calls} demand calls, ${v.unique_payers_30d} unique payers, ${repeat_pct}% repeat, $${current_monthly}/mo vs $${v.target_monthly_revenue_usd} target - bottleneck is ${stage} (${stage_status}); fix that stage first, everything else is noise`;

  return {
    demand_calls_30d: demand_calls,
    unique_payers_30d: v.unique_payers_30d,
    repeat_payer_pct: repeat_pct,
    paid_calls_per_payer: freq,
    current_monthly_usd: current_monthly,
    target_monthly_revenue_usd: round2(v.target_monthly_revenue_usd),
    gap_usd_month: gap_usd,
    stage,
    stage_status,
    stages,
    money_note,
    action,
    headline,
    formula_note:
      "demand_calls_30d = preview_calls_30d + paid_calls_30d; current_monthly_usd = paid_calls_30d * price_per_call_usd; repeat_payer_pct = repeat_payers_30d / unique_payers_30d * 100; paid_calls_per_payer = paid_calls_30d / unique_payers_30d; stage triage in priority order: discovery when demand_calls_30d < 30 (market bar from the hum.pub Dec 16 2026 audit: median 1 call/month, 96.7% of 92,364 Bazaar endpoints under 10), retention when repeat_payer_pct < 20 (with >=5 unique payers implied by discovery passing), scale otherwise (working_gap when current < target, hit_target when met); one bottleneck at a time - fix the flagged stage before touching anything else.",
  };
}

export const x402FunnelGapTool = {
  slug: "x402-funnel-gap",
  path: "/api/x402/x402-funnel-gap",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Funnel Gap",
  tags: ["x402", "funnels", "apis"],
  description:
    "x402-funnel-gap: a paid endpoint is a funnel - discovery, retention, scale - and a Dec 16 2026 audit found 96.7% of 92,364 Bazaar endpoints stuck under 10 calls (median 1). Send your own 30-day numbers and get the ONE broken stage with the highest-impact fix: more catalogs, repeat-payer value, or scaled discovery. Send preview_calls_30d=, paid_calls_30d=, unique_payers_30d=, repeat_payers_30d=, price_per_call_usd=, catalog_listings=, target_monthly_revenue_usd=. $0.002 on Base.",
  params: {
    preview_calls_30d: { description: "free preview calls in the last 30 days, integer, required" },
    paid_calls_30d: { description: "paid calls in the last 30 days, integer, required" },
    unique_payers_30d: { description: "distinct payer wallets in the last 30 days, integer, required" },
    repeat_payers_30d: { description: "payers who paid 2+ times in the last 30 days, integer, required" },
    price_per_call_usd: { description: "your paid endpoint price, USD, required" },
    catalog_listings: { description: "how many agent catalogs/registries currently list you, integer, required" },
    target_monthly_revenue_usd: { description: "your monthly revenue target for this endpoint, USD, required" },
  },
  required: [
    "preview_calls_30d",
    "paid_calls_30d",
    "unique_payers_30d",
    "repeat_payers_30d",
    "price_per_call_usd",
    "catalog_listings",
    "target_monthly_revenue_usd",
  ],
  exampleQuery: {
    preview_calls_30d: "12",
    paid_calls_30d: "4",
    unique_payers_30d: "3",
    repeat_payers_30d: "1",
    price_per_call_usd: "0.002",
    catalog_listings: "2",
    target_monthly_revenue_usd: "100",
  },
  outputSchema: {
    type: "object",
    properties: {
      demand_calls_30d: { type: "integer" },
      unique_payers_30d: { type: "integer" },
      repeat_payer_pct: { type: "number" },
      paid_calls_per_payer: { type: "number" },
      current_monthly_usd: { type: "number" },
      target_monthly_revenue_usd: { type: "number" },
      gap_usd_month: { type: "number" },
      stage: { type: "string" },
      stage_status: { type: "string" },
      stages: { type: "array", items: { type: "object" } },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "demand_calls_30d",
      "unique_payers_30d",
      "repeat_payer_pct",
      "paid_calls_per_payer",
      "current_monthly_usd",
      "target_monthly_revenue_usd",
      "gap_usd_month",
      "stage",
      "stage_status",
      "stages",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
  "demand_calls_30d": 16,
  "unique_payers_30d": 3,
  "repeat_payer_pct": 33.3,
  "paid_calls_per_payer": 1.3,
  "current_monthly_usd": 0.01,
  "target_monthly_revenue_usd": 100,
  "gap_usd_month": 99.99,
  "stage": "discovery",
  "stage_status": "broken",
  "stages": [
    {
      "stage": "discovery",
      "metric": "demand_calls_30d",
      "value": 16,
      "market_bar": "median endpoint: 1 call/month; 96.7% of 92,364 Bazaar endpoints under 10",
      "healthy": false,
      "status": "broken"
    },
    {
      "stage": "retention",
      "metric": "repeat_payer_pct",
      "value": 33.3,
      "market_bar": "20%+ repeat payers = payers see ongoing value",
      "healthy": true,
      "status": "ok"
    },
    {
      "stage": "scale",
      "metric": "monthly_revenue_usd",
      "value": 0.01,
      "market_bar": "your target: $100/mo",
      "healthy": false,
      "status": "ok"
    }
  ],
  "money_note": "Discovery is the bottleneck: your endpoint gets under 30 demand calls a month while the market median is ONE call per endpoint and 96.7% of 92,364 Bazaar endpoints sit under 10 - almost nobody has found you, so price and quality changes cannot help yet",
  "action": "list in 6 more free agent catalogs this week (jaypay/402directory, x402dash 5/hour cap, 402index, agent402, nohumans.directory, agenticplug scan) with a use-when sentence in the description, and add llms.txt + an MCP tools/list entry so agents can find you without a catalog",
  "headline": "Funnel gap: 16 demand calls, 3 unique payers, 33.3% repeat, $0.01/mo vs $100 target - bottleneck is discovery (broken); fix that stage first, everything else is noise",
  "formula_note": "demand_calls_30d = preview_calls_30d + paid_calls_30d; current_monthly_usd = paid_calls_30d * price_per_call_usd; repeat_payer_pct = repeat_payers_30d / unique_payers_30d * 100; paid_calls_per_payer = paid_calls_30d / unique_payers_30d; stage triage in priority order: discovery when demand_calls_30d < 30 (market bar from the hum.pub Dec 16 2026 audit: median 1 call/month, 96.7% of 92,364 Bazaar endpoints under 10), retention when repeat_payer_pct < 20 (with >=5 unique payers implied by discovery passing), scale otherwise (working_gap when current < target, hit_target when met); one bottleneck at a time - fix the flagged stage before touching anything else."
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
    const previews = num("preview_calls_30d", { int: true, min: 0, max: 100000000 });
    if (!previews.ok) return previews;
    const paid = num("paid_calls_30d", { int: true, min: 1, max: 100000000 });
    if (!paid.ok) return paid;
    const unique = num("unique_payers_30d", { int: true, min: 1, max: 100000000 });
    if (!unique.ok) return unique;
    const repeat = num("repeat_payers_30d", { int: true, min: 0, max: 100000000 });
    if (!repeat.ok) return repeat;
    if (repeat.n > unique.n) return { ok: false, error: "bad_repeat_payers_30d", hint: "repeat payers cannot exceed unique payers" };
    const price = num("price_per_call_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const listings = num("catalog_listings", { int: true, min: 0, max: 200 });
    if (!listings.ok) return listings;
    const target = num("target_monthly_revenue_usd", { min: 1, max: 10000000 });
    if (!target.ok) return target;
    return {
      ok: true,
      value: {
        preview_calls_30d: previews.n,
        paid_calls_30d: paid.n,
        unique_payers_30d: unique.n,
        repeat_payers_30d: repeat.n,
        price_per_call_usd: price.n,
        catalog_listings: listings.n,
        target_monthly_revenue_usd: target.n,
      },
    };
  },
  run(v) {
    return funnelGap(v);
  },
};
