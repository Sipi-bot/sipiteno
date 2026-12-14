// tests-x402/test-x402-agent-contract-cost.mjs — offline checks for x402-agent-contract-cost
import { agentContractCostTool } from "../api/_lib/x402tools/x402-agent-contract-cost.mjs";

const t = agentContractCostTool;
const base = {"contracts_per_month": 60, "envelope_cost_usd": 15, "hourly_rate_usd": 85, "review_minutes": 30, "automation_pct": 0};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-contract-cost");
ok("path", t.path === "/api/x402/x402-agent-contract-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-contract-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("envelope 900", res.envelope_cost_usd === 900);
ok("review 2550", res.review_cost_usd === 2550);
ok("total 3450", res.total_monthly_usd === 3450);
ok("per contract 57.5", res.per_contract_usd === 57.5);
ok("automate_review", res.verdict === "automate_review");
ok("cheap verdict", t.run({...t.validate({...base, contracts_per_month: 5, envelope_cost_usd: 2, hourly_rate_usd: 20, review_minutes: 5}).value}).verdict === "contract_healthy");
ok("invalid rejected", !t.validate({contracts_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
