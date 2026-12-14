// tests-x402/test-x402-agent-olap-cost.mjs — offline checks for x402-agent-olap-cost
import { olapCostTool } from "../api/_lib/x402tools/x402-agent-olap-cost.mjs";

const t = olapCostTool;
const base = {"queries_per_month": 100000, "credits_per_query": 0.5, "credit_price_usd": 2.3, "idle_pct": 20};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-olap-cost");
ok("path", t.path === "/api/x402/x402-agent-olap-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-olap-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("compute 115000", res.compute_cost_usd === 115000);
ok("idle 23000", res.idle_waste_usd === 23000);
ok("total 138000", res.total_monthly_usd === 138000);
ok("per query 1.38", res.per_query_usd === 1.38);
ok("downsize verdict", res.verdict === "cluster_downsize");
ok("idle verdict", t.run({...t.validate({...base, idle_pct: 35, credits_per_query: 0.1}).value}).verdict === "kill_idle_warehouse");
ok("healthy verdict", t.run({...t.validate({...base, credits_per_query: 0.1, idle_pct: 10}).value}).verdict === "warehouse_healthy");
ok("invalid rejected", !t.validate({queries_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
