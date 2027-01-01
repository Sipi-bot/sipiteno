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
  "list402": { method: "POST", fields: ["url", "name", "description", "category", "contact", "price_usdc", "dry_run", "provider"], required: ["url", "name", "description", "contact"] },
  "bundle-x402-seller-audit": { method: "GET", fields: ["url"], required: ["url"] },
  "bundle-vendor-onboarding": { method: "GET", fields: ["domain"], required: ["domain"] },
  "x402-readiness-verdict": { method: "GET", fields: ["url"], required: ["url"] },
  "lookalike-domain-scan": { method: "GET", fields: ["domain", "limit"], required: ["domain"] },
  "bundle-payee-clearance": { method: "GET", fields: ["name", "iban", "vat", "bic", "eori", "type"], required: ["name", "iban"] },
  "x402-refund-promise-verdict": { method: "GET", fields: ["url", "promise_url"], required: ["url"] },
  "fatca-giin-check": { method: "GET", fields: ["giin", "id"], required: [], handlerRequired: ["giin"] },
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
  if (schema.anyOf && !schema.anyOf.some((s) => validateSchema(s, value))) return false;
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
  check(() => assert.deepEqual(tool.required || [], expected.handlerRequired || expected.required), slug + ": handler required parameters");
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
              assert.deepEqual(params.properties[field].type, bb.schema.properties.input.properties[key].properties[field].type);
            assert.ok(params.properties[field].type, field + " has a type");
          }
          assert.deepEqual(params.required, expected.required);

          const fullInput = {
            type: "http",
            method: expected.method,
            ...(expected.method === "POST" ? { bodyType: "json" } : {}),
            [key]: Object.fromEntries(expected.fields.map((f) => [f, String((tool.params[f] && (tool.params[f].example || (tool.params[f].enum && tool.params[f].enum[0]))) || "x")])),
          };
          const validateInput = validateInputSchema(input);
          assert.ok(validateInput(fullInput), "input does not match schema");
          if (tool.inputRequiredAnyOf) {
            const anyOf = tool.inputRequiredAnyOf;
            assert.deepEqual(params.anyOf, anyOf.map((name) => ({ required: [name] })));
            assert.equal(validateInputSchema(params)({}), false, "at least one alternative is required");
          }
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
      check(() => assert.equal(header.resource.serviceName, discoveryFor(tool).serviceName), name + ": specific service name");
      check(() => {
        assert.ok(b64.length > 0 && b64.length <= 4800, "header length " + b64.length);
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
    assert.ok(b64.length <= 4800, "header length " + b64.length);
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


// Current preflight output example and corrections to published input schemas.
const { validateDiscoveryExtension } = await import("@x402/extensions");
const { DISCOVERY_META } = await import("../api/_lib/x402-discovery-meta.mjs");
const openapi = JSON.parse(readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8"));

for (const [label, env, extra] of [
  ["two rails", {}, {}],
  ["three rails", { X402_CELO_API_KEY: "test-key" }, {}],
  ["xrpl", { X402_CELO_API_KEY: "test-key" }, { rail: "xrpl" }],
]) {
  const res = await call(handler, "GET", { tool: "preflight", ...extra }, env);
  const b64 = String(res.h["payment-required"] || "");
  const header = decode(b64);
  check(() => {
    assert.equal(res.code, 402);
    assert.ok(b64.length > 0 && b64.length <= 4800, "header length " + b64.length);
    assert.ok(String(res.h["www-authenticate"] || "").startsWith("Payment " + b64));
    assert.deepEqual(strip(header.accepts), strip(res.body.accepts));
    assert.ok(header.accepts[0].description, "PayAI requires a description");
  }, "preflight (" + label + "): bounded header and payment terms");
  for (const [where, challenge] of [["header", header], ["body", res.body]]) {
    check(() => {
      const bazaar = challenge.extensions.bazaar;
      const output = bazaar.info.output;
      assert.ok(output && output.example && typeof output.example === "object", "output example exists");
      assert.equal(output.type, "json");
      assert.equal(output.example.url, "https://example.com/api");
      assert.equal(output.example.cheapest_usdc_option.pay_to, PAYTO);
      assert.ok(output.example.accepts.length > 0);
      for (const option of output.example.accepts) assert.equal(option.pay_to, PAYTO);
      assert.equal(output.example.has_mpp_challenge, false);
      assert.equal(new Date(output.example.checked_at).getUTCFullYear(), 2027);
      const serialized = JSON.stringify(challenge).toLowerCase();
      assert.equal(serialized.includes(["0x", "e30f"].join("")), false, "retired wallet in challenge");
      assert.deepEqual(output.example, TOOLS.preflight.outputExample);
      const valid = validateDiscoveryExtension(bazaar);
      assert.equal(valid.valid, true, JSON.stringify(valid.errors));
    }, "preflight (" + label + "): " + where + " has current output example without retired wallet");
  }
}

{
  const tool = TOOLS.preflight;
  const example = tool.outputExample;
  const mock = {
    x402Version: 2,
    resource: { url: "https://example.com/api", description: "Example paid API", mimeType: "application/json", serviceName: "Example API" },
    accepts: [{ scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO, maxTimeoutSeconds: 60 }],
  };
  const upstream = async (url) => {
    if (String(url).includes("discovery")) return new Response(JSON.stringify({ pagination: { limit: 100, offset: 0, total: 0 }, resources: [] }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify(mock), { status: 402, headers: { "content-type": "application/json", "payment-required": Buffer.from(JSON.stringify(mock)).toString("base64") } });
  };
  const actual = await tool.run({ url: "https://example.com/api", maxUsd: 1, method: null }, { fetch: upstream, lookup: async () => [{ address: "93.184.215.14", family: 4 }] });
  check(() => {
    assert.equal(actual.ok, true);
    const normalized = JSON.parse(JSON.stringify(actual.result));
    assert.deepEqual({ ...normalized, checked_at: example.checked_at, latency_ms: example.latency_ms }, example);
  }, "preflight: published example matches the handler response");
}

for (const slug of ["vendor-legal-audit", "fatca-giin-check", "list402", "bundle-payee-clearance"]) {
  const tool = TOOLS[slug];
  const res = await call(handler, "GET", { tool: slug }, { X402_CELO_API_KEY: "test-key" });
  const header = decode(res.h["payment-required"]);
  const key = tool.method === "POST" ? "body" : "queryParams";
  const oa = openapi.paths[tool.path][tool.method === "POST" ? "post" : "get"];
  const openapiProperties = tool.method === "POST"
    ? oa.requestBody.content["application/json"].schema.properties
    : Object.fromEntries(oa.parameters.filter((p) => p.in === "query").map((p) => [p.name, p.schema]));
  for (const [where, bazaar] of [["header", header.extensions.bazaar], ["body", res.body.extensions.bazaar]]) {
    check(() => {
      const schema = bazaar.schema.properties.input.properties[key];
      const valid = validateInputSchema(schema);
      const validDiscovery = validateDiscoveryExtension(bazaar);
      assert.equal(validDiscovery.valid, true, JSON.stringify(validDiscovery.errors));
      if (slug === "vendor-legal-audit") {
        assert.equal(valid({}), false);
        assert.equal(valid({ include_quotes: "true" }), false);
        assert.equal(valid({ domain: "example.com" }), true);
        assert.equal(valid({ url: "https://example.com/terms" }), true);
        assert.equal(valid({ domain: "example.com", url: "https://example.com/terms" }), true);
        assert.equal(tool.validate({}).ok, false);
      } else if (slug === "fatca-giin-check") {
        const giin = tool.exampleQuery.giin;
        assert.equal(valid({ id: giin }), true);
        assert.equal(tool.validate({ id: giin }).ok, true);
        assert.equal(valid({ giin }), true);
        assert.equal(valid({}), false);
      } else if (slug === "list402") {
        const input = { url: "https://example.com/api", name: "Example API", description: "Example paid API for testing.", contact: "hello@example.com" };
        assert.equal(valid({ ...input, provider: "Example Provider" }), true);
        assert.equal(tool.validate({ ...input, provider: "Example Provider" }).value.provider, "Example Provider");
        for (const value of [true, false, "true", "false"]) assert.equal(valid({ ...input, dry_run: value }), true);
        assert.equal(valid({ ...input, dry_run: 1 }), false);
      } else {
        assert.deepEqual(schema.properties.type.enum, ["individual", "entity", "vessel", "aircraft", "any"]);
        assert.deepEqual(schema.properties.type.enum, TOOLS["sanctions-screen"].params.type.enum);
        const input = { name: tool.exampleQuery.name, iban: tool.exampleQuery.iban };
        for (const type of schema.properties.type.enum) {
          assert.equal(valid({ ...input, type }), true);
          assert.equal(TOOLS["sanctions-screen"].validate({ name: input.name, type }).ok, true);
        }
        assert.equal(valid({ ...input, type: "unknown" }), false);
      }
    }, slug + ": " + where + " matches accepted handler inputs");
  }
  check(() => {
    for (const [name, p] of Object.entries(tool.params)) {
      assert.ok(openapiProperties[name], name + " declared in OpenAPI");
      if (p.type) assert.deepEqual(openapiProperties[name].type, p.type);
      if (p.enum) assert.deepEqual(openapiProperties[name].enum, p.enum);
    }
    if (tool.inputRequiredAnyOf) {
      assert.deepEqual(oa["x-sipiteno-query-schema"].anyOf, tool.inputRequiredAnyOf.map((name) => ({ required: [name] })));
      for (const name of tool.inputRequiredAnyOf) {
        const p = oa.parameters.find((x) => x.name === name && x.in === "query");
        assert.equal(p.required, false);
        assert.match(p.description, /at least one is required/);
      }
      assert.match(oa.description, /at least one is required/);
    }
  }, slug + ": OpenAPI matches corrected input schema");
}

check(() => {
  const names = [];
  for (const [slug, tool] of Object.entries(TOOLS)) {
    const override = DISCOVERY_META[slug];
    const full = String((override && override.serviceName) || tool.serviceName || tool.slug).trim().replace(/\s+/g, " ");
    const { challenge } = paid.challengeFor(tool, PAYTO, { env: { X402_CELO_API_KEY: "test-key" } });
    const header = paid.slimChallengeHeader(challenge);
    const words = new Set(full.split(/[\s(]+/).flatMap((w) => [w, w.replace(/[\s,;:&\-]+$/g, ""), ...(w.includes(":") ? w.split(":").filter(Boolean) : [])]));
    for (const name of [challenge.resource.serviceName, header.resource.serviceName]) {
      if (!name) continue;
      assert.ok(name.length <= 32, slug + ": service name exceeds Bazaar limit: " + name);
      if (full.length > 32) {
        for (const word of name.split(/\s+/)) {
          assert.ok(words.has(word) || full.startsWith(name), slug + ": service name cuts a word: " + name + " from " + full);
        }
      }
    }
    names.push(challenge.resource.serviceName);
    assert.ok(Buffer.from(JSON.stringify(header)).toString("base64").length <= 4800, slug + ": header too large");
  }
  assert.equal(new Set(names).size, names.length, "service names remain unique");
  const direct = paid.slimProtocolHeader({ ...paid.challengeFor(TOOLS.preflight, PAYTO).challenge, resource: { url: "https://sipiteno.com/api/x402/preflight", serviceName: "Another Service With A Very Long Descriptive Name" } });
  assert.equal(direct.resource.serviceName, "Another Service With A Very Long");
}, "all routes: service names keep whole words within the Bazaar limit");

console.log = originalLog;
console.log(passes + " passed, " + fails + " failed");
if (fails) process.exit(1);

