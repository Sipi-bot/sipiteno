// x402-price-benchmark: is your x402 price in the band agents actually pay?
// Benchmarks a paid endpoint's per-call USDC price against the live Sipiteno
// x402 catalog distribution (330+ shipped tools) and the x402 ecosystem bands.
// Pricing is the #1 revenue lever for per-call APIs, and sellers price blind:
// no catalog publishes a price distribution. This tool does: fetches your 402
// challenge, reads the exact amount, and returns your percentile, the catalog
// median/deciles, a band verdict (underpriced / in_range / premium) and what
// the band means for agent buying behavior. Verdicts: underpriced / in_range /
// premium / price_not_found / target_unreachable. Repeat use: after every
// price experiment. $0.002 on Base. Preview at
// /api/x402/x402-price-benchmark-preview.

import { readFileSync } from "node:fs";

const UA = "sipiteno-price-benchmark/1.0";
const MANIFEST_PATHS = [
  new URL("../../../public/.well-known/x402.json", import.meta.url),
];

function loadCatalogPrices() {
  for (const p of MANIFEST_PATHS) {
    try {
      const m = JSON.parse(readFileSync(p, "utf8"));
      const out = [];
      for (const s of m.services || []) {
        const atomic = Number(s.price_atomic);
        if (Number.isFinite(atomic) && atomic > 0) out.push(atomic / 1e6);
        else {
          const usdc = Number(s.price_usdc);
          if (Number.isFinite(usdc) && usdc > 0) out.push(usdc);
        }
      }
      if (out.length) return out;
    } catch {}
  }
  return null;
}

export function percentile(sorted, v) {
  if (!sorted.length) return null;
  let lo = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] <= v) lo = i + 1;
    else break;
  }
  return Math.round((lo / sorted.length) * 100);
}

function decile(sorted, q) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)));
  return sorted[idx];
}

// Pure grading, separated from fetch so tests run offline.
// catalog: sorted array of prices; price: USDC number.
export function gradePrice(catalog, price) {
  const sorted = [...catalog].sort((a, b) => a - b);
  const pct = percentile(sorted, price);
  const median = decile(sorted, 0.5);
  const d25 = decile(sorted, 0.25);
  const d75 = decile(sorted, 0.75);
  let band;
  if (price < d25) band = "underpriced";
  else if (price > d75) band = "premium";
  else band = "in_range";

  const notes = {
    underpriced:
      "underpriced: you are in the bottom quarter of the catalog - volume picks up faster, but every call burns margin; a 2-3x test on NEW callers is the classic next move",
    in_range:
      "in_range: mid-band - agents price-compare inside the catalog, so the lever is trust signals (readiness grade, Bazaar card), not another cut",
    premium:
      "premium: top quartile - premium holds only with a differentiated result; watch conversion and consider a cheaper sibling endpoint for the same job",
  };

  return {
    band,
    price_usdc: price,
    percentile: pct,
    catalog_median_usdc: median,
    catalog_p25_usdc: d25,
    catalog_p75_usdc: d75,
    catalog_n: sorted.length,
    note: notes[band],
  };
}

// Pull the live 402 amount for a paid endpoint.
export async function fetchChallengeAmount(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000), redirect: "follow" });
  const raw = r.headers.get("payment-required") || r.headers.get("x-payment-required");
  let challenge = null;
  if (raw) {
    for (const blob of String(raw).split(",").map((s) => s.trim()).filter(Boolean)) {
      try {
        challenge = JSON.parse(Buffer.from(blob, "base64").toString("utf8"));
        break;
      } catch {
        continue;
      }
    }
  }
  if (!challenge) {
    try {
      const body = await r.json();
      if (body && (body.accepts || body.extensions)) challenge = body;
    } catch {}
  }
  const acc = challenge && Array.isArray(challenge.accepts) ? challenge.accepts : [];
  const amount = acc[0] ? Number(acc[0].amount) : NaN;
  return { status: r.status, amount: Number.isFinite(amount) ? amount / 1e6 : null, challenge: !!challenge };
}

export const priceBenchmarkTool = {
  slug: "x402-price-benchmark",
  path: "/api/x402/x402-price-benchmark",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Benchmark",
  tags: ["pricing", "ai-agents"],
  description:
    "x402-price-benchmark: is your per-call x402 price in the band agents actually pay? Benchmarks your live 402 amount against the Sipiteno catalog distribution (330+ shipped tools) and returns your percentile, median and quartiles, a band verdict (underpriced / in_range / premium) and the revenue note for that band. No other catalog publishes a price distribution. Re-run after every price experiment. $0.002 on Base.",
  params: {
    url: { description: "paid endpoint URL, e.g. https://seller.example.com/api/paid" },
    price_usdc: { description: "optional: benchmark this price directly instead of fetching the 402" },
  },
  required: [],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-seller-safety" },
  outputSchema: {
    type: "object",
    properties: { band: { type: "string" }, percentile: { type: "number" }, "price_usdc": { "type": "number" }, "price_source": { "type": "string" }, "catalog_median_usdc": { "type": "number" }, "catalog_p25_usdc": { "type": "number" }, "catalog_p75_usdc": { "type": "number" }, "catalog_n": { "type": "number" }, "note": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "band": "in_range",
      "price_usdc": 0.002,
      "price_source": "live_402",
      "percentile": 77,
      "catalog_median_usdc": 0.002,
      "catalog_p25_usdc": 0.002,
      "catalog_p75_usdc": 0.002,
      "catalog_n": 357,
      "note": "in_range: mid-band - agents price-compare inside the catalog, so the lever is trust signals (readiness grade, Bazaar card), not another cut",
      "action": "hold or test +25% on new callers; spend the effort on trust signals instead of price",
      "source_note": "Sipiteno x402 catalog distribution (live manifest) + target 402 challenge",
      "context_note": "revenue family: x402-price-benchmark (what to charge), x402-ontario-readiness (can agents find you), x402-bazaar-metadata (can they see the card)",
      "money_note": "pricing is the fastest revenue lever a per-call API has, and nobody benchmarks it"
    },
  validate(q) {
    const out = {};
    const url = String(q?.url || "").trim();
    const price = q?.price_usdc != null ? Number(q.price_usdc) : NaN;
    if (!url && !Number.isFinite(price)) return { ok: false, error: "url_or_price_required" };
    if (url) {
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        return { ok: false, error: "url_unparseable" };
      }
      if (parsed.protocol !== "https:") return { ok: false, error: "https_required" };
      out.url = url;
    }
    if (Number.isFinite(price)) {
      if (price <= 0 || price >= 100) return { ok: false, error: "price_out_of_sane_range" };
      out.price_usdc = price;
    }
    return { ok: true, value: out };
  },
  async run(v) {
    const sourceNote = "Sipiteno x402 catalog distribution (live manifest) + target 402 challenge";
    const catalog = loadCatalogPrices();
    if (!catalog || catalog.length < 50) {
      return {
        ok: true,
        result: {
          band: "unavailable",
          note: "catalog distribution unavailable right now, retry shortly",
          source_note: sourceNote,
        },
      };
    }

    let price = v.price_usdc ?? null;
    let priceSource = "direct";
    if (price == null && v.url) {
      const t = await fetchChallengeAmount(v.url).catch(() => null);
      if (!t) {
        return {
          ok: true,
          result: { band: "target_unreachable", note: "endpoint did not answer", source_note: sourceNote },
        };
      }
      if (t.amount == null) {
        return {
          ok: true,
          result: {
            band: "price_not_found",
            note: "no 402 challenge with an amount found - a paid x402 route must challenge unpaid callers with accepts[0].amount",
            source_note: sourceNote,
          },
        };
      }
      price = t.amount;
      priceSource = "live_402";
    }
    if (price == null) {
      return {
        ok: true,
        result: { band: "price_not_found", note: "no price given and no url to fetch", source_note: sourceNote },
      };
    }

    const g = gradePrice(catalog, price);
    return {
      ok: true,
      result: {
        band: g.band,
        price_usdc: g.price_usdc,
        price_source: priceSource,
        percentile: g.percentile,
        catalog_median_usdc: g.catalog_median_usdc,
        catalog_p25_usdc: g.catalog_p25_usdc,
        catalog_p75_usdc: g.catalog_p75_usdc,
        catalog_n: g.catalog_n,
        note: g.note,
        action:
          g.band === "in_range"
            ? "hold or test +25% on new callers; spend the effort on trust signals instead of price"
            : g.band === "underpriced"
              ? "run a 2-3x price test on a sibling endpoint before touching the live price"
              : "watch conversion per 100 challenge views; add a cheaper sibling if conversion stalls",
        source_note: sourceNote,
        context_note: "revenue family: x402-price-benchmark (what to charge), x402-ontario-readiness (can agents find you), x402-bazaar-metadata (can they see the card)",
        money_note: "pricing is the fastest revenue lever a per-call API has, and nobody benchmarks it",
      },
    };
  },
};
