import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-bulk-quote: one paid call, up to 10 paid endpoints. For each target we
// fetch the free 402 challenge (no payment sent) and return: challenge price,
// challenge validity, one-shot latency. Use it to shortlist sellers before
// committing to a paid call. Charged $0.01 when the quote resolves.

import { parsePublicUrl } from "./net.mjs";

const MAX_TARGETS = 10;

function parsePrice(body) {
  try {
    const accepts = (body && body.accepts) || (body && body.error && body.error.accepts) || [];
    const first = Array.isArray(accepts) ? accepts[0] : null;
    if (first) {
      const raw = first.maxAmountRequired != null ? first.maxAmountRequired : first.amount;
      if (raw != null) {
        const v = Number(raw);
        if (Number.isFinite(v) && v > 0) return v / 1e6;
      }
    }
  } catch {}
  return null;
}

export const bulkQuoteTool = {
  slug: "x402-bulk-quote",
  path: "/api/x402/x402-bulk-quote",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Bulk Quote",
  tags: ["x402", "quote", "bulk", "comparison", "agents"],
  description:
    "Compare up to 10 paid x402 endpoints in ONE call instead of paying each seller once to see their price. Send a comma-separated list of endpoint URLs and I fetch every free 402 challenge (no payment reaches the targets) and return per-endpoint: challenge price in USDC, challenge validity, one-shot latency in ms - plus the cheapest pick. Charged when the quote resolves. $0.01 USDC on Base. Preview at /api/x402/x402-bulk-quote-preview.",
  params: {
    endpoints: { description: "Comma-separated endpoint URLs, max 10" },
  },
  required: ["endpoints"],
  exampleQuery: { endpoints: "https://sipiteno.com/api/x402/x402-catalog-stats, https://sipiteno.com/api/x402/x402-tool-finder" },
  outputSchema: {
    type: "object",
    properties: { quotes: { type: "array" }, cheapest: { type: "string" }, "verdict": { "type": "string" } },
    required: ["quotes", "cheapest"],
  },
  outputExample: {
    quotes: [
      { endpoint: "https://a.com/x", ok: true, price: 0.002, valid_challenge: true, latency_ms: 190 },
      { endpoint: "https://b.com/x", ok: true, price: 0.005, valid_challenge: true, latency_ms: 340 },
    ],
    cheapest: "https://a.com/x at 0.002 USDC",
    verdict: "cheapest of 2 quoted: https://a.com/x at 0.002 USDC (2 valid challenges)",
  },
  validate(q) {
    const raw = String(q?.endpoints || "");
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return { ok: false, error: "no_endpoints", hint: "comma-separated URLs, max 10" };
    if (parts.length > MAX_TARGETS) return { ok: false, error: "too_many_endpoints", hint: "max 10 per quote" };
    const urls = [];
    for (const p of parts) {
      if (!/^https?:\/\//i.test(p)) return { ok: false, error: "invalid_endpoint", hint: p.slice(0, 80) };
      const pr = parsePublicUrl(p);
      if (!pr.ok) return { ok: false, error: "invalid_endpoint", hint: p.slice(0, 80) + ": " + pr.error };
      urls.push(pr.url.href);
    }
    return { ok: true, value: { endpoints: urls } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const quotes = [];
    for (const ep of v.endpoints) {
      const t0 = Date.now();
      let row = { endpoint: ep, ok: false, price: null, valid_challenge: false, latency_ms: null };
      try {
        const res = await _f(ep, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
        row.latency_ms = Date.now() - t0;
        if (res.status === 402) {
          const text = await res.text();
          let body = null;
          try { body = JSON.parse(text); } catch {}
          const price = body ? parsePrice(body) : null;
          row.price = price;
          row.valid_challenge = price != null;
        }
        row.ok = true;
      } catch {
        row.latency_ms = Date.now() - t0;
      }
      quotes.push(row);
    }
    const valid = quotes.filter((q) => q.valid_challenge && q.price != null);
    let cheapest = "";
    let verdict;
    if (valid.length > 0) {
      valid.sort((a, b) => a.price - b.price);
      cheapest = valid[0].endpoint + " at " + valid[0].price + " USDC";
      verdict = "cheapest of " + v.endpoints.length + " quoted: " + cheapest + " (" + valid.length + " valid challenges, " + quotes.filter((q) => q.ok && !q.valid_challenge).length + " not-paid/broken)";
    } else {
      verdict = "no valid x402 challenges among " + v.endpoints.length + " endpoints - none are payable sellers";
    }
    return { ok: true, result: { quotes, cheapest, verdict } };
  },
};
