// x402-seller-health: audit a whole x402 seller's endpoint fleet. Reads the
// seller's /.well-known/x402 manifest, live-probes every unique paid URL
// (free 402 challenges only), and reports how many respond with a parsable
// challenge, which are broken, and which are not paid endpoints.
// Charged $0.01 when the audit completes; a bad domain costs nothing.

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const sellerHealthTool = {
  slug: "x402-seller-health",
  path: "/api/x402/x402-seller-health",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Seller Health",
  tags: ["x402", "health", "audit", "seller", "ops", "agents"],
  description:
    "x402 seller health score: Is my x402 seller setup actually working? Send any domain and I read its /.well-known/x402 manifest, live-probe every unique paid endpoint it declares (free 402 challenges only), and report: total declared, healthy challenges, unparsable 402s, not-paid endpoints, unreachable ones, and a fix list. Seller ops check after every deploy; buyers verify the vendor ships what it promises. Charged when the audit completes. $0.01 USDC on Base. Free preview at /api/x402/x402-seller-health-preview.",
  params: {
    domain: { description: "Seller domain to audit, e.g. seller.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { declared: { type: "number" }, healthy: { type: "number" }, broken: { type: "number" }, verdict: { type: "string" }, "domain": { "type": "string" }, "unparsable": { "type": "array" }, "not_paid": { "type": "array" }, "unreachable": { "type": "array" } },
    required: ["declared", "healthy", "broken", "verdict"],
  },
  outputExample: {
      "domain": "sipiteno.com",
      "declared": 100,
      "healthy": 100,
      "broken": 0,
      "unparsable": [],
      "not_paid": [],
      "unreachable": [],
      "verdict": "100 of 100 declared endpoints answer a parsable 402 challenge - fleet healthy"
    },
  validate(q) {
    const d = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(d) || d.length > 200) return { ok: false, error: "invalid_domain", hint: "a domain like seller.com" };
    return { ok: true, value: { domain: d } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let manifest;
    try {
      const res = await _f("https://" + v.domain + "/.well-known/x402", { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!res.ok) return { ok: false, status: 502, error: "manifest_missing", note: "no payment was taken", detail: v.domain + "/.well-known/x402 returned HTTP " + res.status };
      manifest = await res.json();
    } catch (e) {
      return { ok: false, status: 502, error: "manifest_unreachable", note: "no payment was taken", detail: String((e && e.message) || e).slice(0, 160) };
    }
    const resources = Array.isArray(manifest && manifest.resources) ? manifest.resources : [];
    if (!resources.length) return { ok: false, status: 502, error: "manifest_empty", note: "no payment was taken", detail: "manifest has no resources[] entries" };
    const urls = [...new Set(resources.map((r) => String(r.url || "")).filter((u) => /^https:\/\//i.test(u)))].slice(0, 100);
    const healthy = [], unparsable = [], notPaid = [], down = [];
    const probe = async (u) => {
      try {
        const res = await _f(u, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (res.status !== 402) { notPaid.push({ url: u, http_status: res.status }); return; }
        const body = await res.json().catch(() => null);
        const accepts = (body && body.accepts) || (body && body.resource && body.resource.accepts) || [];
        const amt = accepts.length ? num(accepts[0].maxAmountRequired) ?? (num(accepts[0].amount) != null ? num(accepts[0].amount) / 1e6 : null) : null;
        if (amt != null) healthy.push({ url: u, price: amt });
        else unparsable.push({ url: u });
      } catch { down.push({ url: u }); }
    };
    for (let i = 0; i < urls.length; i += 10) {
      await Promise.all(urls.slice(i, i + 10).map(probe));
    }
    const broken = unparsable.length + notPaid.length + down.length;
    const verdict = healthy.length + " of " + urls.length + " declared endpoints answer a parsable 402 challenge"
      + (unparsable.length ? "; " + unparsable.length + " unparsable 402" : "")
      + (notPaid.length ? "; " + notPaid.length + " not paid" : "")
      + (down.length ? "; " + down.length + " unreachable" : "")
      + (broken === 0 ? " - fleet healthy" : " - fix the listed URLs");
    return {
      ok: true,
      result: {
        domain: v.domain,
        declared: urls.length,
        healthy: healthy.length,
        broken,
        unparsable: unparsable.map((x) => x.url),
        not_paid: notPaid.map((x) => x.url),
        unreachable: down.map((x) => x.url),
        verdict,
      },
    };
  },
};
