// x402-rerank-cost: the economics of a reranker inside a RAG pipeline. A
// cross-encoder reranker reads the query plus every candidate chunk the vector
// search hands it, so the rerank bill scales with candidates_per_query x doc
// tokens, while the payoff is a smaller top_n context fed to the LLM. This tool
// prices the monthly rerank bill, the context-input bill with and without
// reranking, the net (context savings minus rerank cost), and the exact bill if
// candidates are halved. Verdicts: noise, prefilter-first, rerank-pays,
// rerank-costs-more. Deterministic. Offline arithmetic. Send queries_per_day=,
// candidates_per_query=, avg_doc_tokens=, avg_query_tokens=,
// rerank_usd_per_mtok=, llm_in_usd_per_mtok=, top_n=, days_per_month=. $0.002
// USDC on Base. Preview at /api/x402/x402-rerank-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const rerankCostTool = {
  slug: "x402-rerank-cost",
  path: "/api/x402/x402-rerank-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Rerank Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-rerank-cost RAG reranker bill economics: a cross-encoder reads the query plus every candidate chunk, so the bill scales with candidates x doc tokens while the payoff is a smaller top_n LLM context. Prices the monthly rerank bill, context-input bill with and without rerank, the net, and the halve-the-candidates cut. Verdicts: noise / prefilter-first / rerank-pays / rerank-costs-more. Deterministic. Offline arithmetic. $0.002 on Base. Preview at /api/x402/x402-rerank-cost-preview.",
  params: {
    queries_per_day: { description: "RAG queries per day, whole number" },
    candidates_per_query: { description: "candidate chunks the reranker reads per query" },
    avg_doc_tokens: { description: "average tokens per candidate chunk" },
    avg_query_tokens: { description: "average tokens per query" },
    rerank_usd_per_mtok: { description: "reranker price per 1M tokens, USD" },
    llm_in_usd_per_mtok: { description: "LLM context-input price per 1M tokens, USD" },
    top_n: { description: "chunks fed to the LLM after reranking, whole number" },
    days_per_month: { description: "querying days per month, whole number" },
  },
  required: ["queries_per_day", "candidates_per_query", "avg_doc_tokens", "avg_query_tokens", "rerank_usd_per_mtok", "llm_in_usd_per_mtok", "top_n", "days_per_month"],
  exampleQuery: { queries_per_day: "2000", candidates_per_query: "20", avg_doc_tokens: "400", avg_query_tokens: "50", rerank_usd_per_mtok: "1", llm_in_usd_per_mtok: "2.5", top_n: "5", days_per_month: "30" },
  outputSchema: { type: "object", properties: { queries_month: { type: "number" }, rerank_tokens_per_query: { type: "number" }, rerank_tokens_month: { type: "number" }, rerank_month_usd: { type: "number" }, per_query_usd: { type: "number" }, no_rerank_context_usd: { type: "number" }, with_rerank_context_usd: { type: "number" }, context_savings_usd: { type: "number" }, rerank_net_usd: { type: "number" }, rerank_share_pct: { type: "number" }, context_tokens_saved_per_query: { type: "number" }, half_k_rerank_usd: { type: "number" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } } },
  outputExample: {
    queries_month: 60000,
    rerank_tokens_per_query: 8050,
    rerank_tokens_month: 483000000,
    rerank_month_usd: 483,
    per_query_usd: 0.008,
    no_rerank_context_usd: 1200,
    with_rerank_context_usd: 300,
    context_savings_usd: 900,
    rerank_net_usd: -417,
    rerank_share_pct: 61.6858,
    context_tokens_saved_per_query: 6000,
    half_k_rerank_usd: 241.5,
    money_note: "2000 queries x 30 days = 60000 queries; cross-encoder reads 8050 tok per query (50 query + 20 x 400 doc); rerank bill $483/mo; LLM context 8000 -> 2000 tok per query: $1200 -> $300/mo; savings $900 vs rerank $483 = net -$417/mo",
    headline: "rerank-pays: $900/mo of context savings against a $483/mo rerank bill (net -$417/mo)",
    action: "keep the reranker: shrinking the context from 20 to 5 chunks saves $900/mo of LLM input, which covers the $483/mo rerank bill with $417/mo to spare",
  },
  validate(q) {
    const out = {};
    for (const k of ["queries_per_day", "candidates_per_query", "avg_doc_tokens", "avg_query_tokens", "rerank_usd_per_mtok", "llm_in_usd_per_mtok", "top_n", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.queries_per_day) || out.queries_per_day < 1) return { ok: false, error: "queries_per_day_invalid" };
    if (!Number.isInteger(out.candidates_per_query) || out.candidates_per_query < 1 || out.candidates_per_query > 200) return { ok: false, error: "candidates_per_query_invalid" };
    if (out.avg_doc_tokens < 1 || out.avg_doc_tokens > 100000) return { ok: false, error: "avg_doc_tokens_invalid" };
    if (out.avg_query_tokens < 1 || out.avg_query_tokens > 100000) return { ok: false, error: "avg_query_tokens_invalid" };
    if (out.rerank_usd_per_mtok <= 0) return { ok: false, error: "rerank_usd_per_mtok_invalid" };
    if (out.llm_in_usd_per_mtok <= 0) return { ok: false, error: "llm_in_usd_per_mtok_invalid" };
    if (!Number.isInteger(out.top_n) || out.top_n < 1 || out.top_n > out.candidates_per_query) return { ok: false, error: "top_n_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const queriesMonth = v.queries_per_day * v.days_per_month;
    const rerankTokPerQuery = v.avg_query_tokens + v.candidates_per_query * v.avg_doc_tokens;
    const rerankTokMonth = queriesMonth * rerankTokPerQuery;
    const rerankUsd = r4((rerankTokMonth / 1e6) * v.rerank_usd_per_mtok);
    const perQueryUsd = r4(rerankUsd / queriesMonth);
    const noRerankCtxUsd = r4(((queriesMonth * v.candidates_per_query * v.avg_doc_tokens) / 1e6) * v.llm_in_usd_per_mtok);
    const withRerankCtxUsd = r4(((queriesMonth * v.top_n * v.avg_doc_tokens) / 1e6) * v.llm_in_usd_per_mtok);
    const ctxSavingsUsd = r4(Math.max(0, noRerankCtxUsd - withRerankCtxUsd));
    const rerankNetUsd = r4(rerankUsd - ctxSavingsUsd);
    const rerankSharePct = rerankUsd + withRerankCtxUsd > 0 ? r4((rerankUsd / (rerankUsd + withRerankCtxUsd)) * 100) : 0;
    const ctxTokSavedPerQuery = (v.candidates_per_query - v.top_n) * v.avg_doc_tokens;
    const halfKRerankUsd = r4(rerankUsd / 2);
    let headline, action;
    if (rerankUsd < 10) {
      headline = `noise: $${rerankUsd}/mo rerank bill for ${queriesMonth} queries (${r4(perQueryUsd * 1000)} milli-USD per query)`;
      action = `under $10/mo the reranker is not worth optimizing; revisit if query volume, candidates per query or the rerank token price grows`;
    } else if (v.candidates_per_query >= 15 && rerankNetUsd >= 0) {
      headline = `prefilter-first: ${v.candidates_per_query} candidates per query drive a $${rerankUsd}/mo rerank bill that outweighs the $${ctxSavingsUsd}/mo context savings (net +$${rerankNetUsd}/mo)`;
      action = `pre-filter candidates with the vector score before the cross-encoder: halving candidates cuts the rerank bill exactly in half to $${halfKRerankUsd}/mo while top_n ${v.top_n} keeps the answer quality`;
    } else if (rerankNetUsd < 0) {
      headline = `rerank-pays: $${ctxSavingsUsd}/mo of context savings against a $${rerankUsd}/mo rerank bill (net -$${r4(Math.abs(rerankNetUsd))}/mo)`;
      action = `keep the reranker: shrinking the context from ${v.candidates_per_query} to ${v.top_n} chunks saves $${ctxSavingsUsd}/mo of LLM input, which covers the $${rerankUsd}/mo rerank bill with $${r4(Math.abs(rerankNetUsd))}/mo to spare`;
    } else {
      headline = `rerank-costs-more: the $${rerankUsd}/mo rerank bill exceeds the $${ctxSavingsUsd}/mo context it saves (net +$${rerankNetUsd}/mo)`;
      action = `at ${v.candidates_per_query} candidates the cross-encoder reads more than it trims; drop the reranker or rerank a pre-filtered top half for $${halfKRerankUsd}/mo and re-measure the net`;
    }
    return { ok: true, result: {
      queries_month: queriesMonth,
      rerank_tokens_per_query: rerankTokPerQuery,
      rerank_tokens_month: rerankTokMonth,
      rerank_month_usd: rerankUsd,
      per_query_usd: perQueryUsd,
      no_rerank_context_usd: noRerankCtxUsd,
      with_rerank_context_usd: withRerankCtxUsd,
      context_savings_usd: ctxSavingsUsd,
      rerank_net_usd: rerankNetUsd,
      rerank_share_pct: rerankSharePct,
      context_tokens_saved_per_query: ctxTokSavedPerQuery,
      half_k_rerank_usd: halfKRerankUsd,
      money_note: `${v.queries_per_day} queries x ${v.days_per_month} days = ${queriesMonth} queries; cross-encoder reads ${rerankTokPerQuery} tok per query (${v.avg_query_tokens} query + ${v.candidates_per_query} x ${v.avg_doc_tokens} doc); rerank bill $${rerankUsd}/mo; LLM context ${v.candidates_per_query * v.avg_doc_tokens} -> ${v.top_n * v.avg_doc_tokens} tok per query: $${noRerankCtxUsd} -> $${withRerankCtxUsd}/mo; savings $${ctxSavingsUsd} vs rerank $${rerankUsd} = net ${rerankNetUsd < 0 ? "-" : "+"}$${r4(Math.abs(rerankNetUsd))}/mo`,
      headline,
      action,
    } };
  },
};
