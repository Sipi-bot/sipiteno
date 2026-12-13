
import { makeCs, gradeCs, CS_VERSION, VERIFY_METHODS, ON_FAIL_ACTIONS, conditionalSettlementTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-conditional-settlement.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeCs({ endpoint: "https://a.com/api", trigger_condition: "HTTP 200 and result.total > 0", max_amount: 5000, verify_method: "oracle_confirm", on_fail: "auto_refund" });
check("version", s1.version === "cs.v1");
check("max int", s1.max_amount === 5000);
check("verify kept", s1.verify_method === "oracle_confirm");
check("binding", s1.binding === "seller_declared");
check("default expiry 24", s1.expires_hours === 24);

const g1 = gradeCs(s1);
check("ready", g1.verdict === "cs_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeCs(null);
check("missing", g2.verdict === "cs_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeCs({ version: "cs.v1", trigger_condition: "any output at all", max_amount: 10, binding: "seller_declared", endpoint: "https://a.com/api" });
check("partial", g3.verdict === "cs_partial");
check("verify false", g3.signals.verify_method_known === false);
check("on_fail false", g3.signals.on_fail_known === false);

const g4 = gradeCs({ ...s1, trigger_condition: "ok" });
check("short trigger", g4.signals.trigger_defined === false);

const g5 = gradeCs({ ...s1, max_amount: 12.5 });
check("float max rejected", g5.signals.max_amount_sane === false);

const g6 = gradeCs({ ...s1, max_amount: 0 });
check("zero max rejected", g6.signals.max_amount_sane === false);

const g7 = gradeCs({ ...s1, version: "cs.v2" });
check("wrong version", g7.signals.version_declared === false);

const g9 = gradeCs("string");
check("non-object missing", g9.verdict === "cs_missing");

const d = makeCs({});
check("default verify", d.verify_method === "response_hash_match");
check("default on_fail", d.on_fail === "auto_refund");

check("CS_VERSION", CS_VERSION === "cs.v1");
check("verify list", VERIFY_METHODS.includes("buyer_confirm") && VERIFY_METHODS.length === 4);
check("onfail list", ON_FAIL_ACTIONS.includes("escalate_to_seller") && ON_FAIL_ACTIONS.length === 3);
check("slug", conditionalSettlementTool.slug === "x402-conditional-settlement");
check("desc slug", conditionalSettlementTool.description.includes("x402-conditional-settlement"));
check("desc <= 500", conditionalSettlementTool.description.length <= 500);
check("price", conditionalSettlementTool.priceAtomic === 2000);
check("bad mode", conditionalSettlementTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad max", conditionalSettlementTool.validate({ max_amount: 0 })?.error === "max_amount_must_be_positive_integer");
check("bad verify", conditionalSettlementTool.validate({ max_amount: 100, verify_method: "vibes" })?.error === "verify_method_unknown");
check("bad onfail", conditionalSettlementTool.validate({ max_amount: 100, on_fail: "shrug" })?.error === "on_fail_unknown");
check("bad expiry", conditionalSettlementTool.validate({ max_amount: 100, expires_hours: 0 })?.error === "expires_hours_out_of_range");
check("make ok", conditionalSettlementTool.validate({ max_amount: 100 })?.ok === true);
check("check needs cs", conditionalSettlementTool.validate({ mode: "check" })?.error === "cs_required_for_check");
check("check ok", conditionalSettlementTool.validate({ mode: "check", cs: "{}" })?.ok === true);

const run1 = await conditionalSettlementTool.run({ mode: "make", endpoint: "https://a.com/api", trigger_condition: "HTTP 200 and items.length >= 3", max_amount: 5000, verify_method: "response_hash_match", on_fail: "auto_refund" });
check("make run", run1.ok && run1.result.cs.version === "cs.v1");
check("make self ready", run1.result.self_check.verdict === "cs_ready");
check("make notes", !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note && !!run1.result.headline && !!run1.result.action);

const run2 = await conditionalSettlementTool.run({ mode: "check", cs: JSON.stringify(run1.result.cs) });
check("check ready", run2.result.verdict === "cs_ready");
check("check notes", !!run2.result.source_note && !!run2.result.money_note);
const run3 = await conditionalSettlementTool.run({ mode: "check", cs: "{}" });
check("bare block missing", run3.result.verdict === "cs_missing");
const run4 = await conditionalSettlementTool.run({ mode: "check", cs: "junk" });
check("broken missing", run4.result.verdict === "cs_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
