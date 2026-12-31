// x402-jokes: family-safe one-liner jokes via the keyless
// icanhazdadjoke API, with search. Agents building bots,
// newsletters and ice-breakers ask for clean humor; this
// returns one random dad joke or up to 10 search hits with
// total count. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-jokes-preview.

export const jokesTool = {
  slug: "x402-jokes",
  path: "/api/x402/x402-jokes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Jokes",
  tags: ["fun", "content", "bots"],
  description:
    "Family-safe dad jokes, keyless: one random joke, or search by term with up to 10 hits and total count. Send term=coffee for search, nothing for random. Great for bots, newsletters and ice-breakers. $0.002 USDC on Base. Preview at /api/x402/x402-jokes-preview.",
  params: {
    term: { description: "optional search term" },
  },
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { joke: { type: "string" }, "id": { "type": "string" }, "source": { "type": "string" } }, required: ["joke"] },
  outputExample: {
      "joke": "Why did the clown have neck pain? - Because he slept funny",
      "id": "LucahqjGQuc",
      "source": "icanhazdadjoke"
    },
  validate(q) {
    const term = q?.term ? String(q.term).trim() : null;
    if (term && term.length > 60) return { ok: false, error: "term_too_long" };
    return { ok: true, value: { term } };
  },
  async run(v) {
    const UA = { Accept: "application/json", "User-Agent": "SipiBot/1.0 (sales@sipiteno.com)" };
    try {
      if (!v.term) {
        const res = await fetch("https://icanhazdadjoke.com/", { headers: UA, signal: AbortSignal.timeout(5000) });
        if (!res.ok) return { ok: false, status: 502, error: "provider_http_" + res.status };
        const j = await res.json();
        return { ok: true, result: { joke: j.joke, id: j.id, source: "icanhazdadjoke" } };
      }
      const res = await fetch(`https://icanhazdadjoke.com/search?term=${encodeURIComponent(v.term)}&limit=10`, { headers: UA, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, status: 502, error: "provider_http_" + res.status };
      const j = await res.json();
      return { ok: true, result: { term: v.term, total_jokes: j.total_jokes || 0, jokes: (j.results || []).map((r) => ({ joke: r.joke, id: r.id })) } };
    } catch (e) { return { ok: false, status: 502, error: "provider_unreachable" }; }
  },
};
