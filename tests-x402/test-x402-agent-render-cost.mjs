// tests-x402/test-x402-agent-render-cost.mjs — offline checks for x402-agent-render-cost
import { renderCostTool } from "../api/_lib/x402tools/x402-agent-render-cost.mjs";

const t = renderCostTool;
const base = {"render_hours_per_month": 500, "gpu_price_per_hour_usd": 0.8, "idle_gpu_pct": 25, "spot_discount_pct": 60};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-render-cost");
ok("path", t.path === "/api/x402/x402-agent-render-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-render-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("compute 400", res.compute_cost_usd === 400);
ok("idle 100", res.idle_waste_usd === 100);
ok("spot 180", res.spot_savings_usd === 180);
ok("optimized 220", res.optimized_usd === 220);
ok("per hour 0.44", res.per_hour_effective_usd === 0.44);
ok("spot verdict", res.verdict === "switch_spot");
ok("idle verdict", t.run({...t.validate({...base, idle_gpu_pct: 35}).value}).verdict === "kill_idle_nodes");
ok("healthy verdict", t.run({...t.validate({...base, idle_gpu_pct: 10, spot_discount_pct: 30}).value}).verdict === "render_healthy");
ok("invalid rejected", !t.validate({render_hours_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
