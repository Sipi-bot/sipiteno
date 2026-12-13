import { makePoa, gradePoa, POA_VERSION, SIGNATURE_PLACEHOLDER, proofOfAgencyTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-proof-of-agency.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const p1 = makePoa({ agent_id: "buyer-agent-7", principal_ref: "0xabc...def", scopes: "purchase_up_to_0.05_usdc, browse_catalog", expiry: "2032-01-01" });
check("version + placeholder", p1.version === "poa.v1" && p1.signature === SIGNATURE_PLACEHOLDER);
check("scopes parsed", p1.scopes.length === 2 && p1.scopes[1] === "browse_catalog");
check("dated mode + default binding", p1.expiry_mode === "dated" && p1.binding === "principal_declared");

const g1 = gradePoa(p1);
check("ready + score 100", g1.verdict === "poa_ready" && g1.score === 100);
check("7 signals, no fixes", g1.total === 7 && g1.fixes.length === 0);

const g2 = gradePoa(null);
check("missing", g2.verdict === "poa_missing" && g2.score === 0 && g2.signals.block_present === false);

const g3 = gradePoa({ version: "poa.v1", agent_id: "a-1", principal_ref: "org:acme", scopes: ["read_only"], expiry: "2032-01-01", binding: "principal_declared" });
check("array scopes ready", g3.verdict === "poa_ready");

const g4 = gradePoa({ version: "poa.v1", agent_id: "a-1", principal_ref: "org:acme", scopes: ["read_only"], expiry: "2020-01-01", binding: "principal_declared" });
check("past expiry fails -> partial", g4.signals.expiry_declared === false && g4.verdict === "poa_partial");

const p2 = makePoa({ agent_id: "a-1", principal_ref: "org:acme", scopes: "purchase", expiry_absent: true });
check("explicit no-expiry passes", p2.expiry_mode === "no_expiry" && gradePoa(p2).signals.expiry_declared === true);

const g6 = gradePoa({ ...p1, expiry: null, expiry_mode: "unset" });
check("silent expiry fails", g6.signals.expiry_declared === false);
check("trivial scope rejected", gradePoa({ ...p1, scopes: ["x"] }).signals.scopes_listed === false);
check("wrong version", gradePoa({ ...p1, version: "v9" }).signals.version_declared === false);
check("missing binding", gradePoa({ ...p1, binding: "" }).signals.binding_declared === false);
check("non-object/array missing", gradePoa("string").verdict === "poa_missing" && gradePoa([1]).verdict === "poa_missing");

check("POA_VERSION const", POA_VERSION === "poa.v1");
check("slug + price", proofOfAgencyTool.slug === "x402-proof-of-agency" && proofOfAgencyTool.priceAtomic === 2000);
check("desc slug + <= 500", proofOfAgencyTool.description.includes("x402-proof-of-agency") && proofOfAgencyTool.description.length <= 500);
check("bad mode", proofOfAgencyTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("make required fields", proofOfAgencyTool.validate({ principal_ref: "p", scopes: "s" })?.error === "agent_id_required_for_make" && proofOfAgencyTool.validate({ agent_id: "a", scopes: "s" })?.error === "principal_ref_required_for_make" && proofOfAgencyTool.validate({ agent_id: "a", principal_ref: "p" })?.error === "scopes_required_for_make");
check("bad expiry date", proofOfAgencyTool.validate({ agent_id: "a", principal_ref: "p", scopes: "s", expiry: "not-a-date" })?.error === "expiry_not_parseable_date");
check("make ok", proofOfAgencyTool.validate({ agent_id: "a", principal_ref: "p", scopes: "s" })?.ok === true);
check("check needs poa / ok", proofOfAgencyTool.validate({ mode: "check" })?.error === "poa_required_for_check" && proofOfAgencyTool.validate({ mode: "check", poa: "{}" })?.ok === true);

const run1 = await proofOfAgencyTool.run({ mode: "make", agent_id: "buyer-agent-7", principal_ref: "0xabc...def", scopes: "purchase_up_to_0.05_usdc", expiry: "2032-01-01" });
check("make run + self ready", run1.ok && run1.result.poa.version === "poa.v1" && run1.result.self_check.verdict === "poa_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await proofOfAgencyTool.run({ mode: "check", poa: JSON.stringify(run1.result.poa) });
check("check ready", run2.result.verdict === "poa_ready");
check("bare/broken block missing", proofOfAgencyTool.validate({ mode: "check", poa: "{}" }).ok && (await proofOfAgencyTool.run({ mode: "check", poa: "{}" })).result.verdict === "poa_missing" && (await proofOfAgencyTool.run({ mode: "check", poa: "junk" })).result.verdict === "poa_missing");
check("check notes", !!run2.result.source_note && !!run2.result.context_note && !!run2.result.money_note && !!run2.result.action && !!run2.result.headline);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
