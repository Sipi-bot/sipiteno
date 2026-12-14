// tests-x402/test-x402-vector-search-cost.mjs — offline checks for x402-vector-search-cost
import { vectorSearchCostTool } from "../api/_lib/x402tools/x402-vector-search-cost.mjs";

const t = vectorSearchCostTool;
const base = {"queries_per_month": 2000000, "price_per_million_queries_usd": 8.0, "storage_gb": 12, "price_per_gb_month_usd": 0.25, "reindexes_per_month": 2};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-vector-search-cost");
ok("path", t.path === "/api/x402/x402-vector-search-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-vector-search-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("query 16", res.query_cost_usd === 16);
ok("storage 9", res.storage_cost_usd === 9);
ok("total 25", res.total_monthly_usd === 25);
ok("search_healthy", res.verdict === "search_healthy");
ok("batch verdict", t.run({...t.validate({...base, queries_per_month: 90000000}).value}).verdict === "batch_queries");
ok("invalid rejected", !t.validate({queries_per_month: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
