import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-bill-audit: does this x402 endpoint charge what the catalog says?
// Probes the endpoint live (free 402 challenge), parses maxAmountRequired and
// compares it with the optional expected price and/or the price listed for that
// URL in the nohumans catalog. Verdict: fair / markup / not_paid / down.
// Charged $0.005 when the audit resolves; a bad URL costs nothing.

const CATALOG = "https://nohumans.directory/v1/listings?limit=1000";
let cache = { at: 0, byUrl: null };
export function _setCache(next) { cache = next ? { at: next.at, byUrl: next.byUrl } : { at: 0, byUrl: null }; }

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim().replace(/^\$/, ""));
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const billAuditTool = {
  slug: "x402-bill-audit",
  path: "/api/x402/x402-bill-audit",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Bill Audit",
  tags: ["x402", "billing", "audit", "markup", "protection", "agents"],
  description:
    "Use when your agent is about to pay an x402 endpoint and you want the real charge checked first. Is this paid API about to overcharge me? Send any x402 endpoint URL (plus an optional expected price) and I probe it live, parse the real 402 challenge, and compare the on-the-wire price with the catalog: exact charge, listed price, markup ratio, plain verdict. Charged when the audit resolves. $0.005 USDC on Base. Free preview at /api/x402/x402-bill-audit-preview.",
  params: {
    endpoint: { description: "The paid endpoint URL to audit, e.g. https://seller.com/api/x402/tool" },
    expected_price: { description: "Optional price in USDC you expected from a catalog listing" },
  },
  required: ["endpoint"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats" },
  outputSchema: {
    type: "object",
    properties: { live_price: { type: "number" }, markup_ratio: { type: ["number", "null"] }, verdict: { type: "string" }, "endpoint": { "type": "string" }, "catalog_price": { "type": ["string", "null"] }, "expected_price": { "type": ["string", "null"] } },
    required: ["live_price", "verdict"],
  },
  outputExample: {
      "endpoint": "https://sipiteno.com/api/x402/x402-catalog-stats",
      "live_price": 0.005,
      "catalog_price": null,
      "expected_price": null,
      "markup_ratio": null,
      "verdict": "fair check: endpoint charges 0.005 USDC live (no catalog reference to compare)"
    },
  validate(q) {
    const raw = String(q?.endpoint || "").trim();
    if (!/^https:\/\/[^\s]+$/i.test(raw) || raw.length > 400) return { ok: false, error: "invalid_endpoint", hint: "full https URL of the paid endpoint" };
    const expected = num(q?.expected_price);
    if (q?.expected_price != null && q?.expected_price !== "" && expected == null) return { ok: false, error: "invalid_expected_price", hint: "expected_price in USDC, e.g. 0.005" };
    return { ok: true, value: { endpoint: raw, expected } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const now = Date.now();
    let byUrl = cache.byUrl;
    if (!(byUrl && now - cache.at < 15 * 60 * 1000)) {
      try {
        const d = await _f(CATALOG, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (d.ok) {
          const j = await d.json();
          const map = new Map();
          for (const it of j.results || []) {
            const p = num(it.price_amount);
            const u = String(it.endpoint_url || "").replace(/\/+$/, "");
            if (p != null && u) map.set(u, p);
          }
          byUrl = map;
          cache = { at: now, byUrl };
        }
      } catch { /* catalog is best-effort; live probe is the source of truth */ }
    }
    let res;
    try {
      res = await _f(v.endpoint, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
    } catch (e) {
      return { ok: false, status: 502, error: "endpoint_unreachable", note: "no payment was taken", detail: String((e && e.message) || e).slice(0, 160) };
    }
    if (res.status !== 402) {
      return {
        ok: true,
        result: {
          endpoint: v.endpoint,
          live_price: null,
          catalog_price: byUrl ? byUrl.get(v.endpoint.replace(/\/+$/, "")) ?? null : null,
          markup_ratio: null,
          http_status: res.status,
          verdict: "not a paid endpoint: it answered " + res.status + " instead of a 402 challenge - nothing to audit",
        },
      };
    }
    const body = await res.json().catch(() => null);
    const accepts = body && body.accepts ? body.accepts : (body && body.resource && body.resource.accepts) || [];
    // challenge amounts are in atomic units (micro-USDC) in both v1 maxAmountRequired and v2 amount
    let amt = accepts && accepts.length ? num(accepts[0].maxAmountRequired) ?? num(accepts[0].amount) : null;
    if (amt != null) amt = amt / 1e6;
    if (amt == null) return { ok: false, status: 502, error: "challenge_unparsed", note: "no payment was taken", detail: "402 arrived but no parsable accepts[].maxAmountRequired" };
    const catalogPrice = byUrl ? byUrl.get(v.endpoint.replace(/\/+$/, "")) ?? null : null;
    const ref = v.expected ?? catalogPrice;
    const markup = ref ? Math.round((amt / ref) * 100) / 100 : null;
    let verdict;
    if (markup == null) verdict = "fair check: endpoint charges " + amt + " USDC live (no catalog reference to compare)";
    else if (markup <= 1.05) verdict = "fair: endpoint charges " + amt + " USDC live, matching the reference " + ref;
    else verdict = "markup: endpoint charges " + amt + " USDC live but the reference price is " + ref + " - " + markup + "x more";
    return {
      ok: true,
      result: {
        endpoint: v.endpoint,
        live_price: amt,
        catalog_price: catalogPrice,
        expected_price: v.expected ?? null,
        markup_ratio: markup,
        verdict,
      },
    };
  },
};
