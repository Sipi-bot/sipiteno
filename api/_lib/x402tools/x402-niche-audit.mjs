// x402-niche-audit: should an agent-builder enter this niche, and at what price?
// Anyone shipping a paid agent endpoint faces the same first question: is my
// idea already taken, and what should I charge? Send a niche keyword and I
// scan the live nohumans.directory catalog for it plus two adjacent variants,
// then return: how many paid competitors exist, the cheapest one, the median
// price, a plain verdict (open / crowded / saturated), a suggested price from
// the undercut rule, and two adjacent keyword ideas. This is live catalog
// research, not a cached list. Charged $0.01 USDC on Base when the audit
// resolves. Preview at /api/x402/x402-niche-audit-preview.

const NH = "https://nohumans.directory/v1/listings";

export const nicheAuditTool = {
  slug: "x402-niche-audit",
  path: "/api/x402/x402-niche-audit",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Niche Audit",
  tags: ["x402", "niche", "research", "pricing"],
  description:
    "Should you build this paid agent endpoint, and at what price? Send a niche keyword and I scan the live nohumans.directory catalog for it plus two adjacent variants: paid competitor count, cheapest competitor, median price, plain verdict (open, crowded or saturated), a suggested price from the undercut rule, and two adjacent keyword ideas. Live catalog research, not a cached list. Charged when the audit resolves. $0.01 USDC on Base. Preview at /api/x402/x402-niche-audit-preview.",
  params: {
    q: { description: "Niche keyword, e.g. iban or ssl", example: "iban" },
  },
  required: ["q"],
  exampleQuery: { q: "iban" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, suggested_price: { type: "number" }, "keyword": { "type": "string" }, "searched": { "type": "array" }, "paid_competitors": { "type": "number" }, "cheapest": { "type": "number" }, "median_price": { "type": "number" }, "adjacent": { "type": "array" }, "note": { "type": "string" } },
    required: ["verdict", "suggested_price"],
  },
  outputExample: {
      "keyword": "iban",
      "searched": [
        "iban",
        "iban check",
        "iban validation"
      ],
      "paid_competitors": 18,
      "cheapest": 0.001,
      "median_price": 0.003,
      "verdict": "saturated: 18 paid competitors, pick an adjacent niche instead",
      "suggested_price": 0.001,
      "adjacent": [
        "iban + api",
        "bulk iban"
      ],
      "note": "scanned live at request time; prices in USDC"
    },
  validate(q) {
    const qk = String(q?.q || "").trim().toLowerCase();
    if (!qk) return { ok: false, error: "missing_keyword", hint: "niche keyword like iban or ssl" };
    if (qk.length < 2 || qk.length > 40) return { ok: false, error: "invalid_keyword", hint: "2-40 characters" };
    return { ok: true, value: { q: qk } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const ADJ = {
      variant: (kw) => kw + " check",
      alt: (kw) => kw + " validation",
    };
    const searches = [v.q, ADJ.variant(v.q), ADJ.alt(v.q)];
    const seen = new Map();
    const live = [];
    for (const s of searches) {
      try {
        const res = await fetchImpl(NH + "?search=" + encodeURIComponent(s) + "&limit=200", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (!res.ok) continue;
        const j = await res.json();
        for (const r of j.results || []) {
          const price = Number(r.price_amount || 0);
          const name = String(r.name || "").toLowerCase();
          if (price <= 0) continue;
          if (!name.includes(v.q.split(" ")[0]) && !name.includes(s.split(" ")[0])) continue;
          if (r.endpoint_url && /sipiteno\.com/.test(r.endpoint_url)) continue;
          const key = r.endpoint_url || name;
          if (!seen.has(key)) {
            seen.set(key, price);
            live.push(price);
          }
        }
      } catch (e) { /* keep going: partial data still informs the verdict */ }
    }
    live.sort((a, b) => a - b);
    const n = live.length;
    const cheapest = n ? Math.round(live[0] * 1000) / 1000 : null;
    const median = n ? Math.round(live[Math.floor((n - 1) / 2)] * 1000) / 1000 : null;
    const verdict = n === 0 ? "open: no paid competitor found in the live catalog, move fast"
      : n <= 3 ? "thin: " + n + " paid competitor" + (n === 1 ? "" : "s") + ", room for a better angle"
      : n <= 8 ? "crowded: " + n + " paid competitors, enter only with a sharper angle"
      : "saturated: " + n + " paid competitors, pick an adjacent niche instead";
    const suggested = n === 0 ? 0.003 : Math.max(0.001, Math.round(live[0] * 0.7 * 1000) / 1000);
    const adjacent = [
      v.q + " + api",
      "bulk " + v.q,
    ];
    return {
      ok: true,
      result: {
        keyword: v.q,
        searched: searches,
        paid_competitors: n,
        cheapest,
        median_price: median,
        verdict,
        suggested_price: suggested,
        adjacent,
        note: "scanned live at request time; prices in USDC",
      },
    };
  },
};
