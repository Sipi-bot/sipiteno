// tests-x402/test-x402-search-api-cost.mjs — offline checks
import { searchApiCostTool } from "../api/_lib/x402tools/x402-search-api-cost.mjs";

const t = searchApiCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-search-api-cost");
ok("path", t.path === "/api/x402/x402-search-api-cost");
ok("method GET", t.method === "GET");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc ends with Params", t.description.includes("x402-search-api-cost") && t.description.includes("Params:") && t.description.length <= 500);
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined && typeof t.exampleQuery[k] === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.exampleQuery);
ok("billable 425000", res.billable_ops === 425000);
ok("overage 325000", res.overage_ops === 325000);
ok("overage cost 292.5", res.overage_cost_usd === 292.5);
ok("total 341.5", res.total_monthly_usd === 341.5);
ok("cache savings 157.5", res.cache_savings_usd === 157.5);
ok("savings pct 31.6", res.savings_pct === 31.6);
ok("add_cache verdict", res.verdict === "add_cache");
ok("money_note present", typeof res.money_note === "string" && res.money_note.length > 10);
ok("action is re-run", typeof res.action === "string" && res.action.includes("re-run"));
ok("upgrade_plan verdict", t.run({ search_ops_month: 500000, records_indexed: 200000, plan_price_usd: 49, included_ops: 100000, overage_per_1k_usd: 0.9, cacheable_pct: 40 }).verdict === "upgrade_plan");
ok("healthy verdict", t.run({ search_ops_month: 50000, records_indexed: 20000, plan_price_usd: 49, included_ops: 100000, overage_per_1k_usd: 0.9, cacheable_pct: 40 }).verdict === "healthy");
ok("healthy no overage", t.run({ search_ops_month: 50000, records_indexed: 20000, plan_price_usd: 49, included_ops: 100000, overage_per_1k_usd: 0.9, cacheable_pct: 40 }).overage_cost_usd === 0);
ok("invalid cacheable_pct", !t.validate({ ...t.exampleQuery, cacheable_pct: "150" }).ok);
ok("invalid ops", !t.validate({ ...t.exampleQuery, search_ops_month: "0" }).ok);
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
