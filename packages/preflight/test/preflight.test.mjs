import { generateKeyPairSync, sign } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalJson,
  euVatVerify,
  ibanCheck,
  preflight,
  sanctionsScreen,
  scoreFromVerdict,
  summarizePreflight,
  vendorLegalAudit,
  verifyReceipt,
} from "../dist/index.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("preflight uses the free preview when no API key is set", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return jsonResponse({
      preview: true,
      result: { verdict: "allow", flags: [], url: "https://example.com/api" },
    });
  };
  const body = await preflight("https://example.com/api", { fetch: fetchImpl, preview: true });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/x402\/preflight-preview\?/);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(summarizePreflight(body).pass, true);
});

test("preflight sends Bearer sipi_ key and referral headers on the paid route", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return jsonResponse({ verdict: "warn", flags: ["not_listed_in_coinbase_bazaar"] });
  };
  await preflight("https://seller.example/pay", {
    fetch: fetchImpl,
    apiKey: "sipi_testkeyvalue0001",
    referrer: "macaroon-network",
    preview: false,
  });
  assert.match(calls[0].url, /\/api\/x402\/preflight\?/);
  assert.equal(calls[0].headers.Authorization, "Bearer sipi_testkeyvalue0001");
  assert.equal(calls[0].headers["X-API-Key"], "sipi_testkeyvalue0001");
  assert.equal(calls[0].headers["X-Sipi-Referral"], "macaroon-network");
});

test("compliance helpers hit the live Sipiteno slugs", async () => {
  const paths = [];
  const fetchImpl = async (url) => {
    paths.push(new URL(String(url)).pathname);
    return jsonResponse({ preview: true, result: { verdict: "allow" } });
  };
  await sanctionsScreen("Ada Lovelace", { fetch: fetchImpl, preview: true });
  await euVatVerify("IE6388047V", { fetch: fetchImpl, preview: true });
  await ibanCheck("GB29NWBK60161331926819", { fetch: fetchImpl, preview: true });
  await vendorLegalAudit("stripe.com", { fetch: fetchImpl, preview: true });
  assert.deepEqual(paths, [
    "/api/x402/sanctions-screen-preview",
    "/api/x402/vat-check-preview",
    "/api/x402/iban-check-preview",
    "/api/x402/vendor-legal-audit-preview",
  ]);
});

test("verifyReceipt accepts a valid Ed25519 signature and rejects tampering", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" });
  const receipt = {
    version: "1.0",
    receipt_id: "rcpt_test",
    issued_at: "2026-12-24T22:00:00Z",
    endpoint: "/api/x402/preflight",
    decision: "pass",
    kid: "sipi-ed25519-2026-12",
  };
  const sig = sign(null, Buffer.from(canonicalJson(receipt), "utf8"), privateKey).toString("base64");
  assert.equal(verifyReceipt({ ...receipt, sig_b64: sig }, jwk), true);
  assert.equal(verifyReceipt({ ...receipt, decision: "fail", sig_b64: sig }, jwk), false);
});

test("scoreFromVerdict maps allow/warn/block", () => {
  assert.equal(scoreFromVerdict("allow", []), 100);
  assert.ok(scoreFromVerdict("warn", ["a"]) < 80);
  assert.ok(scoreFromVerdict("block", ["a", "b"]) < 50);
});
