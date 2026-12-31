// x402-manifest-diff: compare two sellers' /.well-known/x402 manifests.
// Sellers use it to sync staging vs prod (or two domains); buyers use it to
// spot when a catalog changed prices. Returns added / removed / price-changed
// resource lists plus a plain verdict. Charged $0.005 when the diff resolves.

import { parsePublicUrl } from "./net.mjs";

function key(r) {
  return String(r && r.url || "").replace(/\/$/, "");
}
function priceOf(r) {
  const a = (r && r.accepts && r.accepts[0]) || {};
  const raw = a.maxAmountRequired != null ? a.maxAmountRequired : a.amount;
  const n = raw != null ? Number(raw) : null;
  return n != null && Number.isFinite(n) && n > 0 ? n / 1e6 : null;
}

import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";

export const manifestDiffTool = {
  slug: "x402-manifest-diff",
  path: "/api/x402/x402-manifest-diff",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Manifest Diff",
  tags: ["x402", "manifest", "diff", "seller", "monitoring"],
  description:
    "Did your x402 catalog drift? Send two domains (or staging vs prod) and I fetch both /.well-known/x402 manifests free, then report: resources only in A, only in B, price changes on shared ones, and counts per side with a plain verdict: identical, minor drift, or diverged. Charged when the diff resolves. $0.005 USDC on Base. Preview at /api/x402/x402-manifest-diff-preview.",
  params: {
    a: { description: "First domain or manifest URL" },
    b: { description: "Second domain or manifest URL" },
  },
  required: ["a", "b"],
  exampleQuery: { a: "sipiteno.com", b: "https://sipiteno.com/.well-known/x402" },
  outputSchema: {
    type: "object",
    properties: { added_in_b: { type: "array" }, removed_in_b: { type: "array" }, verdict: { type: "string" }, "a": { "type": "object" }, "b": { "type": "object" }, "price_changes": { "type": "array" } },
    required: ["added_in_b", "removed_in_b", "verdict"],
  },
  outputExample: {
      "a": {
        "domain": "sipiteno.com",
        "resources": 458
      },
      "b": {
        "domain": "sipiteno.com",
        "resources": 458
      },
      "added_in_b": [],
      "removed_in_b": [],
      "price_changes": [],
      "verdict": "identical: 458 resources on both sides, same URLs and prices"
    },
  validate(q) {
    const out = {};
    for (const k of ["a", "b"]) {
      let raw = String(q?.[k] || "").trim();
      if (!raw) return { ok: false, error: "missing_" + k, hint: "domain or manifest URL" };
      if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw.replace(/^\/+/, "");
      let host; try { host = new URL(raw); } catch { return { ok: false, status: 400, error: "invalid_" + k, hint: "valid domain or manifest URL" }; }
      const url = /^\/\.well-known\/x402$/.test(host.pathname) ? raw : host.origin + "/.well-known/x402";
      const pr = parsePublicUrl(url);
      if (!pr.ok) return { ok: false, error: "invalid_" + k, hint: pr.error };
      out[k] = { domain: host.host, url: pr.url.href };
    }
    return { ok: true, value: out };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const fetchManifest = async (t) => {
      const res = await _f(t.url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status + " for " + t.domain);
      const j = await res.json();
      const rs = Array.isArray(j.resources) ? j.resources : [];
      const map = new Map();
      for (const r of rs) {
        const k = key(r);
        if (k) map.set(k, { price: priceOf(r) });
      }
      return { domain: t.domain, count: rs.length, map };
    };
    const A = await fetchManifest(v.a);
    const B = await fetchManifest(v.b);
    const added = [], removed = [], changed = [];
    for (const [k, val] of B.map) {
      if (!A.map.has(k)) added.push(k + (val.price != null ? " (" + val.price + ")" : " (free)"));
      else {
        const pa = A.map.get(k).price;
        if (pa !== val.price && pa != null && val.price != null) changed.push({ url: k, from: pa, to: val.price });
      }
    }
    for (const k of A.map.keys()) if (!B.map.has(k)) removed.push(k);
    let verdict;
    if (added.length === 0 && removed.length === 0 && changed.length === 0) verdict = "identical: " + A.count + " resources on both sides, same URLs and prices";
    else if (added.length + removed.length + changed.length <= 3) verdict = "minor drift: " + added.length + " added, " + removed.length + " removed, " + changed.length + " price change(s) across " + A.count + "-" + B.count + " resources";
    else verdict = "diverged: " + added.length + " added, " + removed.length + " removed, " + changed.length + " price change(s) - sync your manifests before buyers notice";
    return { ok: true, result: {
      a: { domain: A.domain, resources: A.count },
      b: { domain: B.domain, resources: B.count },
      added_in_b: added, removed_in_b: removed, price_changes: changed, verdict,
    } };
  },
};
