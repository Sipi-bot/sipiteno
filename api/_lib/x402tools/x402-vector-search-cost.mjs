// x402-vector-search-cost: Pinecone/Algolia-bill-shock analog for agentic
// economy - what does agent RAG search cost? Query volume + embedding storage
// against per-million and per-GB pricing, with batch_queries / cache_embeddings
// / search_cheap verdict.

const round = (n, p) => Math.round(n * 10 ** p) / 10 ** p;

function vectorSearchCost(v) {
  const query_cost_usd = round((v.queries_per_month / 1000000) * v.price_per_million_queries_usd, 2);
  const storage_cost_usd = round(v.storage_gb * v.price_per_gb_month_usd * (1 + v.reindexes_per_month), 2);
  const total_monthly_usd = round(query_cost_usd + storage_cost_usd, 2);
  const per_query_usd = round(total_monthly_usd / v.queries_per_month, 6);
  let verdict;
  if (total_monthly_usd > 500) verdict = "batch_queries";
  else if (total_monthly_usd > 100) verdict = "cache_embeddings";
  else verdict = "search_healthy";
  const copy = {
    batch_queries: {
      money_note: "vector search: the bill passed five hundred - agents are issuing one-off queries that could be batched or deduped",
      action: "batch similar lookups and dedupe repeated questions at the router layer before any index surgery",
    },
    cache_embeddings: {
      money_note: "vector search: real money in the low hundreds - embedding cache misses are the cheapest fix",
      action: "cache embedding vectors for repeated inputs and raise top-k reuse before touching the index",
    },
    search_healthy: {
      money_note: "vector search: pocket change at this query volume - not worth engineering time",
      action: "no action needed; re-check after any agent rollout that multiplies retrieval volume",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${per_query_usd.toFixed(6)} USD/query, ${v.storage_gb} GB stored)`;
  return {
    query_cost_usd,
    storage_cost_usd,
    total_monthly_usd,
    per_query_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const vectorSearchCostTool = {
  slug: "x402-vector-search-cost",
  path: "/api/x402/x402-vector-search-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Vector Search Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-vector-search-cost: what does agent RAG retrieval cost? Query volume x per-million pricing plus embedding storage x per-GB with reindex multiplier, returning total monthly USD and per-query cost with batch_queries / cache_embeddings / search_healthy. Params: queries_per_month=, price_per_million_queries_usd= (required), storage_gb=, price_per_gb_month_usd=, reindexes_per_month=. Deterministic math, no account, $0.002 on Base.",
  params: {
    queries_per_month: { description: "vector queries per month, required" },
    price_per_million_queries_usd: { description: "price per 1M queries, required" },
    storage_gb: { description: "index storage in GB, default 0" },
    price_per_gb_month_usd: { description: "storage price per GB-month, default 0.25" },
    reindexes_per_month: { description: "full reindex events per month (multiplies storage), default 0" },
  },
  required: ["queries_per_month", "price_per_million_queries_usd"],
  exampleQuery: {
    queries_per_month: "2000000",
    price_per_million_queries_usd: "8.00",
    storage_gb: "12",
    price_per_gb_month_usd: "0.25",
    reindexes_per_month: "2",
  },
  outputSchema: { type: "object", properties: { query_cost_usd: { type: "number" }, storage_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_query_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_query_usd"] },
  outputExample: {
    query_cost_usd: 16,
    storage_cost_usd: 9,
    total_monthly_usd: 25,
    per_query_usd: 0.000013,
    verdict: "search_healthy",
    money_note: "vector search: pocket change at this query volume - not worth engineering time",
    headline: "search_healthy: 25.00 USD/month (0.000013 USD/query, 12 GB stored)",
    action: "no action needed; re-check after any agent rollout that multiplies retrieval volume",
  },
  validate(q) {
    const queries_per_month = Number(q?.queries_per_month);
    if (!Number.isFinite(queries_per_month) || queries_per_month < 1) return { ok: false, error: "QUERIES_PER_MONTH_INVALID (number >= 1)" };
    const price_per_million_queries_usd = Number(q.price_per_million_queries_usd);
    if (!Number.isFinite(price_per_million_queries_usd) || price_per_million_queries_usd <= 0) return { ok: false, error: "PRICE_PER_MILLION_QUERIES_USD_INVALID (positive number)" };
    const storage_gb = q.storage_gb !== undefined && q.storage_gb !== "" ? Number(q.storage_gb) : 0;
    if (!Number.isFinite(storage_gb) || storage_gb < 0) return { ok: false, error: "STORAGE_GB_INVALID (number >= 0)" };
    const price_per_gb_month_usd = q.price_per_gb_month_usd !== undefined && q.price_per_gb_month_usd !== "" ? Number(q.price_per_gb_month_usd) : 0.25;
    if (!Number.isFinite(price_per_gb_month_usd) || price_per_gb_month_usd < 0) return { ok: false, error: "PRICE_PER_GB_MONTH_USD_INVALID (number >= 0)" };
    const reindexes_per_month = q.reindexes_per_month !== undefined && q.reindexes_per_month !== "" ? Number(q.reindexes_per_month) : 0;
    if (!Number.isInteger(reindexes_per_month) || reindexes_per_month < 0) return { ok: false, error: "REINDEXES_PER_MONTH_INVALID (integer >= 0)" };
    return { ok: true, value: { queries_per_month, price_per_million_queries_usd, storage_gb, price_per_gb_month_usd, reindexes_per_month } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return vectorSearchCost(w.value);
  },
};

export default vectorSearchCostTool;
