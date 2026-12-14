// tests-x402/test-x402-agent-kb-cost.mjs — offline checks for x402-agent-kb-cost
import { knowledgeBaseCostTool } from "../api/_lib/x402tools/x402-agent-kb-cost.mjs";

const t = knowledgeBaseCostTool;
const base = {"pages": 1200, "seats": 14, "seat_cost_usd": 10, "stale_pct": 40, "refresh_hours": 6, "hourly_rate_usd": 50};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-kb-cost");
ok("path", t.path === "/api/x402/x402-agent-kb-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-kb-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 140", res.seat_cost_usd === 140);
ok("refresh 300", res.refresh_cost_usd === 300);
ok("total 440", res.total_monthly_usd === 440);
ok("stale 480", res.stale_pages === 480);
ok("prune", res.verdict === "prune_stale");
ok("automate verdict", t.run({...t.validate({...base, refresh_hours: 8}).value}).verdict === "automate_refresh");
ok("invalid rejected", !t.validate({pages: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
