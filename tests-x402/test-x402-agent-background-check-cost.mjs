// tests-x402/test-x402-agent-background-check-cost.mjs — offline checks for x402-agent-background-check-cost
import { backgroundCheckCostTool } from "../api/_lib/x402tools/x402-agent-background-check-cost.mjs";

const t = backgroundCheckCostTool;
const base = {"screens_per_month": 60, "price_per_screen_usd": 55, "rerun_pct": 18, "candidate_drop_pct": 15};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-background-check-cost");
ok("path", t.path === "/api/x402/x402-agent-background-check-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-background-check-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("screens 3300", res.screen_cost_usd === 3300);
ok("rerun 594", res.rerun_waste_usd === 594);
ok("drop 495", res.drop_waste_usd === 495);
ok("completed 51", res.completed_screens === 51);
ok("per completed 64.71", res.per_completed_screen_usd === 64.71);
ok("fix entry verdict", res.verdict === "fix_data_entry");
ok("late verdict", t.run({...t.validate({...base, candidate_drop_pct: 30, rerun_pct: 5}).value}).verdict === "run_screen_late");
ok("healthy verdict", t.run({...t.validate({...base, rerun_pct: 5}).value}).verdict === "screening_healthy");
ok("invalid rejected", !t.validate({screens_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
