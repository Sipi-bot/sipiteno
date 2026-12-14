// x402-niche-scanner: supply-side market gap map. Searches the live nohumans
// catalog across a standard set of agent keywords (or a caller's own list),
// counts paid matches per keyword, and ranks scarcity: zero matches = market
// gap (build first), 1-2 = thin market, the rest = crowded.
// Charged $0.005 when the scan resolves; bad input costs nothing.

const CATALOG = "https://nohumans.directory/v1/listings";
const DEFAULT_KEYWORDS = [
  "sms", "calendar", "whois", "ssl", "dns", "pdf", "ocr", "scrape",
  "sentiment", "translate", "image", "nft", "map", "ip", "barcode", "qr",
  "voice", "screenshot", "translate", "mlb", "nasa", "jokes", "quotes", "dictionary",
  "covid", "lottery", "spotify", "youtube",
];
const SCAN_CACHE = { at: 0, data: null };
const CACHE_TTL_MS = 15 * 60 * 1000;

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v < 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const nicheScannerTool = {
  slug: "x402-niche-scanner",
  path: "/api/x402/x402-niche-scanner",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Niche Scanner",
  tags: ["x402", "market", "gaps", "research", "seller", "agents"],
  description:
    "x402 niche scanner: What x402 tools are missing from the market? Send optional keywords and I scan the live nohumans catalog for each one and rank scarcity: zero paid matches = market gap (build first), 1-2 = thin market, more = crowded. Default scan covers 25 agent niches: sms, calendar, whois, pdf, ocr and more. For sellers picking what to build next. Charged when the scan resolves. $0.005 USDC on Base. Preview at /api/x402/x402-niche-scanner-preview.",
  params: {
    keywords: { description: "Optional comma-separated keywords; default 25 standard agent niches" },
  },
  required: [],
  exampleQuery: {},
  outputSchema: {
    type: "object",
    properties: { scanned: { type: "number" }, gaps: { type: "number" }, verdict: { type: "string" }, "gap_keywords": { "type": "array" }, "thin_keywords": { "type": "array" } },
    required: ["scanned", "gaps", "verdict"],
  },
  outputExample: {"scanned": 27, "gaps": 27, "gap_keywords": ["sms", "calendar", "whois", "ssl", "dns", "pdf", "ocr", "scrape", "sentiment", "translate", "image", "nft", "map", "ip", "barcode", "qr", "voice", "screenshot", "mlb", "nasa", "jokes", "quotes", "dictionary", "covid", "lottery", "spotify", "youtube"], "thin_keywords": [], "verdict": "27 of 27 niches have zero paid tools - market gaps: sms, calendar, whois, ssl, dns, pdf, ocr, scrape, sentiment, translate, image, nft, map, ip, barcode, qr, voice, screenshot, mlb, nasa, jokes, quotes, dictionary, covid, lottery, spotify, youtube"},
  validate(q) {
    let kws;
    if (q?.keywords != null && String(q.keywords).trim() !== "") {
      kws = String(q.keywords).split(",").map((s) => s.trim().toLowerCase().slice(0, 40)).filter((s) => s.length >= 2);
    } else {
      kws = DEFAULT_KEYWORDS.filter((k, i) => DEFAULT_KEYWORDS.indexOf(k) === i);
    }
    kws = [...new Set(kws)].slice(0, 30);
    if (!kws.length) return { ok: false, error: "no_valid_keywords", hint: "comma-separated keywords like sms,ocr" };
    return { ok: true, value: { keywords: kws } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const qk = v.keywords.join("|");
    let base = SCAN_CACHE.data;
    if (!base || Date.now() - SCAN_CACHE.at > CACHE_TTL_MS) {
      const counts = await Promise.all(
        [...DEFAULT_KEYWORDS].map(async (k) => {
          try {
            const res = await _f(CATALOG + "?q=" + encodeURIComponent(k) + "&limit=100", { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
            const d = await res.json();
            const items = Array.isArray(d && d.results) ? d.results : [];
            const paid = items.filter((i) => num(i.price_amount) > 0 && i.endpoint_url).length;
            return [k, paid];
          } catch { return [k, null]; }
        })
      );
      base = Object.fromEntries(counts);
      SCAN_CACHE.data = base;
      SCAN_CACHE.at = Date.now();
    }
    const rows = [];
    for (const k of v.keywords) {
      if (base[k] != null) { rows.push({ keyword: k, paid_listings: base[k] }); continue; }
      try {
        const res = await _f(CATALOG + "?q=" + encodeURIComponent(k) + "&limit=100", { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        const d = await res.json();
        const items = Array.isArray(d && d.results) ? d.results : [];
        const paid = items.filter((i) => num(i.price_amount) > 0 && i.endpoint_url).length;
        base[k] = paid;
        rows.push({ keyword: k, paid_listings: paid });
      } catch { rows.push({ keyword: k, paid_listings: null }); }
    }
    const resolved = rows.filter((r) => r.paid_listings != null);
    const gaps = resolved.filter((r) => r.paid_listings === 0).map((r) => r.keyword);
    const thin = resolved.filter((r) => r.paid_listings > 0 && r.paid_listings <= 2).map((r) => r.keyword);
    const verdict = resolved.length
      ? (gaps.length
          ? gaps.length + " of " + resolved.length + " niches have zero paid tools - market gaps: " + gaps.join(", ")
          : "no zero-match gaps among " + resolved.length + " niches")
        + (thin.length ? "; thin (1-2 tools): " + thin.join(", ") : "")
      : "catalog unreachable - no payment was taken" ;
    return {
      ok: true,
      result: { scanned: resolved.length, gaps: gaps.length, gap_keywords: gaps, thin_keywords: thin, verdict },
    };
  },
};
