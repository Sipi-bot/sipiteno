// tests-x402/test-x402-agent-ecommerce-cost.mjs — offline checks for x402-agent-ecommerce-cost
import { ecommerceCostTool } from "../api/_lib/x402tools/x402-agent-ecommerce-cost.mjs";

const t = ecommerceCostTool;
const base = {"gmv_monthly_usd": 12000, "aov_usd": 60, "payment_fee_pct": 2.9, "platform_fee_pct": 0.5, "apps_monthly_usd": 350};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-ecommerce-cost");
ok("path", t.path === "/api/x402/x402-agent-ecommerce-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-ecommerce-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("payment 348", res.payment_fees_usd === 348);
ok("platform 60", res.platform_fee_usd === 60);
ok("orders 200", res.orders === 200);
ok("per order 3.79", res.per_order_usd === 3.79);
ok("app share 46.17", res.app_share_pct === 46.17);
ok("total 758", res.total_monthly_usd === 758);
ok("apps verdict", res.verdict === "drop_dead_apps");
ok("plan verdict", t.run({...t.validate({...base, gmv_monthly_usd: 3000, apps_monthly_usd: 0}).value}).verdict === "negotiate_plan");
ok("healthy verdict", t.run({...t.validate({...base, apps_monthly_usd: 50}).value}).verdict === "shop_healthy");
ok("invalid rejected", !t.validate({gmv_monthly_usd: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
