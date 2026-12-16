// tests-x402/test-agent-model-router-fit.mjs
import { agentModelRouterFitTool } from "../api/_lib/x402tools/x402-agent-model-router-fit.mjs";
const t = agentModelRouterFitTool;
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };
ok("slug", t.slug === "x402-agent-model-router-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("routed 70k", res.routed_calls === 70000);
ok("premium all 2000", res.premium_all_month_usd === 2000);
ok("routed total 950", res.routed_total_month_usd === 950);
ok("savings 1050", res.savings_month_usd === 1050);
ok("route_aggressive", res.verdict === "route_aggressive");
ok("route_selective", t.run({ calls_month: 100000, premium_usd_per_call: 0.02, cheap_usd_per_call: 0.004, routable_pct: 40, quality_tax_usd_per_routed: 0.001 }).verdict === "route_selective");
ok("keep_premium", t.run({ calls_month: 100000, premium_usd_per_call: 0.02, cheap_usd_per_call: 0.004, routable_pct: 70, quality_tax_usd_per_routed: 0.02 }).verdict === "keep_premium");
// boundary: savings exactly 50% of premium bill -> aggressive (>=). savings 1050 >= 1000. Construct exactly 1000: routed total must be 1000 -> routed cost 950 -> +50 rest? rest fixed 600... change premium: 0.0195 -> all 1950; routed 950 + rest 585 = 1535; savings 415 not enough. Use routable 72: routed 72k -> 72*(0.005)=360; rest 28k*0.02=560 -> 920; savings 1080 >= 1000 aggressive. Try routable 65: 65*0.005=325; rest 35k=700 -> 1025; savings 975 < 1000 selective. OK pair at 65/70.
ok("boundary savings just under 50% -> selective (65%: 975 < 1000)", t.run({ calls_month: 100000, premium_usd_per_call: 0.02, cheap_usd_per_call: 0.004, routable_pct: 65, quality_tax_usd_per_routed: 0.001 }).verdict === "route_selective");
ok("boundary savings just over 50% -> aggressive (70%: 1050)", res.verdict === "route_aggressive");
// savings exactly 0 -> keep_premium (strict >): premium 0.0054: all 540; routed 70*(0.005)=350; rest 30*0.0054=162 -> 512; savings 28 >0 selective. premium 0.005: all 500; routed 350; rest 150 -> 500; savings 0 -> keep_premium.
ok("boundary savings exactly 0 -> keep_premium", t.run({ calls_month: 100000, premium_usd_per_call: 0.005, cheap_usd_per_call: 0.004, routable_pct: 70, quality_tax_usd_per_routed: 0.001 }).verdict === "keep_premium");
ok("boundary savings just over 0 -> selective", t.run({ calls_month: 100000, premium_usd_per_call: 0.0051, cheap_usd_per_call: 0.004, routable_pct: 70, quality_tax_usd_per_routed: 0.001 }).verdict === "route_selective");
ok("zero volume keep_premium", t.run({ calls_month: 0, premium_usd_per_call: 0, cheap_usd_per_call: 0, routable_pct: 0, quality_tax_usd_per_routed: 0 }).verdict === "keep_premium");
ok("fractional calls rejected", t.validate({ calls_month: 1.5, premium_usd_per_call: 1, cheap_usd_per_call: 1, routable_pct: 1, quality_tax_usd_per_routed: 1 }).ok === false);
ok("bad routable 101 rejected", t.validate({ calls_month: 1, premium_usd_per_call: 1, cheap_usd_per_call: 1, routable_pct: 101, quality_tax_usd_per_routed: 1 }).ok === false);
ok("negative cheap rejected", t.validate({ calls_month: 1, premium_usd_per_call: 1, cheap_usd_per_call: -1, routable_pct: 1, quality_tax_usd_per_routed: 1 }).ok === false);
ok("run throws", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
