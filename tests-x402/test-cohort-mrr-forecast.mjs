// tests-x402/test-cohort-mrr-forecast.mjs — offline checks
import { cohortMrrForecastTool } from "../api/_lib/x402tools/x402-cohort-mrr-forecast.mjs";

const t = cohortMrrForecastTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-cohort-mrr-forecast");
ok("path", t.path === "/api/x402/x402-cohort-mrr-forecast");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-cohort-mrr-forecast") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("ltv 193.33", res.ltv_usd === 193.33);
ok("payback 5", res.payback_months === 5);
ok("m1 drop 30", res.m1_drop_pct === 30);
ok("mrr 16583.33", res.projected_mrr_month12_usd === 16583.33);
ok("fix_cac verdict", res.verdict === "fix_cac");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("target_mrr_usd"));
// on_track: same economics, cac 64.44 -> ltv 193.33 not < 193.32; target 15000 -> projected 16583.33 >= 15000
ok("on_track verdict", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 85, cac_usd: 64.44, target_mrr_usd: 15000 }).verdict === "on_track");
// boundary: ltv exactly 3x cac (29/0.15=193.33 vs 3x64.44=193.32, just over: cac 64.45 -> 193.33 < 193.35 -> fix_cac)
ok("boundary ltv just under 3x cac is fix_cac", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 85, cac_usd: 64.45, target_mrr_usd: 15000 }).verdict === "fix_cac");
// below_target: healthy economics, projection under target
ok("below_target verdict", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 85, cac_usd: 40, target_mrr_usd: 20000 }).verdict === "below_target");
// boundary projected exactly equals target -> on_track (not strict <): projected 16583.33, target 16583.33
ok("boundary projected equals target is on_track", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 85, cac_usd: 40, target_mrr_usd: 16583.33 }).verdict === "on_track");
// just under: target 16583.34 -> below_target
ok("boundary projected just under target is below_target", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 85, cac_usd: 40, target_mrr_usd: 16583.34 }).verdict === "below_target");
// fix_retention: m3 59 -> 0.59 < 0.6 checked before fix_cac (ltv 70.73 would also be < 3x64.44)
ok("fix_retention checked before fix_cac", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 59, cac_usd: 64.44, target_mrr_usd: 15000 }).verdict === "fix_retention");
// m3 exactly 60 -> not fix_retention -> falls to fix_cac (ltv 72.5 < 193.32)
ok("boundary m3 exactly 60 goes to fix_cac", t.run({ cohorts_month: 100, arpu_usd: 29, m1_retention_pct: 70, m3_retention_pct: 60, cac_usd: 64.44, target_mrr_usd: 15000 }).verdict === "fix_cac");
// zero volume: no division blowup
const zero = t.run({ cohorts_month: 0, arpu_usd: 0, m1_retention_pct: 0, m3_retention_pct: 0, cac_usd: 0, target_mrr_usd: 0 });
ok("zero volume fix_retention", zero.verdict === "fix_retention" && zero.ltv_usd === 0 && zero.projected_mrr_month12_usd === 0);
ok("zero arpu payback null", zero.payback_months === null);
ok("m3=100 rejected", t.validate({ cohorts_month: 1, arpu_usd: 1, m1_retention_pct: 1, m3_retention_pct: 100, cac_usd: 1, target_mrr_usd: 1 }).ok === false);
ok("fractional cohorts rejected", t.validate({ cohorts_month: 1.5, arpu_usd: 1, m1_retention_pct: 1, m3_retention_pct: 50, cac_usd: 1, target_mrr_usd: 1 }).ok === false);
ok("negative cac rejected", t.validate({ cohorts_month: 1, arpu_usd: 1, m1_retention_pct: 1, m3_retention_pct: 50, cac_usd: -1, target_mrr_usd: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
