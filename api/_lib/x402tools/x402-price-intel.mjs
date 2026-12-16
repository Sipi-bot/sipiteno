// x402-price-intel: price benchmarking for x402 API sellers, from the Sipiteno
// live catalog snapshot (548+ tools with real priceAtomic values). Dec 2026
// signal: buyers publish price censuses ("what does an x402 API call cost")
// and sellers price blind. Proven SaaS analog: Prisync / Price2Spy at $99/mo.
// Given a category and optional own price, returns catalog size, median,
// quartiles, min/max, your percentile and a suggested band. $0.002 USDC on Base.

export const priceIntelTool = {
  slug: "x402-price-intel",
  path: "/api/x402/x402-price-intel",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Intel",
  tags: ["x402", "security", "apis"],
  description:
    "x402-price-intel: Benchmark your x402 API price against the live Sipiteno catalog of 548+ priced tools. Send category (e.g. pricing-tools, trust, agent-readiness) and optionally your price_usd. Returns catalog size, median, quartiles, min and max, your percentile, and a suggested price band so you neither give away calls nor price out agents. Built from real per-call prices, not guesses. $0.002 USDC on Base.",
  params: {
    category: { description: "Catalog category, e.g. pricing-tools, trust, agent-readiness, security-tools" },
    price_usd: { description: "Optional: your per-call price in USD to place in the distribution" },
  },
  required: ["category"],
  exampleQuery: {
    category: "pricing-tools",
    price_usd: "0.005",
  },
  outputSchema: {
    type: "object",
    properties: {
      category: { type: "string" },
      catalog_n: { type: "number" },
      matched_whole_catalog: { type: "boolean" },
      notes: { type: "array", items: { type: "string" } },
      median_usd: { type: "number" },
      p25_usd: { type: "number" },
      p75_usd: { type: "number" },
      min_usd: { type: "number" },
      max_usd: { type: "number" },
      your_usd: { type: "number" },
      your_percentile: { type: "number" },
      suggested_band: { type: "string" },
      verdict: { type: "string" },
      sampled_at: { type: "string" },
    },
    required: ["category", "catalog_n", "median_usd", "p25_usd", "p75_usd", "min_usd", "max_usd", "your_usd", "your_percentile", "suggested_band", "verdict", "sampled_at"],
  },
  outputExample: {
    category: "pricing-tools",
    catalog_n: 14,
    median_usd: 0.003,
    p25_usd: 0.002,
    p75_usd: 0.005,
    min_usd: 0.001,
    max_usd: 0.05,
    your_usd: 0.005,
    your_percentile: 79,
    suggested_band: "0.002 - 0.005",
    verdict: "at_p75",
    sampled_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf() { return "n/a"; },
  validate(q) {
    const category = typeof q?.category === "string" ? q.category.trim().toLowerCase() : "";
    if (!category) return { ok: false, error: "missing_category", hint: "send category= e.g. category=trust or category=pricing-tools" };
    let price = null;
    if (q?.price_usd !== undefined && q?.price_usd !== "") {
      price = Number(q.price_usd);
      if (!isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "invalid_price", hint: "price_usd must be a positive USD number, e.g. 0.003" };
    }
    return { ok: true, value: { category, price } };
  },
  async run(v, ctx) {
    const _f = ctx?.fetch || fetch;
    const fs = await import("node:fs");
    const path = await import("node:path");
    let entries = Array.isArray(ctx?.entries) ? ctx.entries : [];
    let errors = [];
    if (!entries.length) {
      try {
        const local = JSON.parse(fs.readFileSync(path.join(ctx?.cwd || process.cwd(), "public/data/x402-price-snapshot.json"), "utf8"));
        entries = local.entries || [];
      } catch (e) {
        // local snapshot is optional (absent in serverless bundles); remote fetch below is the fail-safe
      }
    }
    if (!entries.length) {
      try {
        const res = await _f("https://sipiteno.com/data/x402-price-snapshot.json", { signal: AbortSignal.timeout(10000) });
        const j = await res.json();
        entries = j.entries || [];
      } catch { errors.push("snapshot fetch failed"); }
    }
    const inCat = entries.filter(e => e.category === v.category);
    const pool = inCat.length ? inCat : entries;
    const prices = pool.map(e => e.price_usd).sort((a, b) => a - b);
    const qtl = (arr, p) => {
      if (!arr.length) return 0;
      const i = (arr.length - 1) * p;
      const lo = Math.floor(i), hi = Math.ceil(i);
      return arr[lo] + (arr[hi] - arr[lo]) * (i - lo);
    };
    const median = qtl(prices, 0.5);
    const p25 = qtl(prices, 0.25);
    const p75 = qtl(prices, 0.75);
    let percentile = null;
    if (v.price != null && prices.length) {
      const below = prices.filter(x => x < v.price).length;
      percentile = Math.round((below / prices.length) * 100);
    }
    let verdict = "category_unknown";
    if (inCat.length) verdict = "ok";
    if (percentile != null) {
      if (percentile <= 10) verdict = "underpriced";
      else if (percentile >= 85) verdict = "overpriced";
      else verdict = "in_band";
    }
    const band = inCat.length && prices.length ? `$${p25.toFixed(3)} - $${Math.max(p75, median).toFixed(3)}` : "insufficient data";
    const out = {
      ok: true,
      result: {
        category: v.category,
        catalog_n: inCat.length,
        matched_whole_catalog: inCat.length ? false : true,
        median_usd: Number(median.toFixed(4)),
        p25_usd: Number(p25.toFixed(4)),
        p75_usd: Number(p75.toFixed(4)),
        min_usd: prices.length ? Number(prices[0].toFixed(4)) : 0,
        max_usd: prices.length ? Number(prices[prices.length - 1].toFixed(4)) : 0,
        your_usd: v.price,
        your_percentile: percentile,
        suggested_band: band,
        verdict,
        sampled_at: new Date().toISOString(),
      },
    };
    if (errors.length) out.result.notes = errors;
    return out;
  },
};
