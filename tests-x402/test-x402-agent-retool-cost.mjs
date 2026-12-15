// tests-x402/test-x402-agent-retool-cost.mjs — offline checks for x402-agent-retool-cost
import { retoolCostTool } from "../api/_lib/x402tools/x402-agent-retool-cost.mjs";

const t = retoolCostTool;
const base = { builders: 10, viewers: 40 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-retool-cost");
ok("path", t.path === "/api/x402/x402-agent-retool-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-retool-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("builder 300", res.builder_cost_usd === 300);
ok("viewer 600", res.viewer_cost_usd === 600);
ok("total 900", res.total_monthly_usd === 900);
ok("viewer waste 300", res.viewer_waste_usd === 300);
ok("builder waste 180", res.builder_waste_usd === 180);
ok("cut verdict", res.verdict === "cut_viewers");
ok("audit verdict", t.run({ ...t.validate({ ...base, viewers: 0, viewer_active_pct: 100, builder_used_pct: 10 }).value }).verdict === "audit_builders");
ok("healthy verdict", t.run({ ...t.validate({ ...base, builder_used_pct: 90, viewer_active_pct: 90 }).value }).verdict === "internal_healthy");
ok("invalid rejected", "!t.validate({ builders: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
