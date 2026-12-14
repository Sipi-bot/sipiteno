// tests-x402/test-x402-agent-stock-photos-cost.mjs — offline checks for x402-agent-stock-photos-cost
import { stockPhotosCostTool } from "../api/_lib/x402tools/x402-agent-stock-photos-cost.mjs";

const t = stockPhotosCostTool;
const base = {"seats": 8, "monthly_download_credits": 10, "price_per_seat_usd": 29, "unused_credits_pct": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-stock-photos-cost");
ok("path", t.path === "/api/x402/x402-agent-stock-photos-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-stock-photos-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 232", res.seat_total_usd === 232);
ok("credits 80", res.credits_total === 80);
ok("unused 32", res.unused_credits === 32);
ok("wasted 92.8", res.wasted_usd === 92.8);
ok("per download 4.83", res.per_download_effective_usd === 4.83);
ok("drop verdict", res.verdict === "drop_downgrade");
ok("share verdict", t.run({...t.validate({...base, unused_credits_pct: 20}).value}).verdict === "share_pool");
ok("healthy verdict", t.run({...t.validate({...base, unused_credits_pct: 0}).value}).verdict === "photos_healthy");
ok("invalid rejected", !t.validate({seats: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
