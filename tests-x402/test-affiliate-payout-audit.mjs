// tests-x402/test-affiliate-payout-audit.mjs — offline checks for x402-affiliate-payout-audit
import { affiliatePayoutAudit, affiliateVerdict, affiliatePayoutAuditTool } from "../api/_lib/x402tools/x402-affiliate-payout-audit.mjs";

const base = {
  affiliate_sales_month: 27000,
  commission_pct: 20,
  refund_rate_pct: 5,
  cookie_overlap_pct: 2,
  payout_threshold_usd: 50,
  audit_cost_hours: 2,
  ops_hourly_usd: 35,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", affiliatePayoutAuditTool.slug === "x402-affiliate-payout-audit");
ok("path", affiliatePayoutAuditTool.path === "/api/x402/x402-affiliate-payout-audit");
ok("priceAtomic", affiliatePayoutAuditTool.priceAtomic === 2000);
ok("priceLabel", affiliatePayoutAuditTool.priceLabel === "0.002");
ok("description length <= 500", affiliatePayoutAuditTool.description.length <= 500);
ok("description has slug", affiliatePayoutAuditTool.description.includes("x402-affiliate-payout-audit"));
ok("required pair", affiliatePayoutAuditTool.required.length === 2 && affiliatePayoutAuditTool.required.includes("affiliate_sales_month") && affiliatePayoutAuditTool.required.includes("commission_pct"));
ok("exampleQuery all strings", Object.values(affiliatePayoutAuditTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing sales", affiliatePayoutAuditTool.validate({}).error === "AFFILIATE_SALES_MONTH_REQUIRED");
ok("blank sales", affiliatePayoutAuditTool.validate({ affiliate_sales_month: " " }).error === "AFFILIATE_SALES_MONTH_REQUIRED");
ok("sales zero", affiliatePayoutAuditTool.validate({ ...base, affiliate_sales_month: 0 }).error === "AFFILIATE_SALES_MONTH_INVALID (POSITIVE NUMBER)");
ok("sales negative", affiliatePayoutAuditTool.validate({ ...base, affiliate_sales_month: -100 }).error === "AFFILIATE_SALES_MONTH_INVALID (POSITIVE NUMBER)");
ok("missing pct", affiliatePayoutAuditTool.validate({ affiliate_sales_month: 27000 }).error === "COMMISSION_PCT_REQUIRED");
ok("pct below 0", affiliatePayoutAuditTool.validate({ ...base, commission_pct: -1 }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("pct above 100", affiliatePayoutAuditTool.validate({ ...base, commission_pct: 101 }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("pct NaN", affiliatePayoutAuditTool.validate({ ...base, commission_pct: "abc" }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("refund pct below 0", affiliatePayoutAuditTool.validate({ ...base, refund_rate_pct: -0.5 }).error === "REFUND_RATE_PCT_INVALID (0-100)");
ok("refund pct above 100", affiliatePayoutAuditTool.validate({ ...base, refund_rate_pct: 100.1 }).error === "REFUND_RATE_PCT_INVALID (0-100)");
ok("overlap pct above 100", affiliatePayoutAuditTool.validate({ ...base, cookie_overlap_pct: 200 }).error === "COOKIE_OVERLAP_PCT_INVALID (0-100)");
ok("threshold negative", affiliatePayoutAuditTool.validate({ ...base, payout_threshold_usd: -1 }).error === "PAYOUT_THRESHOLD_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("hours zero", affiliatePayoutAuditTool.validate({ ...base, audit_cost_hours: 0 }).error === "AUDIT_COST_HOURS_INVALID (POSITIVE NUMBER)");
ok("hourly negative", affiliatePayoutAuditTool.validate({ ...base, ops_hourly_usd: -35 }).error === "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", affiliatePayoutAuditTool.validate(base).ok === true);
ok("strings coerced", affiliatePayoutAuditTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.affiliate_sales_month === 27000);

// pct bounds: 0 and 100 are legal
ok("pct 0 valid", affiliatePayoutAuditTool.validate({ ...base, commission_pct: 0 }).ok === true);
ok("pct 100 valid", affiliatePayoutAuditTool.validate({ ...base, commission_pct: 100 }).ok === true);

// defaults
const defaults = affiliatePayoutAuditTool.validate({ affiliate_sales_month: "27000", commission_pct: "20" }).value;
ok("default refund 5", defaults.refund_rate_pct === 5);
ok("default overlap 2", defaults.cookie_overlap_pct === 2);
ok("default threshold 50", defaults.payout_threshold_usd === 50);
ok("default hours 2", defaults.audit_cost_hours === 2);
ok("default hourly 35", defaults.ops_hourly_usd === 35);

// hand fixture: 27000 x 20% = 5400 gross; refunds 5400*0.05 = 270; overlap 5400*0.02 = 108;
// reclaimable 378; labor 2*35 = 70; net 308 (audit_now: 308 > 140 and >= 50)
const r = affiliatePayoutAudit(base);
ok("gross 5400", r.gross_commission_usd === 5400);
ok("refund clawback 270", r.refund_clawback_usd === 270);
ok("overlap suspect 108", r.overlap_suspect_usd === 108);
ok("reclaimable 378", r.reclaimable_estimate === 378);
ok("labor 70", r.audit_labor === 70);
ok("net 308", r.net_reclaim === 308);
ok("fixture verdict audit_now", r.verdict === "audit_now");
ok("headline mentions 378", r.headline.includes("378"));
ok("money_note payout run", r.money_note.includes("payout run"));

// labor multiplier boundary: net exactly 2x labor -> sample_audit (strict >)
// sales 30000 x 10% = 3000 gross; reclaim 3000*0.07 = 210; labor 70; net 140 = 2*70
const boundary = affiliatePayoutAudit({ ...base, affiliate_sales_month: 30000, commission_pct: 10 });
ok("boundary net 140", boundary.net_reclaim === 140);
ok("boundary verdict sample_audit", boundary.verdict === "sample_audit");
ok("just above boundary audit_now", affiliatePayoutAudit({ ...base, affiliate_sales_month: 30010, commission_pct: 10 }).verdict === "audit_now");

// threshold gate: net > 2x labor but below payout threshold -> sample_audit
const gated = affiliatePayoutAudit({ ...base, affiliate_sales_month: 30000, commission_pct: 20, payout_threshold_usd: 1000 });
ok("gated net 350", gated.net_reclaim === 350);
ok("gated net above 2x labor", gated.net_reclaim > gated.audit_labor * 2);
ok("gated verdict sample_audit", gated.verdict === "sample_audit");

// net > 0 guard: reclaim below labor -> clean_books
const thin = affiliatePayoutAudit({ ...base, affiliate_sales_month: 2000, commission_pct: 5, audit_cost_hours: 4 });
ok("thin net negative", thin.net_reclaim < 0);
ok("thin verdict clean_books", thin.verdict === "clean_books");
ok("thin money_note books clean", thin.money_note.includes("books look clean"));

// zero pct edge: 0% commission pays nothing, net 0 -> clean_books, no NaN
const zero = affiliatePayoutAudit({ ...base, commission_pct: 0 });
ok("zero pct gross 0", zero.gross_commission_usd === 0);
ok("zero pct net negative (labor still applies)", zero.net_reclaim === -70);
ok("zero pct verdict clean_books", zero.verdict === "clean_books");
ok("zero pct no NaN", [zero.refund_clawback_usd, zero.overlap_suspect_usd, zero.reclaimable_estimate].every(Number.isFinite));

// verdict helper boundaries
ok("net 0 clean", affiliateVerdict(0, 70, 50) === "clean_books");
ok("net negative clean", affiliateVerdict(-10, 70, 50) === "clean_books");
ok("net == 2x labor sample", affiliateVerdict(140, 70, 50) === "sample_audit");
ok("net just under 2x labor sample", affiliateVerdict(139.99, 70, 50) === "sample_audit");
ok("net just over 2x labor audit", affiliateVerdict(140.01, 70, 50) === "audit_now");
ok("net above 2x labor but below threshold sample", affiliateVerdict(300, 70, 500) === "sample_audit");
ok("net == threshold audit", affiliateVerdict(500, 70, 500) === "audit_now");

// rounding: 12345.67 x 13% = 1604.9371 -> 1604.94; refunds 3% -> 48.1482 -> 48.15;
// overlap 1.5% -> 24.074 -> 24.07; reclaimable 72.22; labor 1.5*35 = 52.5; net 19.72
const rounding = affiliatePayoutAudit({ affiliate_sales_month: 12345.67, commission_pct: 13, refund_rate_pct: 3, cookie_overlap_pct: 1.5, audit_cost_hours: 1.5 });
ok("rounding gross", rounding.gross_commission_usd === 1604.94);
ok("rounding refund", rounding.refund_clawback_usd === 48.15);
ok("rounding overlap", rounding.overlap_suspect_usd === 24.07);
ok("rounding reclaimable", rounding.reclaimable_estimate === 72.22);
ok("rounding net", rounding.net_reclaim === 19.72);
ok("rounding verdict sample_audit", rounding.verdict === "sample_audit");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(affiliatePayoutAuditTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in affiliatePayoutAuditTool.outputExample));
ok("outputExample numbers are numbers", ["gross_commission_usd", "refund_clawback_usd", "overlap_suspect_usd", "reclaimable_estimate", "audit_labor", "net_reclaim"].every((k) => typeof affiliatePayoutAuditTool.outputExample[k] === "number"));
const exampleRun = await affiliatePayoutAuditTool.run(affiliatePayoutAuditTool.validate(affiliatePayoutAuditTool.exampleQuery).value);
ok("example run matches outputExample", ["gross_commission_usd", "refund_clawback_usd", "overlap_suspect_usd", "reclaimable_estimate", "audit_labor", "net_reclaim", "verdict"].every((k) => exampleRun[k] === affiliatePayoutAuditTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action mentions re-run", typeof exampleRun.action === "string" && exampleRun.action.includes("re-run"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
