// tests-x402/test-x402-agent-copyqa-cost.mjs — offline checks for x402-agent-copyqa-cost
import { copyQaCostTool } from "../api/_lib/x402tools/x402-agent-copyqa-cost.mjs";

const t = copyQaCostTool;
const base = {"words_per_month": 80000, "seats": 6, "seat_cost_usd": 15, "minutes_per_1k_words": 5, "hourly_rate_usd": 45, "qa_reduction_pct": 60};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-copyqa-cost");
ok("path", t.path === "/api/x402/x402-agent-copyqa-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-copyqa-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("qa hours 6.67", res.qa_hours === 6.67);
ok("human 300.15", res.human_cost_usd === 300.15);
ok("net 90", res.net_saving_usd === 90);
ok("pilot_first", res.verdict === "pilot_first");
ok("roll_out verdict", t.run({...t.validate({...base, words_per_month: 200000}).value}).verdict === "roll_out_tool");
ok("keep_human verdict", t.run({...t.validate({...base, seats: 30}).value}).verdict === "keep_human");
ok("invalid rejected", !t.validate({seats: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
