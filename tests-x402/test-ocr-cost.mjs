// tests-x402/test-ocr-cost.mjs — offline checks
import { ocrCostTool } from "../api/_lib/x402tools/x402-ocr-cost.mjs";

const t = ocrCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-ocr-cost");
ok("path", t.path === "/api/x402/x402-ocr-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-ocr-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("ocr 2000", res.ocr_month_usd === 2000);
ok("corrected pages 2400", res.corrected_pages_month === 2400);
ok("correction 480", res.correction_month_usd === 480);
ok("total 2480", res.total_month_usd === 2480);
ok("manual 16000", res.manual_month_usd === 16000);
ok("keep_ocr verdict", res.verdict === "keep_ocr");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("typing_minutes_per_page"));
// fix_accuracy: rate 40 -> 8000 pages x 2/60 x 6 = 1600 > 0.3x2000=600 (manual 16000, not drop)
ok("fix_accuracy verdict", t.run({ pages_month: 20000, price_per_page_usd: 0.1, correction_rate_pct: 40, correction_minutes_per_page: 2, typing_minutes_per_page: 8, ops_usd_hour: 6 }).verdict === "fix_accuracy");
// drop_ocr: tiny volume, expensive contract -> manual 1.67 < total 101.67
ok("drop_ocr verdict", t.run({ pages_month: 10, price_per_page_usd: 10, correction_rate_pct: 20, correction_minutes_per_page: 5, typing_minutes_per_page: 1, ops_usd_hour: 10 }).verdict === "drop_ocr");
// boundary: correction exactly 0.3x ocr (r=10, m=3, ops=6 -> human 30 = 0.3x100; typing 2min keeps manual 200 > total 130 so drop does not fire) -> keep (not strict >)
ok("boundary exactly 30% correction is keep_ocr", t.run({ pages_month: 1000, price_per_page_usd: 0.1, correction_rate_pct: 10, correction_minutes_per_page: 3, typing_minutes_per_page: 2, ops_usd_hour: 6 }).verdict === "keep_ocr");
// just over: r=11 -> 33 > 30 -> fix_accuracy
ok("boundary just over 30% is fix_accuracy", t.run({ pages_month: 1000, price_per_page_usd: 0.1, correction_rate_pct: 11, correction_minutes_per_page: 3, typing_minutes_per_page: 2, ops_usd_hour: 6 }).verdict === "fix_accuracy");
// boundary: manual exactly equals total -> drop needs strict < -> not drop (then fix/keep by share: rate 0 -> keep)
ok("boundary manual equals total is not drop", t.run({ pages_month: 1000, price_per_page_usd: 0.1, correction_rate_pct: 0, correction_minutes_per_page: 0, typing_minutes_per_page: 1, ops_usd_hour: 6 }).verdict === "keep_ocr");
// just under: typing 0.99 -> manual 99 < total 100 -> drop_ocr
ok("boundary manual just under is drop_ocr", t.run({ pages_month: 1000, price_per_page_usd: 0.1, correction_rate_pct: 0, correction_minutes_per_page: 0, typing_minutes_per_page: 0.99, ops_usd_hour: 6 }).verdict === "drop_ocr");
// zero volume: no division blowup
const zero = t.run({ pages_month: 0, price_per_page_usd: 0, correction_rate_pct: 0, correction_minutes_per_page: 0, typing_minutes_per_page: 0, ops_usd_hour: 0 });
ok("zero volume keep_ocr", zero.verdict === "keep_ocr" && zero.total_month_usd === 0 && zero.corrected_pages_month === 0);
ok("fractional minutes accepted", t.run({ pages_month: 1000, price_per_page_usd: 0, correction_rate_pct: 0, correction_minutes_per_page: 0, typing_minutes_per_page: 1.5, ops_usd_hour: 20 }).manual_month_usd === 500);
ok("bad rate 101 rejected", t.validate({ pages_month: 1, price_per_page_usd: 1, correction_rate_pct: 101, correction_minutes_per_page: 1, typing_minutes_per_page: 1, ops_usd_hour: 1 }).ok === false);
ok("fractional pages rejected", t.validate({ pages_month: 1.5, price_per_page_usd: 1, correction_rate_pct: 0, correction_minutes_per_page: 1, typing_minutes_per_page: 1, ops_usd_hour: 1 }).ok === false);
ok("negative price rejected", t.validate({ pages_month: 1, price_per_page_usd: -1, correction_rate_pct: 0, correction_minutes_per_page: 1, typing_minutes_per_page: 1, ops_usd_hour: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
