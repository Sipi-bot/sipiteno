
import { checkJurisdiction, JURISDICTION_TABLE_VERSION, jurisdictionCheckTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-jurisdiction-check.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const r1 = checkJurisdiction("UA", "US");
check("ok", r1.ok === true);
check("standard_review known pair", r1.verdict === "standard_review");
check("seller notes keys", !!r1.seller_notes.sanctions && !!r1.seller_notes.vat_gst && !!r1.seller_notes.aml);
check("buyer notes keys", !!r1.buyer_notes.sanctions && !!r1.buyer_notes.vat_gst && !!r1.buyer_notes.aml);
check("disclaimer present", /not legal advice/i.test(r1.disclaimer));
check("version", r1.version === JURISDICTION_TABLE_VERSION);

const r2 = checkJurisdiction("US", "ZZ"); // ZZ = unknown
check("enhanced unknown buyer", r2.verdict === "enhanced_review");
check("unknown flagged in notes", /not in the static table/.test(r2.buyer_notes.sanctions));

const r3 = checkJurisdiction("XX", "US");
check("enhanced unknown seller", r3.verdict === "enhanced_review");

const r4 = checkJurisdiction("US", "IR");
check("restricted buyer", r4.verdict === "restricted_pair");
check("restricted list exposed", Array.isArray(r4.restricted_list) && r4.restricted_list.includes("KP"));

const r5 = checkJurisdiction("KP", "SG");
check("restricted seller", r5.verdict === "restricted_pair");

const r6 = checkJurisdiction("eu", "us");
check("case normalized", r6.verdict === "standard_review" && r6.seller_country === "EU" && r6.buyer_country === "US");

const r7 = checkJurisdiction(" SG ", "CA");
check("trim normalized", r7.verdict === "standard_review" && r7.seller_country === "SG");

check("missing buyer", checkJurisdiction("US", "").error === "seller_country_and_buyer_country_required");
check("missing seller", checkJurisdiction("", "US").error === "seller_country_and_buyer_country_required");

// known-pair notes differ per country (table is real, not one template)
const r8 = checkJurisdiction("SG", "UK");
check("sg note distinct", /Payment Services Act|MAS/.test(r8.seller_notes.aml));
check("uk note distinct", /OFSI|MLR/.test(r8.buyer_notes.sanctions + r8.buyer_notes.aml));

// determinism
check("deterministic", JSON.stringify(checkJurisdiction("US", "EU")) === JSON.stringify(checkJurisdiction("US", "EU")));

check("slug", jurisdictionCheckTool.slug === "x402-jurisdiction-check");
check("desc slug", jurisdictionCheckTool.description.includes("x402-jurisdiction-check"));
check("desc <= 500", jurisdictionCheckTool.description.length <= 500);
check("desc not-advice label", /not legal advice/i.test(jurisdictionCheckTool.description));
check("priceAtomic", jurisdictionCheckTool.priceAtomic === 2000);
check("bad seller code", jurisdictionCheckTool.validate({ seller_country: "USA", buyer_country: "US" })?.error === "seller_country_must_be_two_letter_code");
check("bad buyer code", jurisdictionCheckTool.validate({ seller_country: "US", buyer_country: "u1" })?.error === "buyer_country_must_be_two_letter_code");
check("ok v", jurisdictionCheckTool.validate({ seller_country: "ua", buyer_country: "us" })?.ok === true);

const run1 = await jurisdictionCheckTool.run({ seller_country: "UA", buyer_country: "US" });
check("run ok", run1.ok === true);
check("run verdict", run1.result.verdict === "standard_review");
check("run notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await jurisdictionCheckTool.run({ seller_country: "US", buyer_country: "IR" });
check("run restricted", run2.result.verdict === "restricted_pair");
const run3 = await jurisdictionCheckTool.run({ seller_country: "US", buyer_country: "ZZ" });
check("run enhanced", run3.result.verdict === "enhanced_review");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
