// tests-x402/test-x402-agent-lms-cost.mjs — offline checks for x402-agent-lms-cost
import { lmsCostTool } from "../api/_lib/x402tools/x402-agent-lms-cost.mjs";

const t = lmsCostTool;
const base = {"enrolled_students": 500, "active_learners": 80, "plan_monthly_usd": 99};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-lms-cost");
ok("path", t.path === "/api/x402/x402-agent-lms-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-lms-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("dead 420", res.dead_learners === 420);
ok("share 16", res.active_share_pct === 16);
ok("per active 1.24", res.cost_per_active_usd === 1.24);
ok("rotate verdict", res.verdict === "rotate_catalog");
ok("upsell verdict", t.run({...t.validate({...base, enrolled_students: 6, active_learners: 5}).value}).verdict === "upsell_tiers");
ok("healthy verdict", t.run({...t.validate({...base, enrolled_students: 100, active_learners: 40}).value}).verdict === "lms_healthy");
ok("invalid rejected", !t.validate({enrolled_students: 10, active_learners: 20}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
