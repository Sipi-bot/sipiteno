// tests-x402/test-x402-agent-backup-cost.mjs — offline checks for x402-agent-backup-cost
import { backupCostTool } from "../api/_lib/x402tools/x402-agent-backup-cost.mjs";

const t = backupCostTool;
const base = {"data_gb": 5000, "price_per_gb_usd": 0.006, "retention_multiplier": 2, "restore_drill_hours": 4, "hourly_rate_usd": 85};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-backup-cost");
ok("path", t.path === "/api/x402/x402-agent-backup-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-backup-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("storage 60", res.storage_cost_usd === 60);
ok("drill 340", res.drill_cost_usd === 340);
ok("total 400", res.total_monthly_usd === 400);
ok("automate", res.verdict === "automate_drills");
ok("tier verdict", t.run({...t.validate({...base, data_gb: 100000}).value}).verdict === "tier_storage");
ok("invalid rejected", !t.validate({data_gb: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
