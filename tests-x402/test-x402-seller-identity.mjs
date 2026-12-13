import { makeSi, gradeSi, SI_VERSION, sellerIdentityTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-seller-identity.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const s1 = makeSi({ operator_name: "Sipiteno Ltd", endpoint: "https://seller.example/api/paid", contact: "support@seller.example", jurisdiction: "CY", since: "2024-03-01" });
check("version + operator", s1.version === "si.v1" && s1.operator_name === "Sipiteno Ltd");
check("fields carried", s1.endpoint === "https://seller.example/api/paid" && s1.jurisdiction === "CY" && s1.since === "2024-03-01");
check("identity kind default", s1.identity === "seller_declared");

const g1 = gradeSi(s1);
check("ready + score 100", g1.verdict === "si_ready" && g1.score === 100);
check("7 signals, no fixes", g1.total === 7 && g1.fixes.length === 0);

const g2 = gradeSi(null);
check("missing", g2.verdict === "si_missing" && g2.score === 0 && g2.signals.block_present === false);

const g3 = gradeSi({ ...s1, operator_name: "X" });
check("short operator rejected -> partial", g3.signals.operator_named === false && g3.verdict === "si_partial");
check("http + non-url endpoint rejected", gradeSi({ ...s1, endpoint: "http://seller.example/api" }).signals.endpoint_given === false && gradeSi({ ...s1, endpoint: "seller.example/api" }).signals.endpoint_given === false);
check("bad contact rejected", gradeSi({ ...s1, contact: "nope" }).signals.contact_given === false);
check("missing jurisdiction rejected", gradeSi({ ...s1, jurisdiction: "" }).signals.jurisdiction_declared === false);
check("future/unparseable since rejected", gradeSi({ ...s1, since: "2032-01-01" }).signals.since_declared === false && gradeSi({ ...s1, since: "long ago" }).signals.since_declared === false);
check("wrong version", gradeSi({ ...s1, version: "v2" }).signals.version_declared === false);
check("non-object missing", gradeSi("string").verdict === "si_missing");

check("SI_VERSION const", SI_VERSION === "si.v1");
check("slug + price", sellerIdentityTool.slug === "x402-seller-identity" && sellerIdentityTool.priceAtomic === 2000);
check("desc slug + <= 500", sellerIdentityTool.description.includes("x402-seller-identity") && sellerIdentityTool.description.length <= 500);
check("bad mode", sellerIdentityTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("operator required", sellerIdentityTool.validate({ endpoint: "https://a.com/x" })?.error === "operator_name_required_for_make");
check("https endpoint enforced", sellerIdentityTool.validate({ operator_name: "Op", endpoint: "ftp://a.com/x" })?.error === "endpoint_must_be_absolute_https_url");
check("bad since date", sellerIdentityTool.validate({ operator_name: "Op", endpoint: "https://a.com/x", since: "tomorrow-ish" })?.error === "since_not_parseable_date");
check("make ok", sellerIdentityTool.validate({ operator_name: "Op", endpoint: "https://a.com/x" })?.ok === true);
check("check needs si / ok", sellerIdentityTool.validate({ mode: "check" })?.error === "si_required_for_check" && sellerIdentityTool.validate({ mode: "check", si: "{}" })?.ok === true);

const run1 = await sellerIdentityTool.run({ mode: "make", operator_name: "Sipiteno Ltd", endpoint: "https://seller.example/api/paid", contact: "support@seller.example", jurisdiction: "CY", since: "2024-03-01" });
check("make run + self ready", run1.ok && run1.result.si.version === "si.v1" && run1.result.self_check.verdict === "si_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await sellerIdentityTool.run({ mode: "check", si: JSON.stringify(run1.result.si) });
check("check ready", run2.result.verdict === "si_ready");
check("bare/broken block missing", (await sellerIdentityTool.run({ mode: "check", si: "{}" })).result.verdict === "si_missing" && (await sellerIdentityTool.run({ mode: "check", si: "junk" })).result.verdict === "si_missing");
check("check notes", !!run2.result.source_note && !!run2.result.context_note && !!run2.result.money_note && !!run2.result.action && !!run2.result.headline);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
