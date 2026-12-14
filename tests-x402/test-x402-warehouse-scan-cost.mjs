// tests-x402/test-x402-warehouse-scan-cost.mjs — offline checks for x402-warehouse-scan-cost
import { warehouseScanCostTool } from "../api/_lib/x402tools/x402-warehouse-scan-cost.mjs";

const t = warehouseScanCostTool;
const base = {"queries_per_day": 1500, "avg_gb_per_query": 2.4, "price_per_tb_usd": 6.25, "days_per_month": 30, "cache_hit_pct": 20};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-warehouse-scan-cost");
ok("path", t.path === "/api/x402/x402-warehouse-scan-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-warehouse-scan-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("monthly 540", res.monthly_usd === 540);
ok("billed 86400", res.billed_gb === 86400);
ok("per query 0.012", res.cost_per_query_usd === 0.012);
ok("tune_cache", res.verdict === "tune_cache");
ok("restructure verdict", t.run({...t.validate({...base, avg_gb_per_query: 6}).value}).verdict === "restructure_queries");
ok("invalid rejected", !t.validate({queries_per_day: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
