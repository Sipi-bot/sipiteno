
import { makeMs, gradeMs, MS_VERSION, meteredSessionTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-metered-session.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeMs({ service: "https://a.com/api/job", unit_name: "token", unit_price_usdc: 0.0001, meter_granularity: "per_token", settle_threshold_usdc: 250, max_session_usdc: 5, expiry_hours: 48, close_terms: "settle_on_close", contact: "b@a.com" });
check("version", s1.version === "ms.v1");
check("unit price", s1.unit_price_usdc === 0.0001);
check("granularity kept", s1.meter_granularity === "per_token");
check("threshold kept", s1.settle_threshold_usdc === 250);
check("cap kept", s1.max_session_usdc === 5);
check("expiry kept", s1.expiry_hours === 48);
check("close terms kept", s1.close_terms === "settle_on_close");

const g1 = gradeMs(s1);
check("ready", g1.verdict === "ms_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeMs(null);
check("missing", g2.verdict === "ms_missing" && g2.score === 0);
check("present false", g2.signals.present === false);

const g3 = gradeMs({ version: "ms.v1", unit_price_usdc: 0.002, meter_granularity: "per_request", settle_threshold_usdc: 100, close_terms: "settle_on_close" });
check("partial", g3.verdict === "ms_partial");
check("cap false", g3.signals.session_cap_present === false);
check("present true", g3.signals.present === true);

const g4 = gradeMs({ ...s1, unit_price_usdc: 0 });
check("zero price", g4.signals.unit_price_positive === false);

const g5 = gradeMs({ ...s1, meter_granularity: "per_keystroke" });
check("bad granularity", g5.signals.meter_granularity_valid === false);

const g6 = gradeMs({ ...s1, settle_threshold_usdc: 100.5 });
check("non-integer threshold", g6.signals.settle_threshold_sane === false);

const g7 = gradeMs({ ...s1, settle_threshold_usdc: 20000 });
check("huge threshold", g7.signals.settle_threshold_sane === false);

const g8 = gradeMs({ ...s1, close_terms: "whenever" });
check("bad close terms", g8.signals.close_terms_declared === false);

const g9 = gradeMs({ ...s1, version: "v9" });
check("wrong version", g9.signals.version === false);

const g10 = gradeMs("string");
check("non-object missing", g10.verdict === "ms_missing");

const d1 = makeMs({ service: "https://a.com" });
check("default price", d1.unit_price_usdc === 0.002);
check("default granularity", d1.meter_granularity === "per_request");
check("default threshold", d1.settle_threshold_usdc === 100);
check("default expiry", d1.expiry_hours === 24);
check("default close terms", d1.close_terms === "settle_on_close");

check("MS_VERSION", MS_VERSION === "ms.v1");
check("slug", meteredSessionTool.slug === "x402-metered-session");
check("desc slug", meteredSessionTool.description.includes("x402-metered-session"));
check("desc <= 500", meteredSessionTool.description.length <= 500);
check("priceAtomic", meteredSessionTool.priceAtomic === 2000);
check("required empty", Array.isArray(meteredSessionTool.required) && meteredSessionTool.required.length === 0);
check("bad mode", meteredSessionTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad threshold", meteredSessionTool.validate({ settle_threshold_usdc: 99999 })?.error === "settle_threshold_out_of_range");
check("bad expiry", meteredSessionTool.validate({ expiry_hours: 0 })?.error === "expiry_out_of_range");
check("bad granularity", meteredSessionTool.validate({ meter_granularity: "per_keystroke" })?.error === "granularity_invalid");
check("bad close terms", meteredSessionTool.validate({ close_terms: "whenever" })?.error === "close_terms_invalid");
check("bad price", meteredSessionTool.validate({ unit_price_usdc: -1 })?.error === "unit_price_must_be_positive");
check("make ok", meteredSessionTool.validate({})?.ok === true);
check("check needs ms", meteredSessionTool.validate({ mode: "check" })?.error === "ms_required_for_check");
check("check ok", meteredSessionTool.validate({ mode: "check", ms: "{}" })?.ok === true);

const run1 = await meteredSessionTool.run({ mode: "make", service: "https://a.com/api/job", unit_name: "request", unit_price_usdc: 0.002, meter_granularity: "per_request", settle_threshold_usdc: 100, max_session_usdc: 10, expiry_hours: 24, close_terms: "settle_on_close", contact: "b@a.com" });
check("make run", run1.ok && run1.result.ms.version === "ms.v1");
check("make self ready", run1.result.self_check.verdict === "ms_ready");
check("notes present", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await meteredSessionTool.run({ mode: "check", ms: JSON.stringify(run1.result.ms) });
check("check ready", run2.result.verdict === "ms_ready");
check("check notes", run2.result.signals && run2.result.fixes && run2.result.verdict && typeof run2.result.score === "number");
const run3 = await meteredSessionTool.run({ mode: "check", ms: "{}" });
check("bare block missing", run3.result.verdict === "ms_missing");
const run4 = await meteredSessionTool.run({ mode: "check", ms: "junk" });
check("broken missing", run4.result.verdict === "ms_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
