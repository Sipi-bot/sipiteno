// tests-x402/test-image-gen-cost.mjs — offline checks
import { imageGenCostTool } from "../api/_lib/x402tools/x402-image-gen-cost.mjs";

const t = imageGenCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-image-gen-cost");
ok("path", t.path === "/api/x402/x402-image-gen-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-image-gen-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("raw 2400", res.raw_month === 2400);
ok("regen extra 600", res.regen_extra === 600);
ok("total gens 3000", res.total_generations_month === 3000);
ok("gen 120", res.gen_month_usd === 120);
ok("regen tax 24", res.regen_tax_month_usd === 24);
ok("storage 0.25", res.storage_month_usd === 0.25);
ok("total 120.25", res.total_month_usd === 120.25);
ok("human equiv 96000", res.human_equiv_month_usd === 96000);
ok("share 20", res.regen_share_pct === 20);
ok("keep_automating verdict", res.verdict === "keep_automating");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("regen_rate_pct/100"));
// cut_regen: 10 imgs/day, 0.10, 80% regen -> tax 24 of 54 = 44.4% share
ok("cut_regen verdict", t.run({ images_day: 10, price_per_image_usd: 0.1, regen_rate_pct: 80, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 1 }).verdict === "cut_regen");
// cost_fine: human equiv 1500 < 10x232, share 5.2%
ok("cost_fine verdict", t.run({ images_day: 100, price_per_image_usd: 0.04, regen_rate_pct: 10, storage_gb_month: 100, storage_usd_gb_month: 1, human_design_cost_usd: 0.5 }).verdict === "cost_fine");
// boundary: regen share exactly 40% -> not cut_regen (strict >), falls to cost_fine (human 0)
ok("boundary exactly 40% share is cost_fine", t.run({ images_day: 10, price_per_image_usd: 1, regen_rate_pct: 80, storage_gb_month: 60, storage_usd_gb_month: 1, human_design_cost_usd: 0 }).verdict === "cost_fine");
// just above 40% -> cut_regen (243/605 = 40.17%)
ok("boundary just over 40% is cut_regen", t.run({ images_day: 10, price_per_image_usd: 1, regen_rate_pct: 81, storage_gb_month: 62, storage_usd_gb_month: 1, human_design_cost_usd: 0 }).verdict === "cut_regen");
// boundary: human equiv exactly 10x total (60 = 10x6) -> keep_automating
ok("boundary exactly 10x human is keep_automating", t.run({ images_day: 10, price_per_image_usd: 0.02, regen_rate_pct: 0, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 0.2 }).verdict === "keep_automating");
// just under 10x (59.7 < 60) -> cost_fine
ok("boundary just under 10x is cost_fine", t.run({ images_day: 10, price_per_image_usd: 0.02, regen_rate_pct: 0, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 0.199 }).verdict === "cost_fine");
// zero volume stays cost_fine, no division blowup
const zero = t.run({ images_day: 0, price_per_image_usd: 0, regen_rate_pct: 0, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 0 });
ok("zero volume cost_fine", zero.verdict === "cost_fine" && zero.total_month_usd === 0 && zero.regen_share_pct === 0);
ok("bad regen 101 rejected", t.validate({ images_day: 1, price_per_image_usd: 0.04, regen_rate_pct: 101, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 1 }).ok === false);
ok("fractional images_day rejected", t.validate({ images_day: 1.5, price_per_image_usd: 0.04, regen_rate_pct: 0, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 1 }).ok === false);
ok("negative price rejected", t.validate({ images_day: 1, price_per_image_usd: -0.01, regen_rate_pct: 0, storage_gb_month: 0, storage_usd_gb_month: 0, human_design_cost_usd: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
