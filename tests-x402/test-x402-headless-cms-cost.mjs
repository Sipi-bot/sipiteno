// tests-x402/test-x402-headless-cms-cost.mjs — offline checks
import { headlessCmsCostTool } from "../api/_lib/x402tools/x402-headless-cms-cost.mjs";

const t = headlessCmsCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-headless-cms-cost");
ok("path", t.path === "/api/x402/x402-headless-cms-cost");
ok("method GET", t.method === "GET");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("priceLabel 0.002", t.priceLabel === "0.002");
ok("desc", t.description.includes("x402-headless-cms-cost") && t.description.includes("Params:") && t.description.length <= 600);
ok("required covers all 9", t.required.length === 9 && ["content_editors", "editor_seat_price_usd", "api_calls_month", "included_api_calls", "api_overage_per_100k_usd", "assets_gb", "asset_overage_per_gb_usd", "plan_price_usd", "publish_frequency_per_week"].every((k) => t.required.includes(k) && t.params[k] && t.exampleQuery[k] !== undefined));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.exampleQuery);
ok("seat cost 270", res.seat_cost_usd === 270);
ok("api overage 22.5", res.api_overage_usd === 22.5);
ok("asset cost 40", res.asset_cost_usd === 40);
ok("total 831.5", res.total_monthly_usd === 831.5);
ok("downgrade verdict (2/week)", res.verdict === "downgrade_tier");
ok("cache verdict (high overage share)", t.run({ ...t.validate({ content_editors: 1, editor_seat_price_usd: 0, api_calls_month: 5000000, included_api_calls: 100000, api_overage_per_100k_usd: 15, assets_gb: 0, asset_overage_per_gb_usd: 0, plan_price_usd: 99, publish_frequency_per_week: 14 }).value }).verdict === "cache_deliver");
ok("healthy verdict", t.run({ ...t.validate({ content_editors: 2, editor_seat_price_usd: 20, api_calls_month: 80000, included_api_calls: 100000, api_overage_per_100k_usd: 15, assets_gb: 5, asset_overage_per_gb_usd: 0.5, plan_price_usd: 99, publish_frequency_per_week: 10 }).value }).verdict === "healthy");
ok("stale threshold is 3", t.run({ ...t.validate({ ...Object.fromEntries(Object.entries(t.exampleQuery).map(([k, v]) => [k, k === "publish_frequency_per_week" ? "3" : v])) }).value }).verdict === "downgrade_tier" && t.run({ ...t.validate({ ...Object.fromEntries(Object.entries(t.exampleQuery).map(([k, v]) => [k, k === "publish_frequency_per_week" ? "4" : v])) }).value }).verdict !== "downgrade_tier");
ok("money_note present", typeof res.money_note === "string" && res.money_note.length > 10);
ok("action present", typeof res.action === "string" && res.action.length > 10);
ok("invalid missing param", !t.validate({ content_editors: "6" }).ok);
ok("invalid negative editors", !t.validate({ ...t.exampleQuery, content_editors: "0" }).ok);
ok("invalid non-integer editors", !t.validate({ ...t.exampleQuery, content_editors: "2.5" }).ok);
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
