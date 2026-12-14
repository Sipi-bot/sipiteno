// Crypto News Feed: per-call latest crypto news from Cointelegraph, Decrypt and The Block RSS, keyless.
// Optional q filter: charged only when at least one item is returned.

const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/rss+xml, application/xml, text/xml" };
const FEEDS = [
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
];

function parseDate(str) {
  const t = Date.parse(str || "");
  return isFinite(t) ? new Date(t).toISOString() : null;
}

function text(s) {
  if (!s) return null;
  const out = String(s).replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ").trim();
  return out.length > 180 ? out.slice(0, 177) + "..." : out || null;
}

async function fetchFeed(feed, fetchImpl) {
  const res = await fetchImpl(feed.url, { signal: AbortSignal.timeout(12000), headers: UA });
  if (!res.ok) throw new Error(`${feed.source}_${res.status}`);
  const xml = await res.text();
  const items = [];
  const itemBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of itemBlocks.slice(0, 15)) {
    const title = (block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i) || [])[1];
    const link = (block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i) || [])[1];
    const pub = (block.match(/<pubDate>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/pubDate>/i) || [])[1];
    const desc = (block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i) || [])[1];
    if (title) items.push({ title: title.trim(), source: feed.source, link: link ? link.trim().split("?utm")[0] : null, published_at: parseDate(pub), summary: text(desc) });
  }
  return items;
}

export const cryptoNewsTool = {
  slug: "crypto-news",
  path: "/api/x402/crypto-news",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Crypto News",
  tags: ["crypto", "news", "crypto-news", "feed", "trading", "agents", "market"],
  description:
    "Per-call latest crypto news pulled from Cointelegraph, Decrypt and The Block RSS feeds: headlines with source, summary, link and publish time, newest first, optionally filtered by a search term. Keyless, no API key. Charged only when at least one item is returned. $0.005 USDC on Base. Free preview at /api/x402/crypto-news-preview.",
  params: {
    q: { description: "Optional filter term, e.g. ethereum, bitcoin etf, stablecoin" },
  },
  required: [],
  exampleQuery: { q: "ethereum" },
  outputSchema: {
    type: "object",
    properties: { items: { type: "array" }, "query": { "type": "string" }, "count": { "type": "number" }, "sources": { "type": "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["items"],
  },
  outputExample: {
      "query": "ethereum",
      "count": 4,
      "sources": [
        "Cointelegraph",
        "Decrypt",
        "The Block"
      ],
      "items": [
        {
          "title": "Vitalik Buterin: Crypto Lets You &#39;Choose Your Own Reversibility&#39;",
          "source": "Decrypt",
          "link": "https://decrypt.co/385038/vitalik-buterin-crypto-lets-you-choose-your-own-reversibility",
          "published_at": "2026-12-14T11:08:52.000Z",
          "summary": "Ethereum&#39;s co-founder said banks&#39; power to reverse payments protects users less than people think, and crypto can offer clearer guarantees."
        },
        {
          "title": "Vitalik ‘not selling,’ OG Bitcoin devs back urgent fork and P-521: Hodler’s Digest",
          "source": "Cointelegraph",
          "link": "https://cointelegraph.com/magazine/vitalik-not-selling-og-bitcoin-devs-back-urgent-fork-and-p-521-hodlers-digest",
          "published_at": "2026-12-13T23:16:27.000Z",
          "summary": "Vitalik Buterin is willing to risk his net worth on Ethereum vanquishing the AI threat, while two of Bitcoin’s most important contributors stressed the need for speed and P-521."
        },
        {
          "title": "What Are Hash-Based Signatures? Crypto&#39;s Back-to-Basics Quantum Fix",
          "source": "Decrypt",
          "link": "https://decrypt.co/resources/what-are-hash-based-signatures-cryptos-back-to-basics-quantum-fix",
          "published_at": "2026-12-13T15:01:03.000Z",
          "summary": "Hash-based signatures rely only on hash functions to resist quantum attacks. Zcash, Ethereum and Bitcoin developers all want to use them."
        },
        {
          "title": "Morning Minute: Crypto’s Race to Post-Quantum Accelerates",
          "source": "Decrypt",
          "link": "https://decrypt.co/385003/morning-minute-cryptos-race-to-post-quantum-accelerates",
          "published_at": "2026-12-11T13:33:44.000Z",
          "summary": "Coinbase shared new details on its post-quantum plans, and Ethereum devs are sacrificing roadmap features to push post-quantum faster."
        }
      ],
      "source": "Cointelegraph, Decrypt and The Block RSS",
      "note": "Charged only when at least one item is returned."
    },
  validate(q) {
    const term = String(q?.q ?? "").trim();
    if (term.length > 120) return { ok: false, error: "invalid_query", hint: "filter term under 120 chars" };
    return { ok: true, value: { q: term } };
  },
  async run({ q }, { fetch: fetchImpl }) {
    const settled = await Promise.allSettled(FEEDS.map((f) => fetchFeed(f, fetchImpl)));
    let items = [];
    const sources = [];
    for (const s of settled) {
      if (s.status === "fulfilled" && s.value.length > 0) { items = items.concat(s.value); sources.push(s.value[0].source); }
    }
    if (items.length === 0) {
      return { ok: false, status: 502, error: "feeds_unavailable", note: "no payment was taken" };
    }
    const term = (q || "").toLowerCase();
    if (term) items = items.filter((i) => (i.title + " " + (i.summary || "")).toLowerCase().includes(term));
    if (items.length === 0) {
      return { ok: false, status: 404, error: "no_matching_news", note: "no payment was taken", hint: "try a broader term or omit q" };
    }
    items.sort((a, b) => (b.published_at || "").localeCompare(a.published_at || ""));
    items = items.slice(0, 15);
    return {
      ok: true,
      result: {
        query: q || null,
        count: items.length,
        sources,
        items,
        source: "Cointelegraph, Decrypt and The Block RSS",
        note: "Charged only when at least one item is returned.",
      },
    };
  },
};
