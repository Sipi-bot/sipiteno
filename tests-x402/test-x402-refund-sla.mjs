
import { makeSla, gradeSla, SLA_VERSION, refundSlaTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-refund-sla.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeSla({ endpoint: "https://a.com/api", window_hours: 48, conditions: "endpoint_failed, wrong_output", contact: "r@a.com" });
check("version", s1.version === "rs.v1");
check("window", s1.refund_window_hours === 48);
check("conditions parsed", s1.conditions.length === 2 && s1.conditions[1] === "wrong_output");
check("default process long", s1.process.length >= 20);

const g1 = gradeSla(s1);
check("ready", g1.verdict === "rs_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeSla(null);
check("missing", g2.verdict === "rs_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeSla({ version: "rs.v1", refund_window_hours: 72, binding: "seller_declared", process: "email with tx hash and we decide in 24h" });
check("partial", g3.verdict === "rs_partial");
check("conditions false", g3.signals.conditions_listed === false);
check("contact false", g3.signals.contact_given === false);

const g4 = gradeSla({ ...s1, refund_window_hours: 5000 });
check("insane window", g4.signals.window_sane === false);

const g5 = gradeSla({ ...s1, conditions: ["x"] });
check("short condition rejected", g5.signals.conditions_listed === false);

const g6 = gradeSla({ ...s1, version: "v9" });
check("wrong version", g6.signals.version_declared === false);

const g7 = gradeSla({ ...s1, contact: "nope" });
check("bad contact", g7.signals.contact_given === false);

const g8 = gradeSla("string");
check("non-object missing", g8.verdict === "rs_missing");

const conds = makeSla({ endpoint: "https://a.com", conditions: "wrong_output" });
check("default window 72", conds.refund_window_hours === 72);

check("SLA_VERSION", SLA_VERSION === "rs.v1");
check("slug", refundSlaTool.slug === "x402-refund-sla");
check("desc slug", refundSlaTool.description.includes("x402-refund-sla"));
check("desc <= 500", refundSlaTool.description.length <= 500);
check("bad mode", refundSlaTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad window", refundSlaTool.validate({ window_hours: 9999 })?.error === "window_out_of_range");
check("make ok", refundSlaTool.validate({})?.ok === true);
check("check needs sla", refundSlaTool.validate({ mode: "check" })?.error === "sla_required_for_check");
check("check ok", refundSlaTool.validate({ mode: "check", sla: "{}" })?.ok === true);

const run1 = await refundSlaTool.run({ mode: "make", endpoint: "https://a.com/api", window_hours: 72, contact: "r@a.com", conditions: "endpoint_failed" });
check("make run", run1.ok && run1.result.sla.version === "rs.v1");
check("make self ready", run1.result.self_check.verdict === "rs_ready");

const run2 = await refundSlaTool.run({ mode: "check", sla: JSON.stringify(run1.result.sla) });
check("check ready", run2.result.verdict === "rs_ready");
const run3 = await refundSlaTool.run({ mode: "check", sla: "{}" });
check("bare block missing", run3.result.verdict === "rs_missing");
const run4 = await refundSlaTool.run({ mode: "check", sla: "junk" });
check("broken missing", run4.result.verdict === "rs_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
