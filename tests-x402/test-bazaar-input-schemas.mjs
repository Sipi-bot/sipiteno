// Per-route input schemas in both the PAYMENT-REQUIRED header and the 402 body.
// Run: node tests-x402/test-bazaar-input-schemas.mjs
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";


globalThis.fetch = async (url) => { throw new Error("network disabled in input schema tests: " + url); };

const { default: handler, TOOLS } = await import("../api/x402/[tool].mjs");
const { default: storeCheck } = await import("../api/x402-store-check.mjs");
const paid = await import("../api/_lib/x402-paid.mjs");
const { discoveryFor } = await import("../api/_lib/x402-discovery-meta.mjs");

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const EXPECTED = {
  "vendor-legal-audit": { method: "GET", fields: ["domain", "url", "include_quotes"], required: [] },
  "list402": { method: "POST", fields: ["url", "name", "description", "category", "contact", "price_usdc", "dry_run"], required: ["url", "name", "description", "contact"] },
  "bundle-x402-seller-audit": { method: "GET", fields: ["url"], required: ["url"] },
  "bundle-vendor-onboarding": { method: "GET", fields: ["domain"], required: ["domain"] },
  "x402-readiness-verdict": { method: "GET", fields: ["url"], required: ["url"] },
  "lookalike-domain-scan": { method: "GET", fields: ["domain", "limit"], required: ["domain"] },
  "bundle-payee-clearance": { method: "GET", fields: ["name", "iban", "vat", "bic", "eori", "type"], required: ["name", "iban"] },
  "x402-refund-promise-verdict": { method: "GET", fields: ["url", "promise_url"], required: ["url"] },
  "fatca-giin-check": { method: "GET", fields: ["giin"], required: ["giin"] },
};

let passes = 0, fails = 0;
function check(fn, message) {
  try { fn(); passes++; }
  catch (e) { fails++; console.error("FAIL " + message + ": " + e.message); }
}

async function call(h, method, query = {}, extraEnv = {}) {
  const res = {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
  await h(
    { method, headers: {}, query, body: method === "POST" ? {} : undefined, url: "/api/x402-store-check" },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, ...extraEnv } },
  );
  return res;
}
const decode = (b64) => JSON.parse(Buffer.from(String(b64 || ""), "base64").toString("utf8"));
const strip = (accepts) => accepts.map(({ description, ...a }) => a);

// Validator for the object and primitive schemas used by the input metadata.
function validateSchema(schema, value) {
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
    if (!types.includes(actual) && !(types.includes("integer") && Number.isInteger(value))) return false;
  }
  if ("const" in schema && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const k of schema.required || []) if (!(k in value)) return false;
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties && schema.properties[k]) {
        if (!validateSchema(schema.properties[k], v)) return false;
      } else if (schema.additionalProperties === false) return false;
    }
  }
  return true;
}
const validateInputSchema = (schema) => (value) => validateSchema(schema, value);

const originalLog = console.log;
console.log = (...args) => {
  if (typeof args[0] === "string" && args[0].startsWith("[x402-req]")) return;
  originalLog(...args);
};

const envs = [
  ["two rails", {}],
  ["three rails", { X402_CELO_API_KEY: "test-key" }],
];

for (const [slug, expected] of Object.entries(EXPECTED)) {
  const tool = TOOLS[slug];
  check(() => assert.deepEqual(Object.keys(tool.params), expected.fields), slug + ": handler parameters");
  check(() => assert.deepEqual(tool.required || [], expected.required), slug + ": handler required parameters");
  const methods = expected.method === "POST" ? ["POST", "GET"] : ["GET"];
  for (const [label, env] of envs) {
    for (const method of methods) {
      const name = slug + " (" + label + ", " + method + ")";
      const res = await call(handler, method, { tool: slug }, env);
      check(() => assert.equal(res.code, 402), name + ": unpaid 402");
      const b64 = String(res.h["payment-required"] || "");
      const header = decode(b64);
      const body = res.body;
      const key = expected.method === "POST" ? "body" : "queryParams";
      const hb = header.extensions && header.extensions.bazaar;
      const bb = body.extensions.bazaar;

      for (const [where, bazaar] of [["header", hb], ["body", bb]]) {
        check(() => {
          const input = bazaar.schema.properties.input;
          const params = input.properties[key];
          assert.equal(params.type, "object");
          assert.deepEqual(Object.keys(params.properties || {}), expected.fields);
          for (const field of expected.fields) {
              assert.equal(params.properties[field].type, bb.schema.properties.input.properties[key].properties[field].type);
            assert.ok(params.properties[field].type, field + " has a type");
          }
          assert.deepEqual(params.required, expected.required);

          const fullInput = {
            type: "http",
            method: expected.method,
            ...(expected.method === "POST" ? { bodyType: "json" } : {}),
            [key]: Object.fromEntries(expected.fields.map((f) => [f, String((tool.params[f] && tool.params[f].example) || "x")])),
          };
          const validateInput = validateInputSchema(input);
          assert.ok(validateInput(fullInput), "input does not match schema");
          if (expected.required.length) {
            for (const field of expected.required) {
              const missing = structuredClone(fullInput);
              delete missing[key][field];
              assert.equal(validateInput(missing), false, "missing " + field + " must fail");
            }
          }
          const validate = validateInputSchema(bazaar.schema);
          assert.ok(validate(bazaar.info), "published example validates: " + JSON.stringify(validate.errors));
        }, name + ": " + where + " declares names, types and required fields");
      }

      check(() => {
        for (const [field, value] of Object.entries(hb.info.input[key] || {})) {
          assert.deepEqual(value, bb.info.input[key][field], field + " example is not truncated");
        }
      }, name + ": examples preserved");
      check(() => assert.equal(header.resource.serviceName, String(discoveryFor(tool).serviceName).slice(0, 32)), name + ": specific service name");
      check(() => {
        assert.ok(b64.length > 0 && b64.length <= 3200, "header length " + b64.length);
        assert.ok(String(res.h["www-authenticate"] || "").startsWith("Payment " + b64));
      }, name + ": bounded header");
      check(() => {
        assert.deepEqual(strip(header.accepts), strip(body.accepts));
        assert.equal(header.accepts[0].payTo, PAYTO);
        assert.equal(header.accepts[0].amount, String(tool.priceAtomic));
      }, name + ": payment terms unchanged");
      if (env.X402_CELO_API_KEY && method === methods[0]) {
        originalLog(name + ": header " + b64.length + " bytes");
      }
    }
  }
}

// XRPL opt-in adds a fourth payment option but must still declare the inputs.
{
  const res = await call(handler, "GET", { tool: "list402", rail: "xrpl" }, { X402_CELO_API_KEY: "test-key" });
  const b64 = String(res.h["payment-required"] || "");
  const header = decode(b64);
  check(() => {
    assert.equal(res.code, 402);
    assert.deepEqual(Object.keys(header.extensions.bazaar.schema.properties.input.properties.body.properties), EXPECTED.list402.fields);
    assert.deepEqual(strip(header.accepts), strip(res.body.accepts));
    assert.ok(b64.length <= 3200, "header length " + b64.length);
  }, "list402: XRPL header keeps input schema");
}

// Other routes retain the compact header limit.
{
  const res = await call(handler, "GET", { tool: "fx-rate" }, { X402_CELO_API_KEY: "test-key" });
  check(() => {
    assert.equal(res.code, 402);
    assert.ok(String(res.h["payment-required"]).length <= paid.HEADER_B64_MAX);
    assert.deepEqual(strip(decode(res.h["payment-required"]).accepts), strip(res.body.accepts));
  }, "fx-rate: existing compact header limit");
}

// Generate the discovery catalog in a temporary directory with Celo enabled,
// as in production. The advertised Store Check terms must match its handler.
{
  const res = await call(storeCheck, "GET", {}, { X402_CELO_API_KEY: "test-key" });
  const root = fileURLToPath(new URL("../", import.meta.url));
  const files = ["public/.well-known/x402", "public/.well-known/x402.json"];
  const tmp = mkdtempSync(join(tmpdir(), "bazaar-input-schemas-"));
  try {
    mkdirSync(join(tmp, "public/.well-known"), { recursive: true });
    for (const file of files) writeFileSync(join(tmp, file), '{"resources":[],"services":[]}');
    const gen = spawnSync(process.execPath, [join(root, "scripts/sync-well-known-paid.mjs")], {
      cwd: tmp,
      env: { PATH: process.env.PATH, SIPI_X402_PAY_TO_WALLET: PAYTO, X402_CELO_API_KEY: "test-key" },
      encoding: "utf8",
      timeout: 60000,
    });
    for (const file of files) {
      check(() => {
        assert.equal(gen.status, 0, gen.stderr || String(gen.error || ""));
        const catalog = JSON.parse(readFileSync(join(tmp, file), "utf8"));
        for (const path of ["/api/x402-store-check"]) {
          const entry = catalog.resources.find((r) => r.path === path);
          assert.deepEqual(entry.accepts, strip(res.body.accepts));
        }
        assert.equal(res.code, 402);
        assert.deepEqual(strip(decode(res.h["payment-required"]).accepts), strip(res.body.accepts));
      }, file + ": Store Check terms match live 402");
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

console.log = originalLog;
console.log(passes + " passed, " + fails + " failed");
if (fails) process.exit(1);

