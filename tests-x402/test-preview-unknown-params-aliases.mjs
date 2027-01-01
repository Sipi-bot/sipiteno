// Preview fail-closed unknown params + dns/spec-drift/tx-audit aliases.
// Run: node tests-x402/test-preview-unknown-params-aliases.mjs
import { serveGenericPreview } from "../api/_lib/x402tools/preview.mjs";
import { dnsLookupTool } from "../api/_lib/x402tools/x402-dns-lookup.mjs";
import { specDriftTool } from "../api/_lib/x402tools/x402-spec-drift.mjs";
import { txAuditTool } from "../api/_lib/x402tools/x402-tx-audit.mjs";
import handler from "../api/x402/[tool].mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

let ipSeq = 0;
async function preview(tool, query) {
  const res = mkRes();
  ipSeq += 1;
  await serveGenericPreview(tool, { headers: { "x-forwarded-for": "unknown-alias-" + ipSeq }, query }, res);
  return res;
}

async function call(slug, query = {}) {
  const res = mkRes();
  ipSeq += 1;
  await handler(
    { method: "GET", headers: { "x-forwarded-for": "unknown-alias-h-" + ipSeq }, query: { tool: slug, ...query } },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: globalThis.fetch },
  );
  return res;
}

const TX = "0xbcf8671f2618ff5a2c2f7c5bc456c2e232094205211c252f73f7d18ccf2ed86a";

ok(dnsLookupTool.paramAliases && dnsLookupTool.paramAliases.domain === "host", "dns-lookup declares domain -> host");
ok(specDriftTool.paramAliases && specDriftTool.paramAliases.url === "endpoint", "spec-drift declares url -> endpoint");
ok(txAuditTool.paramAliases && txAuditTool.paramAliases.tx === "txs", "tx-audit declares tx -> txs");
ok(specDriftTool.exampleQuery.endpoint === "https://sipiteno.com/api/x402/vat-check", "spec-drift exampleQuery uses a live local 402 wall");

ok(dnsLookupTool.validate({ domain: "gmail.com" }).ok === true, "dns-lookup validate accepts domain alias");
ok(dnsLookupTool.validate({ host: "gmail.com" }).ok === true, "dns-lookup validate still accepts host");
ok(specDriftTool.validate({ url: "https://sipiteno.com/api/x402/vat-check" }).ok === true, "spec-drift validate accepts url alias");
ok(specDriftTool.validate({ endpoint: "https://sipiteno.com/api/x402/vat-check" }).ok === true, "spec-drift validate still accepts endpoint");
ok(txAuditTool.validate({ tx: TX }).ok === true, "tx-audit validate accepts tx alias");
ok(txAuditTool.validate({ txs: TX }).ok === true, "tx-audit validate still accepts txs");

// --- unknown-only params fail closed ---
{
  const unknown = await preview(dnsLookupTool, { foo: "bar", nope: "1" });
  ok(unknown.code === 400 && unknown.body && unknown.body.ok === false && unknown.body.preview === true && unknown.body.charged === false && unknown.body.error === "unknown_params", "unknown-only preview params return 400 unknown_params");
  ok(Array.isArray(unknown.body.accepted_params) && unknown.body.accepted_params.includes("host") && unknown.body.accepted_params.includes("types"), "unknown_params lists accepted_params");
  ok(unknown.body.example_query && unknown.body.example_query.host === "gmail.com", "unknown_params includes example_query");
  ok(String(unknown.h["cache-control"] || "").includes("no-store") && unknown.h["cdn-cache-control"] === "no-store" && unknown.h["vercel-cdn-cache-control"] === "no-store", "unknown_params sets no-store cache headers");
  ok(String(unknown.h["content-type"] || "").includes("application/json"), "unknown_params sets JSON content-type");

  const handlerUnknown = await call("x402-dns-lookup-preview", { foo: "bar" });
  ok(handlerUnknown.code === 400 && handlerUnknown.body && handlerUnknown.body.error === "unknown_params", "handler preview unknown-only params return 400 unknown_params");
}

// --- known params still work; bare preview still uses the example ---
{
  const known = await preview(dnsLookupTool, { host: "gmail.com", types: "A" });
  ok(known.code === 200 && known.body && known.body.ok === true && known.body.input_source === "caller" && known.body.result && known.body.result.host === "gmail.com", "dns-lookup preview still accepts canonical host");

  const bare = await preview(dnsLookupTool, {});
  ok(bare.code === 200 && bare.body && bare.body.ok === true && bare.body.input_source === "example", "dns-lookup preview with no params still uses the example");

  const handlerBare = await call("x402-dns-lookup-preview");
  ok(handlerBare.code === 200 && handlerBare.body && handlerBare.body.ok === true && handlerBare.body.input_source === "example", "handler bare preview ignores routing key tool and uses the example");
}

// --- aliases work on preview ---
{
  const dnsAlias = await preview(dnsLookupTool, { domain: "gmail.com", types: "A" });
  ok(dnsAlias.code === 200 && dnsAlias.body && dnsAlias.body.ok === true && dnsAlias.body.input_source === "caller" && dnsAlias.body.result && dnsAlias.body.result.host === "gmail.com", "dns-lookup preview accepts domain alias");

  const specAlias = await preview(specDriftTool, { url: "https://sipiteno.com/api/x402/vat-check" });
  ok(specAlias.code === 200 && specAlias.body && specAlias.body.ok === true && specAlias.body.input_source === "caller" && specAlias.body.result && String(specAlias.body.result.endpoint).includes("vat-check"), "spec-drift preview accepts url alias");

  const txAlias = await preview(txAuditTool, { tx: TX });
  ok(txAlias.code === 200 && txAlias.body && txAlias.body.ok === true && txAlias.body.input_source === "caller", "tx-audit preview accepts tx alias");
}

// --- aliases work on the paid path (402 wall, param_check for invalid) ---
{
  const dnsPaid = await call("x402-dns-lookup", { domain: "gmail.com" });
  ok(dnsPaid.code === 402, "paid dns-lookup accepts domain alias and returns 402, not 400");

  const specPaid = await call("x402-spec-drift", { url: "https://sipiteno.com/api/x402/vat-check" });
  ok(specPaid.code === 402, "paid spec-drift accepts url alias and returns 402, not 400");

  const txPaid = await call("x402-tx-audit", { tx: TX });
  ok(txPaid.code === 402, "paid tx-audit accepts tx alias and returns 402, not 400");

  // Contract chosen 30 Dec 2026 (CI preview test 402, same as audit test):
  // unpaid explicit invalid input returns the 402 wall with
  // param_check.param_error, not a bare 400. No fetch runs before payment,
  // and the invalid input is rejected after settlement. Preview
  // unknown_params above stays 400: preview is free and fail-closed.
  const dnsBad = await call("x402-dns-lookup", { domain: "not a host" });
  ok(dnsBad.code === 402 && dnsBad.body && dnsBad.body.error === "Payment required" && typeof dnsBad.body.param_check?.param_error === "string" && dnsBad.body.param_check.param_error.length > 0 && dnsBad.body.charged !== true, "paid dns-lookup alias bad domain returns 402 wall with param_check.param_error");
}

// --- spec-drift preview with no params uses the live example, not seller.example ---
{
  const bareSpec = await preview(specDriftTool, {});
  ok(bareSpec.code !== 502, `spec-drift preview with no params is not 502 (got ${bareSpec.code})`);
  ok(bareSpec.code === 200 && bareSpec.body && bareSpec.body.ok === true && bareSpec.body.input_source === "example", "spec-drift preview with no params succeeds on the live example wall");
  ok(bareSpec.body && bareSpec.body.result && String(bareSpec.body.result.endpoint || "").includes("vat-check"), "spec-drift example preview grades the vat-check wall");

  const handlerBareSpec = await call("x402-spec-drift-preview");
  ok(handlerBareSpec.code !== 502 && handlerBareSpec.code === 200 && handlerBareSpec.body && handlerBareSpec.body.ok === true, "handler spec-drift preview with no params is not 502");
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
