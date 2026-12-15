// tests-x402/test-x402-agent-stripe-cost.mjs — offline checks for x402-agent-stripe-cost
import { stripeCostTool } from "../api/_lib/x402tools/x402-agent-stripe-cost.mjs";

const t = stripeCostTool;
const base = {"gmv_monthly_usd": 50000, "aov_usd": 50, "disputes_per_month": 5, "dispute_fee_usd": 15, "intl_pct": 20, "intl_fee_pct": 1.5};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-stripe-cost");
ok("path", t.path === "/api/x402/x402-agent-stripe-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-stripe-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("orders 1000", res.orders === 1000);
ok("dispute pct 0.5", res.dispute_pct === 0.5);
ok("fees 75", res.dispute_fees_usd === 75);
ok("intl 150", res.intl_upcharge_usd === 150);
ok("total 225", res.total_overhead_usd === 225);
ok("overhead pct 0.45", res.overhead_pct === 0.45);
ok("route verdict", res.verdict === "route_intl");
ok("fight verdict", t.run({...t.validate({...base, disputes_per_month: 12}).value}).verdict === "fight_disputes");
ok("healthy verdict", t.run({...t.validate({...base, intl_pct: 2}).value}).verdict === "fees_healthy");
ok("invalid rejected", !t.validate({gmv_monthly_usd: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
