import { makePa, gradePa, PA_VERSION, payerAttestationTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-payer-attestation.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const W = "0x1111111111111111111111111111111111111111";
const a1 = makePa({ identity_wallet: W, principal: "acme-procurement", max_per_call_usdc: 0.05, max_daily_usdc: 0.5, contact: "agents@acme.example" });
check("version + wallet", a1.version === "pa.v1" && a1.identity_wallet === W);
check("envelope numbers", a1.spend_envelope.max_per_call_usdc === 0.05 && a1.spend_envelope.max_daily_usdc === 0.5);
check("default caps + attestation", a1.attestation === "self_declared" && makePa({ identity_wallet: W, principal: "p" }).spend_envelope.max_per_call_usdc === 0.01 && makePa({ identity_wallet: W, principal: "p" }).spend_envelope.max_daily_usdc === 0.25);

const g1 = gradePa(a1);
check("ready + score 100", g1.verdict === "pa_ready" && g1.score === 100);
check("7 signals, no fixes", g1.total === 7 && g1.fixes.length === 0);

const g2 = gradePa(null);
check("missing", g2.verdict === "pa_missing" && g2.score === 0 && g2.signals.block_present === false);

const g3 = gradePa({ version: "pa.v1", identity_wallet: W, principal: "acme", spend_envelope: { max_per_call_usdc: 0.01, max_daily_usdc: 0.25 }, contact: "a@b.co", attestation: "self_declared" });
check("ready via nested envelope", g3.verdict === "pa_ready");

const g4 = gradePa({ version: "pa.v1", identity_wallet: "not-a-wallet", principal: "acme", spend_envelope: { max_per_call_usdc: 0.01, max_daily_usdc: 0.25 }, contact: "a@b.co", attestation: "self_declared" });
check("bad wallet rejected -> partial", g4.signals.wallet_given === false && g4.verdict === "pa_partial");

const g5 = gradePa({ ...a1, spend_envelope: {} });
check("empty envelope rejected", g5.signals.envelope_declared === false);
check("wrong version", gradePa({ ...a1, version: "v2" }).signals.version_declared === false);
check("missing principal", gradePa({ ...a1, principal: "" }).signals.principal_given === false);
check("bad contact + attestation kind", gradePa({ ...a1, contact: "nope" }).signals.contact_given === false && gradePa({ ...a1, attestation: "" }).signals.self_attested_declared === false);
check("non-object missing", gradePa("string").verdict === "pa_missing");

check("PA_VERSION const", PA_VERSION === "pa.v1");
check("slug + price", payerAttestationTool.slug === "x402-payer-attestation" && payerAttestationTool.priceAtomic === 2000);
check("desc slug + <= 500", payerAttestationTool.description.includes("x402-payer-attestation") && payerAttestationTool.description.length <= 500);
check("bad mode", payerAttestationTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("wallet shape enforced", payerAttestationTool.validate({ identity_wallet: "0x123", principal: "p" })?.error === "identity_wallet_must_be_0x40hex" && payerAttestationTool.validate({ identity_wallet: W })?.error === "principal_required_for_make");
check("caps out of range", payerAttestationTool.validate({ identity_wallet: W, principal: "p", max_per_call_usdc: 999 })?.error === "max_per_call_out_of_range" && payerAttestationTool.validate({ identity_wallet: W, principal: "p", max_daily_usdc: 0 })?.error === "max_daily_out_of_range");
check("daily below per-call", payerAttestationTool.validate({ identity_wallet: W, principal: "p", max_per_call_usdc: 0.5, max_daily_usdc: 0.1 })?.error === "max_daily_below_max_per_call");
check("make ok", payerAttestationTool.validate({ identity_wallet: W, principal: "p" })?.ok === true);
check("check needs pa / ok", payerAttestationTool.validate({ mode: "check" })?.error === "pa_required_for_check" && payerAttestationTool.validate({ mode: "check", pa: "{}" })?.ok === true);

const run1 = await payerAttestationTool.run({ mode: "make", identity_wallet: W, principal: "acme-procurement", max_per_call_usdc: 0.05, max_daily_usdc: 0.5, contact: "agents@acme.example" });
check("make run + self ready", run1.ok && run1.result.pa.version === "pa.v1" && run1.result.self_check.verdict === "pa_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await payerAttestationTool.run({ mode: "check", pa: JSON.stringify(run1.result.pa) });
check("check ready", run2.result.verdict === "pa_ready");
check("bare/broken block missing", (await payerAttestationTool.run({ mode: "check", pa: "{}" })).result.verdict === "pa_missing" && (await payerAttestationTool.run({ mode: "check", pa: "junk" })).result.verdict === "pa_missing");
check("check notes", !!run2.result.source_note && !!run2.result.context_note && !!run2.result.money_note && !!run2.result.action && !!run2.result.headline);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
