
import { makePh, gradePh, PH_VERSION, RELEASE_RAILS, paymentHoldTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-payment-hold.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const b1 = makePh({ endpoint: "https://a.com/api", hold_window_hours: 48, release_condition: "buyer confirms output matches spec", settlement_rail: "base_usdc" });
check("version", b1.version === "ph.v1");
check("window", b1.hold_window_hours === 48);
check("refund guard default true", b1.refund_if_not_released === true);
check("rail kept", b1.settlement_rail === "base_usdc");
check("binding", b1.binding === "seller_declared");

const g1 = gradePh(b1);
check("ready", g1.verdict === "ph_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradePh(null);
check("missing", g2.verdict === "ph_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradePh({ version: "ph.v1", hold_window_hours: 72, endpoint: "https://a.com/api", binding: "seller_declared", settlement_rail: "base_usdc" });
check("partial", g3.verdict === "ph_partial");
check("release false", g3.signals.release_condition_defined === false);
check("refund false", g3.signals.refund_guard === false);

const g4 = gradePh({ ...b1, hold_window_hours: 5000 });
check("insane window", g4.signals.hold_window_sane === false);

const g5 = gradePh({ ...b1, hold_window_hours: 0 });
check("zero window", g5.signals.hold_window_sane === false);

const g6 = gradePh({ ...b1, refund_if_not_released: false });
check("no refund guard", g6.signals.refund_guard === false);

const g7 = gradePh({ ...b1, version: "ph.v9" });
check("wrong version", g7.signals.version_declared === false);

const g9 = gradePh(42);
check("non-object missing", g9.verdict === "ph_missing");

const d = makePh({});
check("default window 72", d.hold_window_hours === 72);
check("default rail", d.settlement_rail === "base_usdc");
check("short release rejected", gradePh({ ...b1, release_condition: "ok" }).signals.release_condition_defined === false);

check("PH_VERSION", PH_VERSION === "ph.v1");
check("rails", Array.isArray(RELEASE_RAILS) && RELEASE_RAILS.includes("base_usdt"));
check("slug", paymentHoldTool.slug === "x402-payment-hold");
check("desc slug", paymentHoldTool.description.includes("x402-payment-hold"));
check("desc <= 500", paymentHoldTool.description.length <= 500);
check("price", paymentHoldTool.priceAtomic === 2000);
check("bad mode", paymentHoldTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad window", paymentHoldTool.validate({ hold_window_hours: 999 })?.error === "hold_window_out_of_range");
check("bad rail", paymentHoldTool.validate({ settlement_rail: "sol" })?.error === "settlement_rail_unknown");
check("bad refund flag", paymentHoldTool.validate({ refund_if_not_released: "maybe" })?.error === "refund_flag_must_be_boolean");
check("make ok", paymentHoldTool.validate({})?.ok === true);
check("make refund string ok", paymentHoldTool.validate({ refund_if_not_released: "false" })?.value.refund_if_not_released === false);
check("check needs ph", paymentHoldTool.validate({ mode: "check" })?.error === "ph_required_for_check");
check("check ok", paymentHoldTool.validate({ mode: "check", ph: "{}" })?.ok === true);

const run1 = await paymentHoldTool.run({ mode: "make", endpoint: "https://a.com/api", hold_window_hours: 48, release_condition: "buyer confirms output matches spec", settlement_rail: "base_usdc" });
check("make run", run1.ok && run1.result.ph.version === "ph.v1");
check("make self ready", run1.result.self_check.verdict === "ph_ready");
check("make notes", !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note && !!run1.result.headline && !!run1.result.action);

const run2 = await paymentHoldTool.run({ mode: "check", ph: JSON.stringify(run1.result.ph) });
check("check ready", run2.result.verdict === "ph_ready");
check("check notes", !!run2.result.source_note && !!run2.result.money_note);
const run3 = await paymentHoldTool.run({ mode: "check", ph: "{}" });
check("bare block missing", run3.result.verdict === "ph_missing");
const run4 = await paymentHoldTool.run({ mode: "check", ph: "junk" });
check("broken missing", run4.result.verdict === "ph_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
