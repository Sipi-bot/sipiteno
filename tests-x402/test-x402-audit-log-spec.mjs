
import { makeAuditSpec, gradeAuditSpec, AUDIT_SPEC_VERSION, CANONICAL_EVENT_FIELDS, auditLogSpecTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-audit-log-spec.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeAuditSpec({ retention_days: 730, storage_hint: "append-only JSONL in cold storage", log_url: "https://a.com/audit" });
check("version", s1.version === "al.v1");
check("retention", s1.retention_days === 730);
check("canonical fields", JSON.stringify(s1.event_fields) === JSON.stringify(["ts", "agent_id", "endpoint", "amount", "decision"]));
check("default storage hint long", s1.storage_hint.length >= 15);
check("fields exported const", CANONICAL_EVENT_FIELDS.length === 5 && CANONICAL_EVENT_FIELDS[0] === "ts");

const g1 = gradeAuditSpec(s1);
check("ready", g1.verdict === "al_ready");
check("score 100", g1.score === 100);
check("6 signals", g1.total === 6);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeAuditSpec(null);
check("missing", g2.verdict === "al_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeAuditSpec({ version: "al.v1", retention_days: 365, binding: "seller_declared", storage_hint: "append-only JSONL, immutable" });
check("partial", g3.verdict === "al_partial");
check("fields false", g3.signals.canonical_fields === false);

const g4 = gradeAuditSpec({ ...s1, retention_days: 7 });
check("short retention", g4.signals.retention_sane === false);

const g5 = gradeAuditSpec({ ...s1, retention_days: 9000 });
check("long retention insane", g5.signals.retention_sane === false);

const g6 = gradeAuditSpec({ ...s1, storage_hint: "json" });
check("short hint", g6.signals.storage_hinted === false);

const g7 = gradeAuditSpec({ ...s1, version: "v9" });
check("wrong version", g7.signals.version_declared === false);

const g8 = gradeAuditSpec("string");
check("non-object missing", g8.verdict === "al_missing");

const g9 = gradeAuditSpec({ ...s1, event_fields: ["ts", "agent_id"] });
check("partial fields rejected", g9.signals.canonical_fields === false);

const def = makeAuditSpec({});
check("default retention 365", def.retention_days === 365);

check("AUDIT_SPEC_VERSION", AUDIT_SPEC_VERSION === "al.v1");
check("slug", auditLogSpecTool.slug === "x402-audit-log-spec");
check("desc slug", auditLogSpecTool.description.includes("x402-audit-log-spec"));
check("desc <= 500", auditLogSpecTool.description.length <= 500);
check("priceAtomic", auditLogSpecTool.priceAtomic === 2000);
check("bad mode", auditLogSpecTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad retention", auditLogSpecTool.validate({ retention_days: 0 })?.error === "retention_out_of_range");
check("make ok", auditLogSpecTool.validate({})?.ok === true);
check("check needs spec", auditLogSpecTool.validate({ mode: "check" })?.error === "spec_required_for_check");
check("check ok", auditLogSpecTool.validate({ mode: "check", spec: "{}" })?.ok === true);

const run1 = await auditLogSpecTool.run({ mode: "make", retention_days: 730, log_url: "https://a.com/audit" });
check("make run", run1.ok && run1.result.spec.version === "al.v1");
check("make self ready", run1.result.self_check.verdict === "al_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await auditLogSpecTool.run({ mode: "check", spec: JSON.stringify(run1.result.spec) });
check("check ready", run2.result.verdict === "al_ready");
const run3 = await auditLogSpecTool.run({ mode: "check", spec: "{}" });
check("bare block missing", run3.result.verdict === "al_missing");
const run4 = await auditLogSpecTool.run({ mode: "check", spec: "junk" });
check("broken missing", run4.result.verdict === "al_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
