
import { makeFl, gradeFl, FL_VERSION, frictionLogTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-friction-log.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const steps = [
  { step: "open metered session", expected: "402 with session terms", actual: "402 looped with no session field", severity: "blocker", repro_hint: "curl -H accept:application/json" },
  { step: "settle at close", expected: "one settlement for accrued units", actual: "two settlements, second for 0 USDC", severity: "major", repro_hint: "close session twice" },
];
const s1 = makeFl({ service_url: "https://a.com/api/job", job_ref: "sess_abc123", steps, outcome: "failed", feedback_contact: "buyer@agent.example" });
check("version", s1.version === "fl.v1");
check("url kept", s1.service_url === "https://a.com/api/job");
check("job ref kept", s1.job_ref === "sess_abc123");
check("two steps", s1.steps.length === 2);
check("step fields", s1.steps[0].expected === "402 with session terms" && s1.steps[0].actual.includes("looped"));
check("severity kept", s1.steps[1].severity === "major");
check("outcome kept", s1.outcome === "failed");
check("contact kept", s1.feedback_contact === "buyer@agent.example");

const g1 = gradeFl(s1);
check("ready", g1.verdict === "fl_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeFl(null);
check("missing", g2.verdict === "fl_missing" && g2.score === 0);
check("present false", g2.signals.present === false);

const g3 = gradeFl({ version: "fl.v1", service_url: "https://a.com/api/job", outcome: "failed", feedback_contact: "buyer@agent.example", steps: [{ expected: "", actual: "y", severity: "minor" }] });
check("partial", g3.verdict === "fl_partial");
check("step missing field", g3.signals.steps_nonempty_with_expected_actual === false && g3.signals.severity_valid === true && g3.signals.version === true);

const g4 = gradeFl({ ...s1, service_url: "http://a.com/api/job" });
check("non-https url", g4.signals.service_url_https === false);

const g5 = gradeFl({ ...s1, steps: [] });
check("empty steps", g5.signals.steps_nonempty_with_expected_actual === false && g5.signals.severity_valid === false);

const g6 = gradeFl({ ...s1, steps: [{ expected: "", actual: "y", severity: "minor" }] });
check("missing expected", g6.signals.steps_nonempty_with_expected_actual === false);

const g7 = gradeFl({ ...s1, steps: [{ expected: "x", actual: "y", severity: "critical" }] });
check("bad severity", g7.signals.severity_valid === false);

const g8 = gradeFl({ ...s1, outcome: "meh" });
check("bad outcome", g8.signals.outcome_declared === false);

const g9 = gradeFl({ ...s1, feedback_contact: "nope" });
check("bad contact", g9.signals.feedback_contact === false);

const g10 = gradeFl({ ...s1, version: "v9" });
check("wrong version", g10.signals.version === false);

const g11 = gradeFl("string");
check("non-object missing", g11.verdict === "fl_missing");

const d1 = makeFl({ service_url: "https://a.com", steps: [{ expected: "a", actual: "b", severity: "critical" }] });
check("default outcome", d1.outcome === "partial");
check("default severity", d1.steps[0].severity === "minor");

check("FL_VERSION", FL_VERSION === "fl.v1");
check("slug", frictionLogTool.slug === "x402-friction-log");
check("desc slug", frictionLogTool.description.includes("x402-friction-log"));
check("desc <= 500", frictionLogTool.description.length <= 500);
check("priceAtomic", frictionLogTool.priceAtomic === 2000);
check("required empty", Array.isArray(frictionLogTool.required) && frictionLogTool.required.length === 0);
check("bad mode", frictionLogTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad steps json", frictionLogTool.validate({ steps: "{oops" })?.error === "steps_invalid_json");
check("steps not array", frictionLogTool.validate({ steps: '{"a":1}' })?.error === "steps_must_be_array");
check("bad outcome", frictionLogTool.validate({ outcome: "meh" })?.error === "outcome_must_be_success_failed_or_partial");
check("make ok", frictionLogTool.validate({})?.ok === true);
check("check needs fl", frictionLogTool.validate({ mode: "check" })?.error === "fl_required_for_check");
check("check ok", frictionLogTool.validate({ mode: "check", fl: "{}" })?.ok === true);

const run1 = await frictionLogTool.run({ mode: "make", service_url: "https://a.com/api/job", job_ref: "sess_abc123", steps: JSON.stringify(steps), outcome: "failed", feedback_contact: "buyer@agent.example" });
check("make run", run1.ok && run1.result.fl.version === "fl.v1");
check("make self ready", run1.result.self_check.verdict === "fl_ready");
check("notes present", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await frictionLogTool.run({ mode: "check", fl: JSON.stringify(run1.result.fl) });
check("check ready", run2.result.verdict === "fl_ready");
const run3 = await frictionLogTool.run({ mode: "check", fl: "{}" });
check("bare block missing", run3.result.verdict === "fl_missing");
const run4 = await frictionLogTool.run({ mode: "check", fl: "junk" });
check("broken missing", run4.result.verdict === "fl_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
