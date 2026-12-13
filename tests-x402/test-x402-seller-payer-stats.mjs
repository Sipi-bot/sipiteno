
import { makePayerStats, gradePayerStats, PAYER_STATS_VERSION, KNOWN_METRICS, sellerPayerStatsTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-seller-payer-stats.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const d1 = makePayerStats({ metrics_published: "repeat_buyer_share, median_order_value, total_payers", data_window_days: 90, update_cadence_hours: 24, contact: "s@a.com" });
check("version", d1.version === "sps.v1");
check("metrics parsed", d1.metrics_published.length === 3 && d1.metrics_published[1] === "median_order_value");
check("window", d1.data_window_days === 90);
check("cadence", d1.update_cadence_hours === 24);
check("binding", d1.binding === "seller_declared");
check("KNOWN_METRICS", KNOWN_METRICS.includes("repeat_buyer_share") && KNOWN_METRICS.includes("refund_rate"));

const g1 = gradePayerStats(d1);
check("ready", g1.verdict === "sps_ready");
check("score 100", g1.score === 100);
check("8 signals", g1.total === 8);
check("no fixes", g1.fixes.length === 0);

const g2 = gradePayerStats(null);
check("missing", g2.verdict === "sps_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradePayerStats({ version: "sps.v1", metrics_published: ["total_payers"], data_window_days: 90, update_cadence_hours: 24, contact: "s@a.com", binding: "seller_declared" });
check("partial", g3.verdict === "sps_partial");
check("core metric false", g3.signals.core_metric_declared === false);

const g4 = gradePayerStats({ ...d1, data_window_days: 0 });
check("zero window", g4.signals.window_sane === false);

const g5 = gradePayerStats({ ...d1, update_cadence_hours: 1000 });
check("cadence insane", g5.signals.cadence_sane === false);

const g6 = gradePayerStats({ ...d1, contact: "nope" });
check("bad contact", g6.signals.contact_given === false);

const g7 = gradePayerStats({ ...d1, version: "v9" });
check("wrong version", g7.signals.version_declared === false);

const g8 = gradePayerStats("string");
check("non-object missing", g8.verdict === "sps_missing");

const g9 = gradePayerStats({ ...d1, metrics_published: ["x"] });
check("short metric rejected", g9.signals.metrics_listed === false);

const def = makePayerStats({});
check("default window 90", def.data_window_days === 90);
check("default metrics", def.metrics_published.length === 2);

// array form accepted too
const arr = makePayerStats({ metrics_published: ["repeat_buyer_share"] });
check("array metrics", arr.metrics_published.length === 1 && arr.metrics_published[0] === "repeat_buyer_share");

check("PAYER_STATS_VERSION", PAYER_STATS_VERSION === "sps.v1");
check("slug", sellerPayerStatsTool.slug === "x402-seller-payer-stats");
check("desc slug", sellerPayerStatsTool.description.includes("x402-seller-payer-stats"));
check("desc <= 500", sellerPayerStatsTool.description.length <= 500);
check("priceAtomic", sellerPayerStatsTool.priceAtomic === 2000);
check("bad mode", sellerPayerStatsTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad window", sellerPayerStatsTool.validate({ data_window_days: 9999 })?.error === "window_out_of_range");
check("bad cadence", sellerPayerStatsTool.validate({ update_cadence_hours: 0 })?.error === "cadence_out_of_range");
check("make ok", sellerPayerStatsTool.validate({})?.ok === true);
check("check needs decl", sellerPayerStatsTool.validate({ mode: "check" })?.error === "declaration_required_for_check");
check("check ok", sellerPayerStatsTool.validate({ mode: "check", declaration: "{}" })?.ok === true);

const run1 = await sellerPayerStatsTool.run({ mode: "make", metrics_published: "repeat_buyer_share,median_order_value", data_window_days: 90, contact: "s@a.com" });
check("make run", run1.ok && run1.result.declaration.version === "sps.v1");
check("make self ready", run1.result.self_check.verdict === "sps_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await sellerPayerStatsTool.run({ mode: "check", declaration: JSON.stringify(run1.result.declaration) });
check("check ready", run2.result.verdict === "sps_ready");
const run3 = await sellerPayerStatsTool.run({ mode: "check", declaration: "{}" });
check("bare block missing", run3.result.verdict === "sps_missing");
const run4 = await sellerPayerStatsTool.run({ mode: "check", declaration: "junk" });
check("broken missing", run4.result.verdict === "sps_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
