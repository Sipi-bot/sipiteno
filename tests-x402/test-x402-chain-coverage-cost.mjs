// tests-x402/test-x402-chain-coverage-cost.mjs — offline checks
import { chainCoverageTool } from "../api/_lib/x402tools/x402-chain-coverage-cost.mjs";

const t = chainCoverageTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-chain-coverage-cost");
ok("path", t.path === "/api/x402/x402-chain-coverage-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-chain-coverage-cost") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("cardano fee 0.0001", res.settle_fee_usd === 0.0001);
ok("ratio 50", res.cost_ratio_vs_base === 50);
ok("monthly 10", res.monthly_settle_cost_usd === 10);
ok("base monthly 0.2", res.base_monthly_cost_usd === 0.2);
ok("costly verdict", res.verdict === "costly_chain");
ok("base verdict", t.run({ ...t.validate({ chain: "base", calls_monthly: 100000 }).value }).verdict === "base_optimal");
ok("near verdict", t.run({ ...t.validate({ chain: "arbitrum", calls_monthly: 100000 }).value }).verdict === "near_base");
ok("invalid chain", "!t.validate({ chain: 'sui', calls_monthly: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
