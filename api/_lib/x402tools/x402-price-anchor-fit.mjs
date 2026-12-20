// x402-price-anchor-fit: what price should your x402 API charge per call?
// Analog of pricing-analytics SaaS, rebuilt for the x402 niche where nobody
// publishes pricing data. Data source: sipiteno.com catalog snapshot of
// 2026-12-20 - 634 priced x402 tools, median $0.002, p75 $0.002, p90 $0.005,
// p95 $0.005, 605/634 (95.5%) at or below $0.005, max $0.50. Median service
// on the wider market earns ~$0.26/month (SettleGrid state-of-MCP, Dec 2026),
// which is exactly what mispricing looks like: underpricing is the dominant
// leak. Deterministic math, offline, no network.
// News -> product lane, 20 Dec 2026 sweep i.

const SNAP = "2026-12-20";
const N = 634;
const MEDIAN = 0.002;
const P90 = 0.005;
const P95 = 0.005;
const BELOW = 605; // tools priced <= 0.005

function priceAnchorFit(v) {
  const price = v.your_price_usd;
  const calls = v.calls_expected_monthly;
  const mrr = price * calls;
  const mrr_at_band = MEDIAN * calls;
  const below_band = price < MEDIAN;
  const in_band = price >= MEDIAN && price <= P90;
  const above_band = price > P90;
  const calls_real = calls >= 50;

  const checks = [
    {
      check: "market_band_from_live_catalog",
      pass: true,
      note: `snapshot ${SNAP}: ${N} priced x402 tools, median $${MEDIAN.toFixed(3)}/call, p90 $${P90.toFixed(3)}, 95.5% price at or below $0.005 - the band your price competes in`,
    },
    {
      check: "price_vs_band",
      pass: !above_band,
      note: above_band
        ? `your $${price.toFixed(4)} sits above p90 ($0.005) - only sustainable with data or capability a buyer cannot get at the band; without that claim you lose every comparison`
        : below_band
          ? `your $${price.toFixed(4)} is below the median ($0.002) - underpricing is the dominant leak in this niche, you sell every call cheaper than most of the market`
          : `your $${price.toFixed(4)} is inside the band (median $0.002, p90 $0.005) - competitive without leaving money on the table`,
    },
    {
      check: "projected_mrr",
      pass: mrr >= 50,
      note: mrr >= 50
        ? `projected $${mrr.toFixed(2)}/month at your price and expected volume - a real product, not a hobby row`
        : `projected $${mrr.toFixed(2)}/month - the market median service earns ~$0.26/month (SettleGrid, Dec 2026), so volume assumptions matter more than cents on price`,
    },
    {
      check: "volume_evidence",
      pass: calls_real,
      note: calls_real
        ? `${calls} expected calls/month - enough volume for a price decision to be measurable`
        : `only ${calls} expected calls/month - below 50 the price question is noise; distribution decides revenue at this stage, not cents`,
    },
    {
      check: "underpricing_cost",
      pass: !below_band || mrr_at_band - mrr < 5,
      note: below_band && mrr_at_band - mrr >= 5
        ? `at band median $0.002 you would project $${mrr_at_band.toFixed(2)}/month vs $${mrr.toFixed(2)} now - leaving $${(mrr_at_band - mrr).toFixed(2)}/month on the table with the same workload`
        : "no material underpricing cost at your numbers",
    },
  ];

  let verdict, money_note, action;
  if (!calls_real) {
    verdict = "distribution_first";
    money_note = `at ${calls} expected calls/month even a perfect price earns $${mrr.toFixed(2)}/month - pricing is a second-order question until distribution exists`;
    action = "list on free x402 directories and agent discovery channels first, revisit pricing after 100 settled calls in a month";
  } else if (above_band) {
    verdict = "justify_premium_or_cut";
    money_note = `$${price.toFixed(4)} is above p90 ($0.005) across ${N} tools - buyers pay a premium only for data or capability they cannot get in the band`;
    action = `either publish a concrete premium claim (unique dataset, lower latency, stricter verification) on your listing page, or move into the band at $0.003-$0.005 and win on volume`;
  } else if (below_band && mrr_at_band - mrr >= 5) {
    verdict = "raise_to_band";
    money_note = `you are under the median ($0.002) with $${(mrr_at_band - mrr).toFixed(2)}/month of projected gap at the same volume - the cheapest revenue increase available to you`;
    action = `raise to $0.002-$0.003 (still below p90), keep a free preview route so buyers can test before paying, and re-run this check after your first month of real calls`;
  } else {
    verdict = "hold_and_measure";
    money_note = `$${price.toFixed(4)} is inside the band and your projected $${mrr.toFixed(2)}/month is measurable - the band is stable, price changes now would add noise, not revenue`;
    action = "hold the price, measure settled calls for 30 days, and only reprice if conversion from preview to paid call is high (then test +25%, never halve)";
  }

  const headline = `price anchor: $${price.toFixed(4)} vs band (median $${MEDIAN.toFixed(3)}, p90 $${P90.toFixed(3)}), ${calls} calls/mo, projected $${mrr.toFixed(2)}/mo - verdict ${verdict}`;

  return {
    snapshot_date: SNAP,
    snapshot_tools: N,
    market_median: MEDIAN,
    market_p90: P90,
    your_price_usd: price,
    calls_expected_monthly: calls,
    projected_mrr_usd: mrr,
    projected_mrr_at_median: mrr_at_band,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "news/data anchors: sipiteno.com x402 catalog snapshot 2026-12-20, 634 priced tools, median $0.002/call, p90 $0.005, 605/634 (95.5%) at or below $0.005, max $0.50; market median service earns ~$0.26/month (SettleGrid state-of-MCP, Dec 2026). verdict priority: distribution_first (expected calls < 50), justify_premium_or_cut (price > p90), raise_to_band (price < median and projected gap >= $5/mo), hold_and_measure (rest).",
  };
}

export const x402PriceAnchorFitTool = {
  slug: "x402-price-anchor-fit",
  path: "/api/x402/x402-price-anchor-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Price Anchor Fit",
  tags: ["x402", "pricing", "apis"],
  description: "Use when you need to decide what price per call to charge for your x402 API - anchored to a real catalog snapshot of 2026-12-20 (634 priced tools, median $0.002, p90 $0.005, 95.5% at or below $0.005) and the $0.26/month market median service. Send your_price_usd=, calls_expected_monthly= to x402-price-anchor-fit for raise, hold, premium-justify or distribute-first. Deterministic math, no account, $0.002 on Base.",
  params: {
    your_price_usd: { description: "your price per call in USD, number, required" },
    calls_expected_monthly: { description: "expected paid calls per month, integer, required" },
  },
  required: ["your_price_usd", "calls_expected_monthly"],
  exampleQuery: { your_price_usd: "0.001", calls_expected_monthly: "20000" },
  outputSchema: {
    type: "object",
    properties: {
      snapshot_date: { type: "string" },
      snapshot_tools: { type: "number" },
      market_median: { type: "number" },
      market_p90: { type: "number" },
      your_price_usd: { type: "number" },
      calls_expected_monthly: { type: "number" },
      projected_mrr_usd: { type: "number" },
      projected_mrr_at_median: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["snapshot_date", "snapshot_tools", "market_median", "market_p90", "your_price_usd", "calls_expected_monthly", "projected_mrr_usd", "projected_mrr_at_median", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    snapshot_date: "2026-12-20",
    snapshot_tools: 634,
    market_median: 0.002,
    market_p90: 0.005,
    your_price_usd: 0.001,
    calls_expected_monthly: 20000,
    projected_mrr_usd: 20,
    projected_mrr_at_median: 40,
    checks: [
      { check: "market_band_from_live_catalog", pass: true, note: "snapshot 2026-12-20: 634 priced x402 tools, median $0.002/call, p90 $0.005, 95.5% price at or below $0.005 - the band your price competes in" },
      { check: "price_vs_band", pass: true, note: "your $0.0010 is below the median ($0.002) - underpricing is the dominant leak in this niche, you sell every call cheaper than most of the market" },
      { check: "projected_mrr", pass: false, note: "projected $20.00/month - the market median service earns ~$0.26/month (SettleGrid, Dec 2026), so volume assumptions matter more than cents on price" },
      { check: "volume_evidence", pass: true, note: "20000 expected calls/month - enough volume for a price decision to be measurable" },
      { check: "underpricing_cost", pass: false, note: "at band median $0.002 you would project $40.00/month vs $20.00 now - leaving $20.00/month on the table with the same workload" },
    ],
    verdict: "raise_to_band",
    money_note: "you are under the median ($0.002) with $20.00/month of projected gap at the same volume - the cheapest revenue increase available to you",
    action: "raise to $0.002-$0.003 (still below p90), keep a free preview route so buyers can test before paying, and re-run this check after your first month of real calls",
    headline: "price anchor: $0.0010 vs band (median $0.002, p90 $0.005), 20000 calls/mo, projected $20.00/mo - verdict raise_to_band",
    formula_note: "news/data anchors: sipiteno.com x402 catalog snapshot 2026-12-20, 634 priced tools, median $0.002/call, p90 $0.005, 605/634 (95.5%) at or below $0.005, max $0.50; market median service earns ~$0.26/month (SettleGrid state-of-MCP, Dec 2026). verdict priority: distribution_first (expected calls < 50), justify_premium_or_cut (price > p90), raise_to_band (price < median and projected gap >= $5/mo), hold_and_measure (rest).",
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
    const price = num("your_price_usd", { min: 0.0001, max: 100 });
    if (!price.ok) return price;
    const calls = num("calls_expected_monthly", { int: true, min: 0, max: 100000000 });
    if (!calls.ok) return calls;
    return { ok: true, value: { your_price_usd: price.n, calls_expected_monthly: calls.n } };
  },
  run(v) {
    return priceAnchorFit(v);
  },
};
