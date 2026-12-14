// Unit checks for x402-embed-bill (tool #252). Run: node tests-x402/test-embed-bill.mjs
import { embedBillTool as t } from "../api/_lib/x402tools/x402-embed-bill.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };
const V = { docs_tokens: "50000000", reembed_pct: "10", queries_per_day: "5000", query_tokens: "40", usd_per_mtok: "0.02", days_per_month: "30" };

// description discipline
ok(t.description.length <= 500, `description ${t.description.length} <= 500`);
ok(t.description.includes("x402-embed-bill") && t.description.includes("docs_tokens=") && t.description.includes("$0.002"), "description carries slug, param= SEO and price");

// validation
ok(t.validate(V).ok === true, "valid input accepted");
ok(t.validate({ ...V, days_per_month: undefined }).error === "days_per_month_required", "missing days_per_month rejected");
ok(t.validate({ ...V, reembed_pct: "101" }).error === "reembed_pct_invalid", "reembed_pct > 100 rejected");
ok(t.validate({ ...V, docs_tokens: "500.5" }).error === "docs_tokens_invalid", "fractional corpus tokens rejected");
ok(t.validate({ ...V, usd_per_mtok: "0" }).error === "usd_per_mtok_invalid", "zero embedding price rejected");
ok(t.validate({ ...V, queries_per_day: "0" }).error === "queries_per_day_invalid", "zero query stream rejected");

// T1 balanced: 50M docs x 10% = 5M tok = $0.1; 5000/day x 40 tok x 30d = 6M tok = $0.12; total $0.22
let r = (await t.run(t.validate(V).value)).result;
ok(r.corpus_month_usd === 0.1 && r.query_month_usd === 0.12 && r.total_month_usd === 0.22, "balanced-case bills 0.1 + 0.12 = 0.22");
ok(r.corpus_share_pct === 45.4545 && r.query_share_pct === 54.5455 && /balanced/.test(r.headline), "balanced verdict at 45.4545/54.5455 shares");

// T2 re-embed deltas: 100M docs x 80% = 80M tok = $1.6; 100/day x 30 tok x 30d = 90k tok = $0.0018; total 1.6018
r = (await t.run(t.validate({ docs_tokens: "100000000", reembed_pct: "80", queries_per_day: "100", query_tokens: "30", usd_per_mtok: "0.02", days_per_month: "30" }).value)).result;
ok(r.corpus_month_usd === 1.6 && r.query_month_usd === 0.0018 && r.total_month_usd === 1.6018, "corpus-heavy math 1.6 + 0.0018 = 1.6018");
ok(r.corpus_share_pct === 99.8876 && r.query_share_pct === 0.1124 && /re-embed deltas/.test(r.headline), "re-embed-deltas verdict at 99.8876% corpus share");

// T3 cache query embeds: 10M docs x 5% = 0.5M tok = $0.01; 20000/day x 50 tok x 30d = 30M tok = $0.6; total 0.61
r = (await t.run(t.validate({ docs_tokens: "10000000", reembed_pct: "5", queries_per_day: "20000", query_tokens: "50", usd_per_mtok: "0.02", days_per_month: "30" }).value)).result;
ok(r.total_month_usd === 0.61 && r.query_share_pct === 98.3607, "query-heavy total 0.61, share 98.3607");
ok(/cache query embeds/.test(r.headline), "cache-query verdict on query-dominated bill");

// T4 zero-refresh edge: corpus bill 0, query share 100
r = (await t.run(t.validate({ docs_tokens: "2000000", reembed_pct: "0", queries_per_day: "100", query_tokens: "30", usd_per_mtok: "0.01", days_per_month: "30" }).value)).result;
ok(r.corpus_month_usd === 0 && r.query_share_pct === 100 && /cache query embeds/.test(r.headline), "zero re-embed rate: corpus bill 0, cache verdict");

// T5 boundary: shares exactly 70/30 -> re-embed deltas (>= 70)
r = (await t.run(t.validate({ docs_tokens: "35000000", reembed_pct: "100", queries_per_day: "1000", query_tokens: "500", usd_per_mtok: "0.02", days_per_month: "30" }).value)).result;
ok(r.corpus_share_pct === 70 && r.query_share_pct === 30 && /re-embed deltas/.test(r.headline), "boundary 70% corpus share triggers re-embed-deltas");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
