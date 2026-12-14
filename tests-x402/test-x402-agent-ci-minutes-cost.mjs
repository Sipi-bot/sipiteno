// tests-x402/test-x402-agent-ci-minutes-cost.mjs — offline checks for x402-agent-ci-minutes-cost
import { ciMinutesCostTool } from "../api/_lib/x402tools/x402-agent-ci-minutes-cost.mjs";

const t = ciMinutesCostTool;
const base = {"minutes_per_month": 30000, "per_minute_usd": 0.008, "runner_multiplier": 2, "platform_monthly_usd": 0, "builds_per_month": 400, "cache_savings_pct": 15};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-ci-minutes-cost");
ok("path", t.path === "/api/x402/x402-agent-ci-minutes-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-ci-minutes-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("billed 51000", res.billed_minutes === 51000);
ok("total 408", res.total_monthly_usd === 408);
ok("per build 1.02", res.per_build_usd === 1.02);
ok("trim_matrix", res.verdict === "trim_matrix");
ok("self_host verdict", t.run({...t.validate({...base, minutes_per_month: 90000}).value}).verdict === "self_host_runners");
ok("invalid rejected", !t.validate({minutes_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
