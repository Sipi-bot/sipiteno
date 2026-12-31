import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-price-check: does the advertised price match the live challenge?
// Reads a domain's /.well-known/x402 manifest, finds the entry for the target
// endpoint, then fetches that endpoint's live 402 challenge (free) and
// compares the two prices. Drift means buyers get charged a different amount
// than the catalog advertises - directories index the manifest, wallets pay
// the challenge. Charged $0.005 when the comparison resolves.

import { parsePublicUrl } from "./net.mjs";

function priceOf(entry) {
  const a = (entry && entry.accepts && entry.accepts[0]) || {};
  const raw = a.maxAmountRequired != null ? a.maxAmountRequired : a.amount;
  const n = raw != null ? Number(raw) : null;
  return n != null && Number.isFinite(n) && n > 0 ? n / 1e6 : null;
}

export const priceCheckTool = {
  slug: "x402-price-check",
  path: "/api/x402/x402-price-check",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Price Check",
  tags: ["x402", "price", "consistency", "seller", "audit"],
  description:
    "x402 price check: Does your advertised price match what buyers actually pay? Send an endpoint URL and I compare two sources in one call: the price in the domain's /.well-known/x402 manifest (what directories advertise) and the live 402 challenge (what wallets get charged). Returns both values and a verdict: match, mismatch (with the delta), manifest-missing, or challenge-broken. Charged when the comparison resolves. $0.005 USDC on Base. Preview at /api/x402/x402-price-check-preview.",
  params: {
    endpoint: { description: "Paid endpoint URL to audit" },
  },
  required: ["endpoint"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats" },
  outputSchema: {
    type: "object",
    properties: { manifest_price: { type: "number" }, challenge_price: { type: ["number", "null"] }, verdict: { type: "string" }, "endpoint": { "type": "string" }, "in_manifest": { "type": "boolean" }, "challenge_ok": { "type": "boolean" } },
    required: ["manifest_price", "challenge_price", "verdict"],
  },
  outputExample: {
      "endpoint": "https://sipiteno.com/api/x402/x402-catalog-stats",
      "manifest_price": 0.005,
      "in_manifest": true,
      "challenge_price": 0.005,
      "challenge_ok": true,
      "verdict": "match: manifest and live challenge both charge 0.005 - consistent"
    },
  validate(q) {
    const p = parsePublicUrl(String(q?.endpoint || ""));
    if (!p.ok) return { ok: false, error: "invalid_endpoint", hint: p.error };
    return { ok: true, value: { endpoint: p.url.href } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const url = new URL(v.endpoint);
    const manifestUrl = url.origin + "/.well-known/x402";
    let manifestPrice = null;
    let inManifest = false;
    try {
      const mres = await _f(manifestUrl, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (mres.ok) {
        const mj = await mres.json();
        for (const r of mj.resources || []) {
          if (String(r.url || "").replace(/\/$/, "") === v.endpoint.replace(/\/$/, "")) {
            inManifest = true;
            manifestPrice = priceOf(r);
            break;
          }
        }
      }
    } catch {}
    let challengePrice = null;
    let challengeOk = false;
    try {
      const res = await _f(v.endpoint, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
      if (res.status === 402) {
        const j = await res.json();
        challengePrice = priceOf(j);
        challengeOk = true;
      }
    } catch {}
    let verdict;
    if (!challengeOk) verdict = "challenge-broken: endpoint did not answer a 402 payment challenge - nothing to compare";
    else if (!inManifest) verdict = "manifest-missing: the live challenge charges " + (challengePrice != null ? challengePrice : "unknown") + " but the endpoint is not in /.well-known/x402 at all - directories cannot even find it";
    else if (manifestPrice == null) verdict = "manifest-broken: endpoint listed but its manifest entry has no parsable price";
    else if (challengePrice == null) verdict = "challenge-broken: 402 returned but with no parsable price in accepts";
    else if (manifestPrice === challengePrice) verdict = "match: manifest and live challenge both charge " + manifestPrice + " - consistent";
    else {
      const d = challengePrice - manifestPrice;
      verdict = (d > 0 ? "mismatch: manifest advertises " + manifestPrice + " but the live challenge charges " + challengePrice + " (" + d + " more)" : "mismatch: manifest advertises " + manifestPrice + " but the live challenge charges " + challengePrice + " (" + (-d) + " less, buyers get a gift)") + " - update your manifest before buyers notice";
    }
    return { ok: true, result: { endpoint: v.endpoint, manifest_price: manifestPrice, in_manifest: inManifest, challenge_price: challengePrice, challenge_ok: challengeOk, verdict } };
  },
};
