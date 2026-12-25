import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-bulk-probe: one paid call, N endpoint health checks. An agent or
// marketplace evaluating multiple x402 tools today must send a separate
// unpaid request to each and hand-parse every 402 challenge. Send up to 20
// endpoint URLs and I live-probe each one (free 402 challenges only, never
// paying), returning per endpoint: reachable, challenge health, price in
// USDC, scheme, network, payTo - plus a summary verdict. Charged $0.01
// when the batch resolves.

const priceOf = (accepts) => {
  const a = (accepts && accepts[0]) || {};
  const raw = a.maxAmountRequired != null ? a.maxAmountRequired : a.amount;
  const n = raw != null ? Number(raw) : null;
  return n != null && Number.isFinite(n) && n > 0 ? n / 1e6 : null;
};

export const bulkProbeTool = {
  slug: "x402-bulk-probe",
  path: "/api/x402/x402-bulk-probe",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Bulk Probe",
  tags: ["x402", "health", "probe", "batch", "monitoring"],
  description:
    "Check up to 20 x402 endpoints in ONE paid call: I live-probe each URL (free 402 challenges only, never paying) and return per endpoint: reachable, healthy challenge, price in USDC, scheme, network, payTo, plus a batch summary: how many are healthy, broken, unreachable, and not-paid. The health check for a whole shortlist of tools before an agent buys. Charged when the batch resolves. $0.01 USDC on Base. Preview at /api/x402/x402-bulk-probe-preview.",
  params: {
    urls: { description: "Comma-separated endpoint URLs, max 20" },
  },
  required: ["urls"],
  exampleQuery: { urls: "https://sipiteno.com/api/x402/x402-tool-finder,https://other.dev/api/x" },
  outputSchema: {
    type: "object",
    properties: { probed: { type: "number" }, healthy: { type: "number" }, verdict: { type: "string" }, "broken": { "type": "number" }, "unreachable": { "type": "number" }, "not_paid": { "type": "number" }, "endpoints": { "type": "array" } },
    required: ["probed", "healthy", "verdict"],
  },
  outputExample: {
      "probed": 2,
      "healthy": 1,
      "broken": 0,
      "unreachable": 1,
      "not_paid": 0,
      "endpoints": [
        {
          "url": "https://sipiteno.com/api/x402/x402-tool-finder",
          "status": "healthy",
          "http_status": 402,
          "price": 0.005,
          "scheme": "exact",
          "network": "eip155:8453",
          "payto": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85"
        },
        {
          "url": "https://other.dev/api/x",
          "status": "unreachable",
          "reason": "dns_failure"
        }
      ],
      "verdict": "1 of 2 endpoints healthy; cheapest 0.005, priciest 0.005; 1 unreachable"
    },
  validate(q) {
    const raw = String(q?.urls || "").trim();
    if (!raw) return { ok: false, error: "missing_urls", hint: "comma-separated endpoint URLs, max 20" };
    const urls = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!urls.length) return { ok: false, error: "missing_urls", hint: "comma-separated endpoint URLs, max 20" };
    if (urls.length > 20) return { ok: false, error: "too_many_urls", hint: "max 20 URLs per call" };
    for (const u of urls) {
      if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?(\/\S*)?$/i.test(u)) return { ok: false, error: "invalid_url", hint: u + " is not a valid URL" };
    }
    return { ok: true, value: { urls } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const out = [];
    for (const url of v.urls) {
      const row = { url, status: "unreachable" };
      try {
        const res = await _f(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0" } });
        row.http_status = res.status;
        if (res.status === 402) {
          let challenge = null;
          try {
            const body = await res.json();
            challenge = Array.isArray(body.accepts) ? body.accepts : (body.resource && body.resource.accepts) || null;
          } catch {
            try {
              const h = res.headers.get("payment-required") || res.headers.get("x-payment-required");
              if (h) challenge = (JSON.parse(h).accepts) || null;
            } catch {}
          }
          const a = (challenge && challenge[0]) || {};
          const price = priceOf(challenge);
          if (price != null) {
            row.status = "healthy";
            row.price = price;
            row.scheme = a.scheme || null;
            row.network = a.network || null;
            row.payto = a.payTo || null;
          } else {
            row.status = "broken";
            row.reason = "402 challenge has no parsable price";
          }
        } else if (res.status === 200) {
          row.status = "not_paid";
          row.reason = "answered 200 without a 402 challenge - not a paid endpoint";
        } else {
          row.status = "broken";
          row.reason = "unexpected HTTP " + res.status;
        }
      } catch (e) {
        row.reason = String(e && e.message || e).slice(0, 60);
      }
      out.push(row);
    }
    const counts = { healthy: 0, broken: 0, unreachable: 0, not_paid: 0 };
    for (const r of out) if (counts[r.status] != null) counts[r.status] += 1;
    const prices = out.filter((r) => r.price != null).map((r) => r.price);
    const bits = [counts.healthy + " of " + out.length + " endpoints healthy"];
    if (prices.length) bits.push("cheapest " + Math.min(...prices) + ", priciest " + Math.max(...prices));
    if (counts.broken) bits.push(counts.broken + " broken");
    if (counts.unreachable) bits.push(counts.unreachable + " unreachable");
    if (counts.not_paid) bits.push(counts.not_paid + " not charging (200 without 402)");
    return { ok: true, result: { probed: out.length, ...counts, endpoints: out, verdict: bits.join("; ") } };
  },
};
