// tests-x402/test-image-cdn-cost.mjs — offline checks
import { imageCdnCostTool } from "../api/_lib/x402tools/x402-image-cdn-cost.mjs";

const t = imageCdnCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-image-cdn-cost");
ok("path", t.path === "/api/x402/x402-image-cdn-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-image-cdn-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("transform overage 20", res.transform_overage_usd === 20);
ok("bandwidth 60", res.bandwidth_cost_usd === 60);
ok("total 169", res.total_monthly_usd === 169);
ok("savings 6", res.modern_format_savings_usd === 6);
ok("enable_modern_formats verdict", res.verdict === "enable_modern_formats");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("min(30, avif_webp_pct)"));
ok("upgrade verdict", t.run({ transformations_month: 500000, included_transformations: 400000, transform_overage_per_1k_usd: 1, bandwidth_gb: 100, bandwidth_overage_per_gb_usd: 0.08, plan_price_usd: 89, avif_webp_pct: 40 }).verdict === "upgrade_plan");
ok("healthy verdict", t.run({ transformations_month: 410000, included_transformations: 400000, transform_overage_per_1k_usd: 1, bandwidth_gb: 50, bandwidth_overage_per_gb_usd: 0.08, plan_price_usd: 89, avif_webp_pct: 50 }).verdict === "healthy");
ok("zero overage stays healthy", t.run({ transformations_month: 100, included_transformations: 400000, transform_overage_per_1k_usd: 1, bandwidth_gb: 0, bandwidth_overage_per_gb_usd: 0.1, plan_price_usd: 0, avif_webp_pct: 0 }).total_monthly_usd === 0);
ok("pct cap at 30", t.run({ transformations_month: 0, included_transformations: 0, transform_overage_per_1k_usd: 0, bandwidth_gb: 100, bandwidth_overage_per_gb_usd: 1, plan_price_usd: 0, avif_webp_pct: 90 }).modern_format_savings_usd === 30);
ok("bad pct rejected", t.validate({ transformations_month: 1, included_transformations: 0, transform_overage_per_1k_usd: 0, bandwidth_gb: 0, bandwidth_overage_per_gb_usd: 0, plan_price_usd: 0, avif_webp_pct: 101 }).ok === false);
ok("non-integer transformations rejected", t.validate({ transformations_month: 1.5, included_transformations: 0, transform_overage_per_1k_usd: 0, bandwidth_gb: 0, bandwidth_overage_per_gb_usd: 0, plan_price_usd: 0, avif_webp_pct: 0 }).ok === false);
ok("negative plan rejected", t.validate({ transformations_month: 1, included_transformations: 0, transform_overage_per_1k_usd: 0, bandwidth_gb: 0, bandwidth_overage_per_gb_usd: 0, plan_price_usd: -1, avif_webp_pct: 0 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
