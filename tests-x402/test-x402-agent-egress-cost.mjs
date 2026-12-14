// tests-x402/test-x402-agent-egress-cost.mjs — offline checks for x402-agent-egress-cost
import { egressCostTool } from "../api/_lib/x402tools/x402-agent-egress-cost.mjs";

const t = egressCostTool;
const base = {"gb_per_month": 20000, "price_per_gb_usd": 0.05, "free_allowance_gb": 100, "cdn_offload_pct": 0};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-egress-cost");
ok("path", t.path === "/api/x402/x402-agent-egress-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-egress-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("billable 19900", res.billable_gb === 19900);
ok("total 995", res.total_monthly_usd === 995);
ok("per gb 0.0498", res.effective_per_gb_usd === 0.0498);
ok("offload_static", res.verdict === "offload_static");
ok("healthy verdict", t.run({...t.validate({...base, gb_per_month: 500}).value}).verdict === "egress_healthy");
ok("invalid rejected", !t.validate({gb_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
