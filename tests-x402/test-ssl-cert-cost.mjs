// tests-x402/test-ssl-cert-cost.mjs — offline checks
import { sslCertCostTool } from "../api/_lib/x402tools/x402-ssl-cert-cost.mjs";

const t = sslCertCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-ssl-cert-cost");
ok("path", t.path === "/api/x402/x402-ssl-cert-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-ssl-cert-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("renewals 4.17", res.renewals_month === 4.17);
ok("labor 31.28", res.labor_month_usd === 31.28);
ok("misses 0.08", res.misses_month === 0.08);
ok("outage 200", res.outage_risk_month_usd === 200);
ok("manual total 231.28", res.manual_total_month_usd === 231.28);
ok("switch_auto verdict", res.verdict === "switch_auto");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("outage_cost_usd"));
// keep_manual: automation pricier than 2x manual estate
ok("keep_manual verdict", t.run({ domains: 50, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 600 }).verdict === "keep_manual");
// migrate_auto: close call (manual 231.28, auto 150 -> 231>300 false, 150>462 false)
ok("migrate_auto verdict", t.run({ domains: 50, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 150 }).verdict === "migrate_auto");
// boundary: manual exactly 2x auto (48 domains -> renewals 4, labor 30, outage 200, total 230; auto 115 -> 230 > 230 false) -> migrate_auto
ok("boundary exactly 2x is migrate_auto", t.run({ domains: 48, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 115 }).verdict === "migrate_auto");
// just over: auto 114 -> 230 > 228 -> switch_auto
ok("boundary just over 2x is switch_auto", t.run({ domains: 48, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 114 }).verdict === "switch_auto");
// boundary: auto exactly 2x manual (230x2=460) -> not strict > -> migrate_auto
ok("boundary auto exactly 2x manual is migrate_auto", t.run({ domains: 48, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 460 }).verdict === "migrate_auto");
// just over: auto 461 > 460 -> keep_manual
ok("boundary auto just over 2x is keep_manual", t.run({ domains: 48, renew_minutes: 15, ops_usd_hour: 30, miss_rate_pct: 2, outage_cost_usd: 2500, auto_month_usd: 461 }).verdict === "keep_manual");
// zero estate: no division blowup
const zero = t.run({ domains: 0, renew_minutes: 0, ops_usd_hour: 0, miss_rate_pct: 0, outage_cost_usd: 0, auto_month_usd: 0 });
ok("zero estate migrate_auto", zero.verdict === "migrate_auto" && zero.manual_total_month_usd === 0 && zero.renewals_month === 0);
ok("fractional minutes accepted", t.run({ domains: 12, renew_minutes: 7.5, ops_usd_hour: 20, miss_rate_pct: 0, outage_cost_usd: 0, auto_month_usd: 0 }).labor_month_usd === 2.5);
ok("bad miss rate 101 rejected", t.validate({ domains: 1, renew_minutes: 1, ops_usd_hour: 1, miss_rate_pct: 101, outage_cost_usd: 1, auto_month_usd: 1 }).ok === false);
ok("fractional domains rejected", t.validate({ domains: 1.5, renew_minutes: 1, ops_usd_hour: 1, miss_rate_pct: 0, outage_cost_usd: 1, auto_month_usd: 1 }).ok === false);
ok("negative outage cost rejected", t.validate({ domains: 1, renew_minutes: 1, ops_usd_hour: 1, miss_rate_pct: 0, outage_cost_usd: -1, auto_month_usd: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
