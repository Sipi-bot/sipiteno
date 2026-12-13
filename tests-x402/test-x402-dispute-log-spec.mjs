
import { makeDisputeLogSpec, gradeDisputeLogSpec, DISPUTE_LOG_VERSION, disputeLogSpecTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-dispute-log-spec.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeDisputeLogSpec({ endpoint: "https://seller.example/api/paid", window_days: 30, decision_options: "refund_issued, refund_denied, escalated", evidence_required: "tx_hash, endpoint_response", contact: "d@seller.example" });
check("version", s1.version === "dl.v1");
check("window", s1.dispute_window_days === 30);
check("decision enum", s1.event_fields.find((f) => f.name === "decision").enum.length === 3);
check("evidence parsed", s1.evidence_required.length === 2 && s1.evidence_required[1] === "endpoint_response");
check("canonical fields", ["parties", "tx_hash", "evidence_links", "decision", "window"].every((n) => s1.event_fields.some((f) => f.name === n)));
check("binding default", s1.binding === "seller_declared");

const g1 = gradeDisputeLogSpec(s1);
check("ready", g1.verdict === "dl_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeDisputeLogSpec(null);
check("missing", g2.verdict === "dl_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeDisputeLogSpec({ version: "dl.v1", dispute_window_days: 30, event_fields: [{ name: "decision", enum: ["refund_issued"] }, { name: "parties" }, { name: "tx_hash" }, { name: "evidence_links" }, { name: "window" }], evidence_required: ["tx_hash"] });
check("partial band", g3.verdict === "dl_partial" && g3.score === 86);
check("partial passed", g3.passed === 6);
check("contact false", g3.signals.contact_given === false);

const g4 = gradeDisputeLogSpec({ version: "v9", dispute_window_days: 500, event_fields: [{ name: "decision" }], evidence_required: ["x"], contact: "nope" });
check("all bad missing", g4.verdict === "dl_missing");
check("version false", g4.signals.version_declared === false);
check("window false", g4.signals.window_sane === false);
check("decisions false", g4.signals.decisions_enumerated === false);
check("evidence false", g4.signals.evidence_listed === false);
check("fields false", g4.signals.fields_canonical === false);
check("contact false", g4.signals.contact_given === false);

const g5 = gradeDisputeLogSpec("string");
check("non-object missing", g5.verdict === "dl_missing");

const def = makeDisputeLogSpec({});
check("default window 30", def.dispute_window_days === 30);
check("default evidence", def.evidence_required.length === 3);
check("default decisions", def.event_fields.find((f) => f.name === "decision").enum.length === 3);

check("DISPUTE_LOG_VERSION", DISPUTE_LOG_VERSION === "dl.v1");
check("slug", disputeLogSpecTool.slug === "x402-dispute-log-spec");
check("path", disputeLogSpecTool.path === "/api/x402/x402-dispute-log-spec");
check("desc slug", disputeLogSpecTool.description.includes("x402-dispute-log-spec"));
check("desc <= 500", disputeLogSpecTool.description.length <= 500);
check("bad mode", disputeLogSpecTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad window", disputeLogSpecTool.validate({ window_days: 500 })?.error === "window_out_of_range");
check("make ok", disputeLogSpecTool.validate({})?.ok === true);
check("check needs spec", disputeLogSpecTool.validate({ mode: "check" })?.error === "spec_required_for_check");
check("check ok", disputeLogSpecTool.validate({ mode: "check", spec: "{}" })?.ok === true);

const run1 = await disputeLogSpecTool.run({ mode: "make", endpoint: "https://seller.example/api/paid", window_days: 30, contact: "d@seller.example", decision_options: "refund_issued,refund_denied" });
check("make run", run1.ok && run1.result.spec.version === "dl.v1");
check("make self ready", run1.result.self_check.verdict === "dl_ready");
check("make notes", typeof run1.result.source_note === "string" && run1.result.source_note.includes("TechCrunch Disrupt 2026") && run1.result.context_note.includes("x402-dispute-pack"));

const run2 = await disputeLogSpecTool.run({ mode: "check", spec: JSON.stringify(run1.result.spec) });
check("check ready", run2.result.verdict === "dl_ready");
const run3 = await disputeLogSpecTool.run({ mode: "check", spec: "{}" });
check("bare block missing", run3.result.verdict === "dl_missing");
const run4 = await disputeLogSpecTool.run({ mode: "check", spec: "junk" });
check("broken missing", run4.result.verdict === "dl_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
