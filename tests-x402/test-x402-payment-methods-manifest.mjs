
import { makePm, gradePm, PM_VERSION, paymentMethodsManifestTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-payment-methods-manifest.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const rails = [
  { rail: "x402", asset: "USDC", network: "Base", min_usdc: 0.001, max_usdc: 500 },
  { rail: "mpp", asset: "OUSD", network: "Tempo", min_usdc: 0.001, max_usdc: 500 },
];
const s1 = makePm({ service: "https://a.com", rails, price_parity: true, fallback_rule: "retry the next listed rail in order; never double-charge a 2xx rail", discovery_links: { llms_txt: "https://a.com/llms.txt", well_known: "https://a.com/.well-known/x402" }, contact: "pay@a.com" });
check("version", s1.version === "pm.v1");
check("two rails", s1.rails.length === 2);
check("rail fields", s1.rails[1].rail === "mpp" && s1.rails[1].asset === "OUSD" && s1.rails[1].network === "Tempo");
check("parity kept", s1.price_parity === true);
check("fallback kept", s1.fallback_rule.includes("retry"));
check("links kept", s1.discovery_links.llms_txt === "https://a.com/llms.txt" && s1.discovery_links.well_known === "https://a.com/.well-known/x402");

const g1 = gradePm(s1);
check("ready", g1.verdict === "pm_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);
check("rails count", g1.rails_count === 2);

const g2 = gradePm(null);
check("missing", g2.verdict === "pm_missing" && g2.score === 0);
check("present false", g2.signals.present === false);

const g3 = gradePm({ version: "pm.v1", price_parity: true, fallback_rule: "retry the next listed rail in order; never double-charge a 2xx rail", discovery_links: { llms_txt: "https://a.com/llms.txt", well_known: "https://a.com/.well-known/x402" }, contact: "pay@a.com" });
check("partial no rails", g3.verdict === "pm_partial");
check("rails false", g3.signals.rails_listed_valid === false);

const g4 = gradePm({ ...s1, price_parity: false });
check("parity false signal", g4.signals.price_parity_declared === false);

const g5 = gradePm({ ...s1, fallback_rule: "retry" });
check("short fallback", g5.signals.fallback_declared === false);

const g6 = gradePm({ ...s1, discovery_links: { llms_txt: "", well_known: "" } });
check("empty links", g6.signals.discovery_links_present === false);

const g7 = gradePm({ ...s1, contact: "nope" });
check("bad contact", g7.signals.contact === false);

const g8 = gradePm({ ...s1, version: "v9" });
check("wrong version", g8.signals.version === false);

const g9 = gradePm({ ...s1, rails: [{ rail: "x402" }] });
check("incomplete rail rejected", g9.signals.rails_listed_valid === false);

const g10 = gradePm({ ...s1, rails: [{ rail: "mpp", asset: "OUSD", network: "Tempo" }] });
check("one valid rail passes", g10.signals.rails_listed_valid === true);
check("one rail still ready", g10.verdict === "pm_ready");

const g11 = gradePm("string");
check("non-object missing", g11.verdict === "pm_missing");

const d1 = makePm({ service: "https://a.com" });
check("default rails", d1.rails.length === 2 && d1.rails[0].asset === "USDC" && d1.rails[1].network === "Tempo");
check("default parity", d1.price_parity === true);
check("default fallback long", d1.fallback_rule.length >= 20);

check("PM_VERSION", PM_VERSION === "pm.v1");
check("slug", paymentMethodsManifestTool.slug === "x402-payment-methods-manifest");
check("desc slug", paymentMethodsManifestTool.description.includes("x402-payment-methods-manifest"));
check("desc <= 500", paymentMethodsManifestTool.description.length <= 500);
check("priceAtomic", paymentMethodsManifestTool.priceAtomic === 2000);
check("required empty", Array.isArray(paymentMethodsManifestTool.required) && paymentMethodsManifestTool.required.length === 0);
check("bad mode", paymentMethodsManifestTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad rails json", paymentMethodsManifestTool.validate({ rails: "{oops" })?.error === "rails_invalid_json");
check("rails not array", paymentMethodsManifestTool.validate({ rails: '{"a":1}' })?.error === "rails_must_be_array");
check("bad links json", paymentMethodsManifestTool.validate({ discovery_links: "{oops" })?.error === "discovery_links_invalid_json");
check("links not object", paymentMethodsManifestTool.validate({ discovery_links: '[1]' })?.error === "discovery_links_must_be_object");
check("make ok", paymentMethodsManifestTool.validate({})?.ok === true);
check("check needs pm", paymentMethodsManifestTool.validate({ mode: "check" })?.error === "pm_required_for_check");
check("check ok", paymentMethodsManifestTool.validate({ mode: "check", pm: "{}" })?.ok === true);

const run1 = await paymentMethodsManifestTool.run({ mode: "make", service: "https://a.com", rails: JSON.stringify(rails), price_parity: "true", fallback_rule: "retry the next listed rail in order; never double-charge a 2xx rail", discovery_links: JSON.stringify({ llms_txt: "https://a.com/llms.txt", well_known: "https://a.com/.well-known/x402" }), contact: "pay@a.com" });
check("make run", run1.ok && run1.result.pm.version === "pm.v1");
check("make self ready", run1.result.self_check.verdict === "pm_ready");
check("notes present", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await paymentMethodsManifestTool.run({ mode: "check", pm: JSON.stringify(run1.result.pm) });
check("check ready", run2.result.verdict === "pm_ready");
const run3 = await paymentMethodsManifestTool.run({ mode: "check", pm: "{}" });
check("bare block missing", run3.result.verdict === "pm_missing");
const run4 = await paymentMethodsManifestTool.run({ mode: "check", pm: "junk" });
check("broken missing", run4.result.verdict === "pm_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
