// x402-price-band-fit: is your per-call price in the band that actually
// earns? The Vibe Springs daily snapshot of the Coinbase Bazaar
// (2026-12-11) grouped every listing by price and measured revenue: the
// micro band (<= $0.005) holds 30,324 listings and earned $7,535 in 30
// days total ($0.25 average per listing), while the cheap band
// ($0.005-$0.05) earned $56,163 ($3.91 average). Traffic does not
// explain the gap: 99-100% of listings in EVERY band received at least
// one paid call in 30 days, so pricing higher did not cost listings
// their traffic. This tool places your price in its band, computes your
// monthly revenue at your call volume, compares it with your band's
// market average per listing, and tells you whether to raise, hold, or
// watch conversion at premium levels. Offline arithmetic on public
// snapshot data. Send current_price_usd= and calls_per_day=. $0.002
// USDC on Base. Preview at /api/x402/x402-price-band-fit-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

// Vibe Springs daily snapshot of the Coinbase Bazaar, 2026-12-11.
// avg = band 30-day revenue / listings; a market average, not a promise.
const MARKET = {
  snapshot_date: "2026-12-11",
  source: "vibesprings.net/state-of-x402 daily Bazaar snapshot",
  total_listings: 66843,
  paid_calls_30d: 4994070,
  gmv_30d_usd: 141300.48,
  bands: [
    { band: "micro", price_low: 0, price_high: 0.005, listings: 30324, got_paid_share: 1.0, revenue_30d_usd: 7535.36, avg_per_listing_30d_usd: 0.2485 },
    { band: "cheap", price_low: 0.005, price_high: 0.05, listings: 14377, got_paid_share: 0.99, revenue_30d_usd: 56163.37, avg_per_listing_30d_usd: 3.9069 },
    { band: "mid", price_low: 0.05, price_high: 0.5, listings: 2085, got_paid_share: 1.0, revenue_30d_usd: 2459.04, avg_per_listing_30d_usd: 1.1794 },
    { band: "premium", price_low: 0.5, price_high: 5, listings: 470, got_paid_share: 0.99, revenue_30d_usd: 41553.62, avg_per_listing_30d_usd: 88.4119 },
    { band: "high", price_low: 5, price_high: Infinity, listings: 51, got_paid_share: 1.0, revenue_30d_usd: 33589.09, avg_per_listing_30d_usd: 658.6 },
  ],
};

export const priceBandFitTool = {
  slug: "x402-price-band-fit",
  path: "/api/x402/x402-price-band-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Band Fit",
  tags: ["apis", "pricing", "ai-agents"],
  description:
    "Price band fit: which price band actually earns on the x402 Bazaar? 12 Dec 2026 snapshot of 66,843 listings: the micro band (<= $0.005) averaged $0.25 per listing over 30 days while the cheap band ($0.005-$0.05) averaged $3.91, and every band still got paid, so higher prices did not cost traffic. Compares revenue with the band average, verdicts raise_band / hold / premium_watch. Send current_price_usd=, calls_per_day=. $0.002 on Base. Preview at /api/x402/x402-price-band-fit-preview.",
  params: {
    current_price_usd: { description: "your per-call price in USD" },
    calls_per_day: { description: "paid calls per day, whole number" },
  },
  required: ["current_price_usd", "calls_per_day"],
  exampleQuery: { current_price_usd: "0.002", calls_per_day: "50" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, band: { type: "string" }, "band_range_usd": { "type": "array" }, "current_price_usd": { "type": "number" }, "calls_per_day": { "type": "number" }, "revenue_month_usd": { "type": "number" }, "band_avg_per_listing_30d_usd": { "type": "number" }, "multiple_of_band_avg": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" }, "market": { "type": "object" } } },
  outputExample: {
      "verdict": "raise_band",
      "band": "micro",
      "band_range_usd": [
        0,
        0.005
      ],
      "current_price_usd": 0.002,
      "calls_per_day": 50,
      "revenue_month_usd": 3,
      "band_avg_per_listing_30d_usd": 0.2485,
      "multiple_of_band_avg": 12.0724,
      "headline": "underpriced band: micro listings average $0.2485 over 30 days vs $3.9069 in the cheap band one step up, and the snapshot shows 99-100% of listings in every band still got paid",
      "action": "test the cheap band: a price between $0.005 and $0.05 with the same traffic would multiply revenue per call up to 25x; watch unique payers for two weeks before locking in",
      "money_note": "at 50 paid calls/day your revenue is $3/mo; your band's market average per listing is $0.2485/30d, you are at 12.0724x of it",
      "market": {
        "snapshot_date": "2026-12-11",
        "source": "vibesprings.net/state-of-x402 daily Bazaar snapshot",
        "total_listings": 66843,
        "paid_calls_30d": 4994070,
        "gmv_30d_usd": 141300.48,
        "bands": [
          {
            "band": "micro",
            "price_low": 0,
            "price_high": 0.005,
            "listings": 30324,
            "got_paid_share": 1,
            "revenue_30d_usd": 7535.36,
            "avg_per_listing_30d_usd": 0.2485
          },
          {
            "band": "cheap",
            "price_low": 0.005,
            "price_high": 0.05,
            "listings": 14377,
            "got_paid_share": 0.99,
            "revenue_30d_usd": 56163.37,
            "avg_per_listing_30d_usd": 3.9069
          },
          {
            "band": "mid",
            "price_low": 0.05,
            "price_high": 0.5,
            "listings": 2085,
            "got_paid_share": 1,
            "revenue_30d_usd": 2459.04,
            "avg_per_listing_30d_usd": 1.1794
          },
          {
            "band": "premium",
            "price_low": 0.5,
            "price_high": 5,
            "listings": 470,
            "got_paid_share": 0.99,
            "revenue_30d_usd": 41553.62,
            "avg_per_listing_30d_usd": 88.4119
          },
          {
            "band": "high",
            "price_low": 5,
            "price_high": null,
            "listings": 51,
            "got_paid_share": 1,
            "revenue_30d_usd": 33589.09,
            "avg_per_listing_30d_usd": 658.6
          }
        ]
      }
    },
  validate(q) {
    const out = {};
    if (q?.current_price_usd === undefined) return { ok: false, error: "current_price_usd_required" };
    const p = Number(q.current_price_usd);
    if (!Number.isFinite(p) || p <= 0) return { ok: false, error: "current_price_usd_invalid" };
    out.current_price_usd = p;
    if (q?.calls_per_day === undefined) return { ok: false, error: "calls_per_day_required" };
    const c = Number(q.calls_per_day);
    if (!Number.isInteger(c) || c < 1) return { ok: false, error: "calls_per_day_invalid" };
    out.calls_per_day = c;
    return { ok: true, value: out };
  },
  async run(v) {
    const p = v.current_price_usd;
    const band = MARKET.bands.find((b) => p >= b.price_low && p < b.price_high) || MARKET.bands[MARKET.bands.length - 1];
    const monthRevenue = r4(p * v.calls_per_day * 30);
    const vsAvg = band.avg_per_listing_30d_usd > 0 ? r4(monthRevenue / band.avg_per_listing_30d_usd) : 0;
    const cheap = MARKET.bands[1];
    let verdict, headline, action;
    if (band.band === "micro") {
      verdict = "raise_band";
      headline = `underpriced band: micro listings average $${r4(band.avg_per_listing_30d_usd)} over 30 days vs $${r4(cheap.avg_per_listing_30d_usd)} in the cheap band one step up, and the snapshot shows 99-100% of listings in every band still got paid`;
      action = `test the cheap band: a price between $0.005 and $0.05 with the same traffic would multiply revenue per call up to 25x; watch unique payers for two weeks before locking in`;
    } else if (band.band === "cheap") {
      verdict = "hold";
      headline = `workhorse band: $${r4(cheap.avg_per_listing_30d_usd)} average per listing over 30 days, the highest-earning crowded band in the snapshot`;
      action = `hold this band while your paid calls grow; the next meaningful jump is the premium band ($0.50+), and that move only pays if you can show a reason for the price in your description`;
    } else {
      verdict = "premium_watch";
      headline = `premium territory: bands above $0.05 hold 2,606 listings total and the premium band averages $${r4(MARKET.bands[3].avg_per_listing_30d_usd)} per listing, but these bands earn on proof, not price`;
      action = `watch conversion weekly: keep only if unique payers grow; a thin "use when" sentence is the most common reason listings sit idle, so make the value case explicit before any further raise`;
    }
    const moneyNote = `at ${v.calls_per_day} paid calls/day your revenue is $${monthRevenue}/mo; your band's market average per listing is $${r4(band.avg_per_listing_30d_usd)}/30d, you are at ${vsAvg}x of it`;
    return { ok: true, result: {
      verdict,
      band: band.band,
      band_range_usd: [band.price_low, band.price_high === Infinity ? null : band.price_high],
      current_price_usd: p,
      calls_per_day: v.calls_per_day,
      revenue_month_usd: monthRevenue,
      band_avg_per_listing_30d_usd: r4(band.avg_per_listing_30d_usd),
      multiple_of_band_avg: vsAvg,
      headline,
      action,
      money_note: moneyNote,
      market: { ...MARKET, bands: MARKET.bands.map((b) => ({ ...b, price_high: Number.isFinite(b.price_high) ? b.price_high : null })) },
    } };
  },
};
