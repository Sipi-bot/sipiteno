// tests-x402/test-x402-payer-risk-cost.mjs — offline checks
import { payerRiskTool } from "../api/_lib/x402tools/x402-payer-risk-cost.mjs";

const t = payerRiskTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-payer-risk-cost");
ok("path", t.path === "/api/x402/x402-payer-risk-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-payer-risk-cost") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("concentration 84", res.concentration_pct === 84);
ok("repeat 33.3", res.repeat_share_pct === 33.3);
ok("diversify verdict", res.verdict === "diversify");
ok("nurture verdict", t.run({ ...t.validate({ total_volume_usd: 100, top_payer_volume_usd: 20, payers_count: 5, repeat_payers: 1 }).value }).verdict === "nurture_repeat");
ok("healthy verdict", t.run({ ...t.validate({ total_volume_usd: 100, top_payer_volume_usd: 20, payers_count: 5, repeat_payers: 4 }).value }).verdict === "payer_base_healthy");
ok("invalid", "!t.validate({ total_volume_usd: 10, top_payer_volume_usd: 20, payers_count: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
