// tests-x402/test-x402-micropayments-price-floor.mjs — offline checks
import { priceFloorTool } from "../api/_lib/x402tools/x402-micropayments-price-floor.mjs";

const t = priceFloorTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-micropayments-price-floor");
ok("path", t.path === "/api/x402/x402-micropayments-price-floor");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-micropayments-price-floor") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("floor 0.001", res.price_floor_usd === 0.001);
ok("fee share 10", res.fee_share_at_current_pct === 10);
ok("margin 90", res.margin_at_current_pct === 90);
ok("floor_ok", res.verdict === "price_floor_ok");
ok("too_heavy verdict", t.run({ ...t.validate({ current_price_usd: 0.001, settlement_fee_usd: 0.002 }).value }).verdict === "settlement_too_heavy");
ok("raise verdict", t.run({ ...t.validate({ current_price_usd: 0.001, settlement_fee_usd: 0.0003 }).value }).verdict === "raise_price");
ok("invalid", "!t.validate({ current_price_usd: 0, settlement_fee_usd: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
