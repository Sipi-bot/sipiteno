// tests-x402/test-x402-feature-flag-cost.mjs — offline checks for x402-feature-flag-cost
import { featureFlagCostTool } from "../api/_lib/x402tools/x402-feature-flag-cost.mjs";

const t = featureFlagCostTool;
const base = {"seats": 10, "flags_active": 34, "seat_cost_usd": 30, "mau": 50000, "per_mau_cost_usd": 0.005, "setup_hours": 40, "hourly_rate_usd": 85, "maintenance_hours": 6};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-feature-flag-cost");
ok("path", t.path === "/api/x402/x402-feature-flag-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-feature-flag-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("vendor 550", res.vendor_monthly_usd === 550);
ok("diy 793.33", res.diy_monthly_usd === 793.33);
ok("diff 243.33", res.diff_usd === 243.33);
ok("vendor_wins", res.verdict === "vendor_wins");
ok("diy_wins verdict", t.run({...t.validate({...base, mau: 200000}).value}).verdict === "diy_wins");
ok("invalid rejected", !t.validate({seats: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
