// x402-embed-bill: the embedding bill of a RAG stack. Re-embedding the whole
// vector index re-bills every stored token at the embedding rate, while the
// query stream bills per search and often re-embeds the same question many
// times a day. This tool prices the monthly corpus-refresh bill and the
// monthly query-embed bill, shows their shares, and verdicts: re-embed
// deltas / cache query embeds / balanced. Offline arithmetic. Send
// docs_tokens=, reembed_pct=, queries_per_day=, query_tokens=,
// usd_per_mtok=, days_per_month=. $0.002 USDC on Base. Preview at
// /api/x402/x402-embed-bill-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const embedBillTool = {
  slug: "x402-embed-bill",
  path: "/api/x402/x402-embed-bill",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Embed Bill",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-embed-bill Embedding bill for a RAG stack: prices the monthly corpus re-embed policy plus the query-embed stream. Re-embedding the whole index re-bills stored text; queries bill per search. Shows both monthly bills, their shares, verdicts: re-embed deltas / cache query embeds / balanced. Send docs_tokens=, reembed_pct=, queries_per_day=, query_tokens=, usd_per_mtok=, days_per_month=. $0.002 on Base.",
  params: {
    docs_tokens: { description: "total tokens in the embedded corpus, whole number" },
    reembed_pct: { description: "percent of the corpus re-embedded per month, 0-100" },
    queries_per_day: { description: "embed queries per day, whole number" },
    query_tokens: { description: "tokens per query embedding" },
    usd_per_mtok: { description: "embedding price per 1M tokens, USD" },
    days_per_month: { description: "serving days per month, whole number" },
  },
  required: ["docs_tokens", "reembed_pct", "queries_per_day", "query_tokens", "usd_per_mtok", "days_per_month"],
  exampleQuery: { docs_tokens: "50000000", reembed_pct: "10", queries_per_day: "5000", query_tokens: "40", usd_per_mtok: "0.02", days_per_month: "30" },
  outputSchema: { type: "object", properties: { total_month_usd: { type: "number" }, "docs_tokens": { "type": "number" }, "reembed_pct": { "type": "number" }, "corpus_tokens_month": { "type": "number" }, "corpus_month_usd": { "type": "number" }, "query_tokens_month": { "type": "number" }, "query_month_usd": { "type": "number" }, "corpus_share_pct": { "type": "number" }, "query_share_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "docs_tokens": 50000000,
      "reembed_pct": 10,
      "corpus_tokens_month": 5000000,
      "corpus_month_usd": 0.1,
      "query_tokens_month": 6000000,
      "query_month_usd": 0.12,
      "total_month_usd": 0.22,
      "corpus_share_pct": 45.4545,
      "query_share_pct": 54.5455,
      "money_note": "50M doc tokens x 10% re-embed = 5M tok = $0.1/mo corpus; 5,000 q/day x 40 tok x 30d = 6M tok = $0.12/mo queries; total $0.22/mo",
      "headline": "balanced: corpus refresh $0.1/mo (45.4545%) and query embeds $0.12/mo (54.5455%) share the $0.22/mo bill",
      "action": "no single lever to pull at $0.22/mo; revisit when the corpus change rate or search volume doubles, and batch re-embeds off-peak to ride cheaper capacity"
    },
  validate(q) {
    const out = {};
    for (const k of ["docs_tokens", "reembed_pct", "queries_per_day", "query_tokens", "usd_per_mtok", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.docs_tokens) || out.docs_tokens < 1) return { ok: false, error: "docs_tokens_invalid" };
    if (out.reembed_pct > 100) return { ok: false, error: "reembed_pct_invalid" };
    if (!Number.isInteger(out.queries_per_day) || out.queries_per_day < 1) return { ok: false, error: "queries_per_day_invalid" };
    if (!Number.isInteger(out.query_tokens) || out.query_tokens < 1) return { ok: false, error: "query_tokens_invalid" };
    if (out.usd_per_mtok <= 0) return { ok: false, error: "usd_per_mtok_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const corpusTokensMonth = v.docs_tokens * (v.reembed_pct / 100);
    const corpusUsd = r4((corpusTokensMonth / 1e6) * v.usd_per_mtok);
    const queryTokensMonth = v.queries_per_day * v.days_per_month * v.query_tokens;
    const queryUsd = r4((queryTokensMonth / 1e6) * v.usd_per_mtok);
    const total = r4(corpusUsd + queryUsd);
    const corpusShare = total > 0 ? r4((corpusUsd / total) * 100) : 0;
    const queryShare = total > 0 ? r4((queryUsd / total) * 100) : 0;
    let headline, action;
    if (corpusShare >= 70) {
      headline = `re-embed deltas: the corpus refresh is ${corpusShare}% of the $${total}/mo bill; re-embedding ${v.docs_tokens.toLocaleString("en-US")} stored tokens bills $${corpusUsd}/mo while the query stream costs only $${queryUsd}/mo`;
      action = `store the vectors and embed only new or changed chunks: unchanged text never needs a second bill, and a refresh capped near your real change rate pulls the corpus line toward $${r4(corpusUsd * 0.2)}/mo`;
    } else if (queryShare >= 70) {
      headline = `cache query embeds: the query stream is ${queryShare}% of the $${total}/mo bill; ${v.queries_per_day.toLocaleString("en-US")} searches/day at ${v.query_tokens} tokens re-bill the same questions over and over`;
      action = `keep a vector cache keyed by normalized query text: repeated questions become lookups instead of embed calls, and the $${queryUsd}/mo query line shrinks toward the truly-new share while the $${corpusUsd}/mo corpus line stays flat`;
    } else {
      headline = `balanced: corpus refresh $${corpusUsd}/mo (${corpusShare}%) and query embeds $${queryUsd}/mo (${queryShare}%) share the $${total}/mo bill`;
      action = `no single lever to pull at $${total}/mo; revisit when the corpus change rate or search volume doubles, and batch re-embeds off-peak to ride cheaper capacity`;
    }
    return { ok: true, result: {
      docs_tokens: v.docs_tokens,
      reembed_pct: v.reembed_pct,
      corpus_tokens_month: corpusTokensMonth,
      corpus_month_usd: corpusUsd,
      query_tokens_month: queryTokensMonth,
      query_month_usd: queryUsd,
      total_month_usd: total,
      corpus_share_pct: corpusShare,
      query_share_pct: queryShare,
      money_note: `${(v.docs_tokens / 1e6).toLocaleString("en-US")}M doc tokens x ${v.reembed_pct}% re-embed = ${(corpusTokensMonth / 1e6).toLocaleString("en-US")}M tok = $${corpusUsd}/mo corpus; ${v.queries_per_day.toLocaleString("en-US")} q/day x ${v.query_tokens} tok x ${v.days_per_month}d = ${(queryTokensMonth / 1e6).toLocaleString("en-US")}M tok = $${queryUsd}/mo queries; total $${total}/mo`,
      headline,
      action,
    } };
  },
};
