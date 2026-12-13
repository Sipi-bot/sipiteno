
import { makeLiabilityTerms, gradeLiabilityTerms, LIABILITY_VERSION, liabilityTermsTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-liability-terms.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeLiabilityTerms({ endpoint: "https://seller.example/api/paid", responsible_party: "Seller Ltd", agent_share_pct: 30, cap_usdc: 25, contact: "legal@seller.example" });
check("version", s1.version === "lt.v1");
check("party", s1.responsible_party === "Seller Ltd");
check("split owner derived", s1.liability_split.agent_pct === 30 && s1.liability_split.owner_pct === 70);
check("split sums 100", s1.liability_split.agent_pct + s1.liability_split.owner_pct === 100);
check("cap", s1.cap_usdc === 25);
check("default note long", s1.governing_note.length >= 20);
check("binding default", s1.binding === "seller_declared");

const g1 = gradeLiabilityTerms(s1);
check("ready", g1.verdict === "lt_ready");
check("score 100", g1.score === 100);
check("9 signals", g1.total === 9);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeLiabilityTerms(null);
check("missing", g2.verdict === "lt_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeLiabilityTerms({ version: "lt.v1", endpoint: "https://seller.example/api/paid", responsible_party: "Seller Ltd", liability_split: { agent_pct: 0, owner_pct: 100 }, cap_usdc: 10, contact: "legal@seller.example", binding: "seller_declared" });
check("partial band", g3.verdict === "lt_partial" && g3.score === 89);
check("note false", g3.signals.note_given === false);

const g4 = gradeLiabilityTerms({ version: "v9", responsible_party: "x", liability_split: { agent_pct: 40, owner_pct: 50 }, cap_usdc: 0, governing_note: "short", endpoint: "http://x", contact: "nope", binding: "" });
check("all bad missing", g4.verdict === "lt_missing");
check("version false", g4.signals.version_declared === false);
check("party false", g4.signals.party_given === false);
check("split false", g4.signals.split_valid === false);
check("cap false", g4.signals.cap_sane === false);
check("note false", g4.signals.note_given === false);
check("endpoint false", g4.signals.endpoint_given === false);
check("contact false", g4.signals.contact_given === false);

const g5 = gradeLiabilityTerms(42);
check("non-object missing", g5.verdict === "lt_missing");

const def = makeLiabilityTerms({});
check("default split 0/100", def.liability_split.agent_pct === 0 && def.liability_split.owner_pct === 100);
check("default cap 10", def.cap_usdc === 10);

check("LIABILITY_VERSION", LIABILITY_VERSION === "lt.v1");
check("slug", liabilityTermsTool.slug === "x402-liability-terms");
check("path", liabilityTermsTool.path === "/api/x402/x402-liability-terms");
check("desc slug", liabilityTermsTool.description.includes("x402-liability-terms"));
check("desc <= 500", liabilityTermsTool.description.length <= 500);
check("bad mode", liabilityTermsTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("shares mismatch", liabilityTermsTool.validate({ agent_share_pct: 40, owner_share_pct: 50 })?.error === "shares_must_sum_100");
check("shares negative", liabilityTermsTool.validate({ agent_share_pct: 120 })?.error === "shares_must_sum_100");
check("shares derived ok", liabilityTermsTool.validate({ agent_share_pct: 30 })?.ok === true);
check("bad cap", liabilityTermsTool.validate({ cap_usdc: 0 })?.error === "cap_out_of_range");
check("make ok", liabilityTermsTool.validate({})?.ok === true);
check("check needs terms", liabilityTermsTool.validate({ mode: "check" })?.error === "terms_required_for_check");
check("check ok", liabilityTermsTool.validate({ mode: "check", terms: "{}" })?.ok === true);

const run1 = await liabilityTermsTool.run({ mode: "make", endpoint: "https://seller.example/api/paid", responsible_party: "Seller Ltd", cap_usdc: 10, contact: "legal@seller.example" });
check("make run", run1.ok && run1.result.terms.version === "lt.v1");
check("make self ready", run1.result.self_check.verdict === "lt_ready");
check("make notes", typeof run1.result.source_note === "string" && run1.result.source_note.includes("TechCrunch Disrupt 2026") && run1.result.context_note.includes("x402-dispute-log-spec"));

const run2 = await liabilityTermsTool.run({ mode: "check", terms: JSON.stringify(run1.result.terms) });
check("check ready", run2.result.verdict === "lt_ready");
const run3 = await liabilityTermsTool.run({ mode: "check", terms: "{}" });
check("bare block missing", run3.result.verdict === "lt_missing");
const run4 = await liabilityTermsTool.run({ mode: "check", terms: "junk" });
check("broken missing", run4.result.verdict === "lt_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
