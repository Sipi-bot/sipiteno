// Compact Bazaar info in PAYMENT-REQUIRED for the top 10 compliance routes.
// Run: node tests-x402/test-bazaar-header.mjs
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { discoveryFor } from "../api/_lib/x402-discovery-meta.mjs";
import { HEADER_B64_MAX, DETAILED_INPUT_HEADER_B64_MAX, DETAILED_INPUT_HEADER_ROUTES } from "../api/_lib/x402-paid.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const ROUTES = [
  "sanctions-screen",
  "vat-check",
  "vendor-legal-audit",
  "iban-check",
  "injection-screen",
  "package-guard",
  "eori-check",
  "fatca-giin-check",
  "security-txt-audit",
  "domain-trust",
];

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

function nonemptyExample(example) {
  if (!example || typeof example !== "object") return false;
  return Object.values(example).some((v) => v !== "" && v != null);
}

for (const slug of ROUTES) {
  const tool = TOOLS[slug];
  ok(Boolean(tool), `${slug}: tool exists`);
  const disc = discoveryFor(tool);
  ok(/by Sipiteno/i.test(disc.description), `${slug}: discovery description includes by Sipiteno`);
  ok(disc.description.length <= 500, `${slug}: description ${disc.description.length} <= 500`);
  ok(disc.category === "compliance" || (Array.isArray(disc.tags) && disc.tags.includes("compliance")), `${slug}: category or tags are compliance`);
  ok(nonemptyExample(tool.exampleQuery), `${slug}: exampleQuery has valid non-empty values`);
  ok(tool.outputExample && typeof tool.outputExample === "object" && Object.keys(tool.outputExample).length > 0, `${slug}: outputExample is populated`);

  const res = mkRes();
  const method = tool.method === "POST" ? "POST" : "GET";
  await handler(
    { method, headers: {}, query: method === "POST" ? { tool: slug } : { tool: slug }, body: method === "POST" ? {} : undefined },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } },
  );
  ok(res.code === 402, `${slug}: unpaid returns 402`);
  const b64 = String(res.h["payment-required"] || "");
  if (DETAILED_INPUT_HEADER_ROUTES.has(slug)) {
    ok(b64.length > 0 && b64.length <= DETAILED_INPUT_HEADER_B64_MAX, slug + ": detailed input header " + b64.length + " bytes <= " + DETAILED_INPUT_HEADER_B64_MAX);
  } else {
    ok(b64.length > 0 && b64.length < 1800, slug + ": PAYMENT-REQUIRED header " + b64.length + " bytes < 1.8KB");
    ok(b64.length <= HEADER_B64_MAX, slug + ": header base64 " + b64.length + " <= " + HEADER_B64_MAX);
  }
  const hdr = JSON.parse(Buffer.from(b64, "base64").toString());
  ok(hdr.extensions && hdr.extensions.bazaar && hdr.extensions.bazaar.info, `${slug}: header contains bazaar info`);
  if (hdr.extensions && hdr.extensions.bazaar && hdr.extensions.bazaar.info) {
    ok(hdr.extensions.bazaar.info.input, `${slug}: header bazaar info has input`);
    ok(Boolean(hdr.extensions.bazaar.schema), `${slug}: header contains compact bazaar schema`);
    ok(hdr.extensions.bazaar.schema.type === "object" && hdr.extensions.bazaar.schema.required.includes("input"), `${slug}: compact schema requires input`);
    ok((hdr.resource.serviceName || "").length <= 32, `${slug}: header serviceName within 32 chars`);
    ok((hdr.resource.tags || []).length <= 5 && (hdr.resource.tags || []).every((t) => t.length <= 32), `${slug}: header tags within Bazaar limits`);
  }
  ok(res.body.extensions && res.body.extensions.bazaar && res.body.extensions.bazaar.schema, `${slug}: 402 JSON body keeps full bazaar schema`);
  ok(res.body.extensions.bazaar.info && res.body.extensions.bazaar.info.output && res.body.extensions.bazaar.info.output.example, `${slug}: body keeps full output example`);
  ok(Array.isArray(res.body.accepts) && res.body.accepts[0].network === "eip155:8453", `${slug}: accepts[0] stays Base`);
  ok(res.body.accepts[1] && res.body.accepts[1].network === "eip155:56", `${slug}: accepts[1] stays BSC`);
  const bodyAccepts = res.body.accepts.map(({ description, ...accept }) => accept);
  ok(JSON.stringify(hdr.accepts.map(({ description, ...a }) => a)) === JSON.stringify(bodyAccepts), `${slug}: header accepts match body rails (description exempt)`);
  ok(typeof hdr.description === "string" && hdr.description.length > 0, `${slug}: header carries description (payapi no_description fix)`);
  ok(typeof hdr.accepts[0].description === "string" && hdr.accepts[0].description.length > 0, `${slug}: header accepts[0] carries description`);
  ok(hdr.accepts.slice(1).every((a) => !("description" in a)), `${slug}: only accepts[0] repeats the description`);
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
