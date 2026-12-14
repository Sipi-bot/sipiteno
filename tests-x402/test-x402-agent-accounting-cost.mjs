// tests-x402/test-x402-agent-accounting-cost.mjs — offline checks for x402-agent-accounting-cost
import { accountingCostTool } from "../api/_lib/x402tools/x402-agent-accounting-cost.mjs";

const t = accountingCostTool;
const base = {"seats": 6, "transactions_per_month": 2400, "seat_cost_usd": 35, "recon_hours": 9, "hourly_rate_usd": 45, "auto_match_pct": 60};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-accounting-cost");
ok("path", t.path === "/api/x402/x402-agent-accounting-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-accounting-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 210", res.seat_cost_usd === 210);
ok("unmatched 960", res.unmatched_transactions === 960);
ok("recon 405", res.recon_cost_usd === 405);
ok("total 615", res.total_monthly_usd === 615);
ok("per tx 0.26", res.per_transaction_usd === 0.26);
ok("automatch verdict", res.verdict === "raise_automatch");
ok("consolidate verdict", t.run({...t.validate({...base, seats: 80, recon_hours: 1}).value}).verdict === "consolidate_seats");
ok("invalid rejected", !t.validate({seats: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
