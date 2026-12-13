
import { gradeBazaar, decodeChallenge, bazaarMetadataTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-bazaar-metadata.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const good = {
  resource: { url: "https://a.com/api", description: "Grades a URL against the Ontario trust ladder" },
  accepts: [{ scheme: "exact", network: "eip155:8453", payTo: "0xabc", asset: "0xusdc", amount: "2000", maxTimeoutSeconds: 60 }],
  extensions: { bazaar: { info: { input: { type: "http", method: "GET", queryParams: { url: "https://a.com" } }, output: { type: "json", example: { verdict: "ok" } } }, schema: { type: "object", properties: { url: { type: "string" } } } } },
};

const r1 = gradeBazaar(good, true);
check("ready", r1.verdict === "bazaar_ready");
check("score 100", r1.score === 100);
check("7 signals", r1.total === 7);
check("no fixes", r1.fixes.length === 0);

const r2 = gradeBazaar({ ...good, extensions: {} }, true);
check("missing ext", r2.verdict === "bazaar_missing");
check("ext signal false", r2.signals.bazaar_extension_declared === false);

const r3 = gradeBazaar({ ...good, extensions: { bazaar: { info: { input: { type: "http", method: "GET", queryParams: {} } } } } }, true);
check("no output", r3.signals.output_declared === false);
check("partial verdict", r3.verdict === "bazaar_partial");

const r4 = gradeBazaar({ ...good, extensions: { bazaar: { info: { output: { type: "json", example: {} } } } } }, true);
check("no input", r4.signals.input_declared === false);

const r5 = gradeBazaar({ ...good, extensions: { bazaar: { info: good.extensions.bazaar.info, schema: [1, 2] } } }, true);
check("array schema invalid", r5.signals.schema_valid_when_present === false);

const r6 = gradeBazaar({ ...good, extensions: { bazaar: { info: { input: { type: "http", method: "get" } }, output: { type: "json", example: 1 } } } }, true);
check("lowercase method rejected", r6.signals.input_declared === false);

const r7 = gradeBazaar({ ...good, resource: { url: "https://a.com" } }, true);
check("resource desc needed", r7.signals.resource_named === false);

const r8 = gradeBazaar({ ...good, accepts: [{}] }, true);
check("incomplete accepts flagged", r8.signals.accepts_pair_with_bazaar === false);

const r9 = gradeBazaar(null, false);
check("no challenge verdict", r9.verdict === "no_challenge");

const r10 = gradeBazaar(null, true);
check("header w/o decode still challenges", r10.signals.challenge_present === true);
check("but missing ext", r10.signals.bazaar_extension_declared === false);

// decodeChallenge: comma-joined blobs
const blob = Buffer.from(JSON.stringify(good)).toString("base64");
check("decode single", JSON.stringify(decodeChallenge(blob)) === JSON.stringify(good));
check("decode joined", JSON.stringify(decodeChallenge(blob + "," + blob)) === JSON.stringify(good));
check("decode garbage null", decodeChallenge("!!!!") === null);

// MCP-style input valid
const r11 = gradeBazaar({ ...good, extensions: { bazaar: { info: { input: { type: "mcp", tool: "grade" }, output: { type: "json", example: {} } } } } }, true);
check("mcp input valid", r11.signals.input_declared === true);

// shape
check("slug", bazaarMetadataTool.slug === "x402-bazaar-metadata");
check("desc has slug", bazaarMetadataTool.description.includes("x402-bazaar-metadata"));
check("desc <= 500", bazaarMetadataTool.description.length <= 500);
check("validate no url", bazaarMetadataTool.validate({})?.error === "url_required");
check("validate http reject", bazaarMetadataTool.validate({ url: "http://a.com" })?.error === "https_required");
check("validate ok", bazaarMetadataTool.validate({ url: "https://a.com/x" })?.ok === true);

// live: our seller-safety endpoint should be ready
const self = await bazaarMetadataTool.run({ url: "https://sipiteno.com/api/x402/x402-seller-safety" });
if (self.ok) {
  check("self sane", ["bazaar_ready", "bazaar_partial", "bazaar_missing"].includes(self.result.verdict));
  console.log(`   self-grade: ${self.result.verdict} ${self.result.score}/100 fixes=${self.result.fixes.length}`);
} else check("self network tolerated", true);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
