import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { callSipiteno, cleanItem, routeFor } from "../dist/src/client.js";
import { Sipiteno } from "../dist/nodes/Sipiteno/Sipiteno.node.js";
import { SipitenoApi } from "../dist/credentials/SipitenoApi.credentials.js";

test("package.json marks this as an n8n community node", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.name, "n8n-nodes-sipiteno");
  assert.ok(pkg.keywords.includes("n8n-community-node-package"));
  assert.equal(pkg.n8n.credentials[0], "dist/credentials/SipitenoApi.credentials.js");
});

test("preview routes use the live Sipiteno slugs", () => {
  assert.equal(routeFor("preflight", true).path, "/api/x402/preflight-preview");
  assert.equal(routeFor("sanctionsScreen", true).path, "/api/x402/sanctions-screen-preview");
  assert.equal(routeFor("euVatVerify", false).path, "/api/x402/vat-check");
  assert.equal(routeFor("ibanCheck", false).path, "/api/x402/iban-check");
  assert.equal(routeFor("vendorLegalAudit", true).path, "/api/x402/vendor-legal-audit-preview");
});

test("cleanItem returns decision, result, and _receipt", () => {
  const item = cleanItem({
    preview: true,
    result: { verdict: "allow", flags: [] },
    _receipt: { receipt_id: "rcpt_1" },
  });
  assert.equal(item.decision, "allow");
  assert.deepEqual(item.result, { verdict: "allow", flags: [] });
  assert.deepEqual(item._receipt, { receipt_id: "rcpt_1" });
});

test("callSipiteno preview does not send an API key", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return new Response(JSON.stringify({ result: { verdict: "warn", flags: ["x"] } }), { status: 200 });
  };
  const item = await callSipiteno({
    operation: "preflight",
    value: "https://example.com/api",
    preview: true,
    fetch: fetchImpl,
  });
  assert.match(calls[0].url, /preflight-preview/);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(item.decision, "warn");
});

test("callSipiteno paid sends Bearer sipi_ key", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return new Response(JSON.stringify({ valid: true }), { status: 200 });
  };
  const item = await callSipiteno({
    operation: "ibanCheck",
    value: "GB29NWBK60161331926819",
    preview: false,
    apiKey: "sipi_testkeyvalue0001",
    fetch: fetchImpl,
  });
  assert.match(calls[0].url, /\/api\/x402\/iban-check\?/);
  assert.equal(calls[0].headers.Authorization, "Bearer sipi_testkeyvalue0001");
  assert.equal(item.decision, "pass");
});

test("node execute uses preview by default", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ result: { verdict: "allow", flags: [] } }), { status: 200 });
  };
  try {
    const node = new Sipiteno();
    const result = await node.execute.call({
      getInputData: () => [{ json: {} }],
      getNodeParameter: (name) => {
        if (name === "operation") return "preflight";
        if (name === "preview") return true;
        if (name === "url") return "https://example.com/api";
        if (name === "referrer") return "";
        return "";
      },
      getCredentials: async () => ({}),
      continueOnFail: () => false,
      helpers: { httpRequest: async () => ({}) },
    });
    assert.equal(result[0][0].json.decision, "allow");
    assert.match(calls[0], /preflight-preview/);
    assert.equal(new SipitenoApi().name, "sipitenoApi");
  } finally {
    globalThis.fetch = original;
  }
});
