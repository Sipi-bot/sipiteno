// tests-x402/test-x402-agent-mpp-channel-cost.mjs — offline checks
import { mppChannelCostTool } from "../api/_lib/x402tools/x402-agent-mpp-channel-cost.mjs";

const t = mppChannelCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-mpp-channel-cost");
ok("path", t.path === "/api/x402/x402-agent-mpp-channel-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-agent-mpp-channel-cost") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("volume 20", res.monthly_volume_usd === 20);
ok("per-call fee 0.3", res.per_call_fee_usd === 0.3);
ok("channel 0.06", res.channel_total_usd === 0.06);
ok("savings 0.24", res.savings_usd === 0.24);
ok("use_channel", res.verdict === "use_channel");
ok("per_call verdict", t.run({ ...t.validate({ calls_monthly: 50, per_call_price_usd: 0.002 }).value }).verdict === "use_per_call");
ok("either verdict", t.run({ ...t.validate({ calls_monthly: 5000, per_call_price_usd: 0.002, per_call_fee_pct: 0.3 }).value }).verdict === "either_healthy");
ok("invalid", "!t.validate({ calls_monthly: 0, per_call_price_usd: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
