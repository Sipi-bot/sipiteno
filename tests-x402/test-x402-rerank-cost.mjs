// Unit checks for x402-rerank-cost (RAG reranker bill economics).
// Run: node tests-x402/test-x402-rerank-cost.mjs
import { rerankCostTool as t } from "../api/_lib/x402tools/x402-rerank-cost.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

const ex = { queries_per_day: "2000", candidates_per_query: "20", avg_doc_tokens: "400", avg_query_tokens: "50", rerank_usd_per_mtok: "1", llm_in_usd_per_mtok: "2.5", top_n: "5", days_per_month: "30" };

// validation
ok(t.validate(ex).ok === true, "valid input accepted");
ok(t.validate({ ...ex, queries_per_day: undefined }).error === "queries_per_day_required", "missing queries_per_day rejected");
ok(t.validate({ ...ex, candidates_per_query: "0" }).error === "candidates_per_query_invalid", "zero candidates rejected");
ok(t.validate({ ...ex, top_n: "25" }).error === "top_n_invalid", "top_n above candidates rejected");
ok(t.validate({ ...ex, top_n: "0" }).error === "top_n_invalid", "zero top_n rejected");
ok(t.validate({ ...ex, rerank_usd_per_mtok: "0" }).error === "rerank_usd_per_mtok_invalid", "zero rerank price rejected");
ok(t.validate({ ...ex, days_per_month: "32" }).error === "days_per_month_invalid", "32 days rejected");

// math: 2000/day, 20 candidates, 400-tok docs, 50-tok queries, $1 rerank, $2.5 LLM, top 5, 30d
// -> 60000 queries; 8050 tok/query; 483M tok/mo; rerank $483; context 1200 -> 300;
//    savings 900; net -417; share 61.6922%; saved ctx 6000 tok/query; half-K 241.5
let r = (await t.run(t.validate(ex).value)).result;
ok(r.queries_month === 60000 && r.rerank_tokens_per_query === 8050 && r.rerank_tokens_month === 483000000, "token math 8050/query, 483M/mo, 60000 queries");
ok(r.rerank_month_usd === 483 && r.per_query_usd === 0.0081, "rerank bill 483, 0.0081 per query");
ok(r.no_rerank_context_usd === 1200 && r.with_rerank_context_usd === 300 && r.context_savings_usd === 900, "context 1200 -> 300, savings 900");
ok(r.rerank_net_usd === -417 && /rerank-pays/.test(r.headline), "rerank-pays branch at net -417");
ok(r.rerank_share_pct === 61.6858 && r.context_tokens_saved_per_query === 6000 && r.half_k_rerank_usd === 241.5, "share 61.6858, 6000 ctx tok saved, half-K 241.5");

// prefilter branch: 100/day, 30 candidates, $2 rerank, $1 LLM -> rerank 72.3, savings 30, net 42.3
r = (await t.run(t.validate({ queries_per_day: "100", candidates_per_query: "30", avg_doc_tokens: "400", avg_query_tokens: "50", rerank_usd_per_mtok: "2", llm_in_usd_per_mtok: "1", top_n: "5", days_per_month: "30" }).value)).result;
ok(r.rerank_month_usd === 72.3 && r.context_savings_usd === 30 && r.rerank_net_usd === 42.3 && /prefilter-first/.test(r.headline), "prefilter-first branch at 30 candidates, net 42.3");

// noise branch: 50/day, 10 candidates, 300-tok docs, $0.5 -> bill 2.2725 < 10
r = (await t.run(t.validate({ queries_per_day: "50", candidates_per_query: "10", avg_doc_tokens: "300", avg_query_tokens: "30", rerank_usd_per_mtok: "0.5", llm_in_usd_per_mtok: "2.5", top_n: "5", days_per_month: "30" }).value)).result;
ok(r.rerank_month_usd === 2.2725 && /noise/.test(r.headline), "noise branch under $10/mo");

// rerank-costs-more branch: 100/day, 10 candidates, 500-tok docs, $3 rerank, $0.5 LLM -> net 43.95
r = (await t.run(t.validate({ queries_per_day: "100", candidates_per_query: "10", avg_doc_tokens: "500", avg_query_tokens: "50", rerank_usd_per_mtok: "3", llm_in_usd_per_mtok: "0.5", top_n: "8", days_per_month: "30" }).value)).result;
ok(r.rerank_month_usd === 45.45 && r.context_savings_usd === 1.5 && r.rerank_net_usd === 43.95 && /rerank-costs-more/.test(r.headline), "rerank-costs-more branch at 10 candidates, net 43.95");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
