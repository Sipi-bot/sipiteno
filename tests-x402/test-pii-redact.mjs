// Tests for x402-pii-redact: house shape + masking behavior (pure, deterministic).
// Run: node --test tests-x402/test-pii-redact.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { piiRedactTool as tool } from "../api/_lib/x402tools/x402-pii-redact.mjs";

test("house shape", () => {
  assert.equal(tool.slug, "x402-pii-redact");
  assert.equal(tool.path, "/api/x402/x402-pii-redact");
  assert.equal(tool.method, "GET");
  assert.equal(tool.priceAtomic, 1000);
  assert.equal(tool.priceLabel, "0.001");
  assert.equal(tool.serviceName, "Sipiteno PII Redact");
  assert.deepEqual(tool.tags, ["x402", "pii", "privacy", "agents"]);
  assert.ok(tool.description.length >= 80 && tool.description.length <= 500, "description 80-500 chars, got " + tool.description.length);
  assert.ok(tool.description.startsWith("x402-pii-redact"));
  assert.ok(tool.description.endsWith("$0.001 USDC on Base. Free preview at /api/x402/x402-pii-redact-preview."));
  assert.deepEqual(tool.required, ["text"]);
  assert.equal(tool.validate(tool.exampleQuery).ok, true, "validate(exampleQuery) ok");
  assert.ok(tool.outputSchema && tool.outputSchema.properties);
  for (const k of ["redacted", "counts", "original_length", "redacted_length", "checked_at"]) {
    assert.ok(k in tool.outputSchema.properties, "outputSchema has " + k);
    assert.ok(k in tool.outputExample, "outputExample has " + k);
  }
});

function scrub(text, keep_domain) {
  const v = tool.validate({ text, keep_domain });
  assert.equal(v.ok, true, "validate ok for: " + String(text).slice(0, 40));
  return v.value;
}

test("email masked as [EMAIL]", async () => {
  const out = await tool.run(scrub("write to jane.doe@acme.com tomorrow"));
  assert.ok(out.result.redacted.includes("[EMAIL]"));
  assert.ok(!out.result.redacted.includes("jane.doe@acme.com"));
  assert.equal(out.result.counts.emails, 1);
  assert.equal(out.result.counts.total, 1);
});

test("keep_domain=true preserves domain, masks local part", async () => {
  const out = await tool.run(scrub("write to jane.doe@acme.com tomorrow", "true"));
  assert.ok(out.result.redacted.includes("***@acme.com"));
  assert.ok(!out.result.redacted.includes("jane.doe"));
  assert.equal(out.result.counts.emails, 1);
});

test("Luhn-valid card masked as [CARD]", async () => {
  const out = await tool.run(scrub("pay with card 4532015112830366 today"));
  assert.ok(out.result.redacted.includes("[CARD]"));
  assert.ok(!out.result.redacted.includes("4532015112830366"));
  assert.equal(out.result.counts.cards, 1);
});

test("Luhn-invalid number NOT masked", async () => {
  const num = "4532015112830367"; // last digit flipped -> Luhn fails
  const out = await tool.run(scrub("order ref " + num + " stands"));
  assert.ok(out.result.redacted.includes(num), "invalid card untouched");
  assert.equal(out.result.counts.cards, 0);
});

test("phone masked when >=10 digits", async () => {
  const out = await tool.run(scrub("call +1 (555) 123-4567 now"));
  assert.ok(out.result.redacted.includes("[PHONE]"));
  assert.ok(!out.result.redacted.includes("555) 123-4567"));
  assert.equal(out.result.counts.phones, 1);
});

test("date-like sequence NOT masked as phone", async () => {
  const out = await tool.run(scrub("invoice 2026-12-15 due 2026-12"));
  assert.ok(out.result.redacted.includes("2026-12-15"), "date untouched");
  assert.equal(out.result.counts.phones, 0);
});

test("SSN masked as [SSN]", async () => {
  const out = await tool.run(scrub("ssn is 123-45-6789 for onboarding"));
  assert.ok(out.result.redacted.includes("[SSN]"));
  assert.ok(!out.result.redacted.includes("123-45-6789"));
  assert.equal(out.result.counts.ssn_like, 1);
});

test("sk- API key masked as [API_KEY]", async () => {
  const out = await tool.run(scrub("use sk-live9f8e7d6c5b4a3f2e1d0c for auth"));
  assert.ok(out.result.redacted.includes("[API_KEY]"));
  assert.ok(!out.result.redacted.includes("sk-live"));
  assert.equal(out.result.counts.api_keys, 1);
});

test("ipv4 masked as [IP]", async () => {
  const out = await tool.run(scrub("request came from 192.168.1.42 today"));
  assert.ok(out.result.redacted.includes("[IP]"));
  assert.ok(!out.result.redacted.includes("192.168.1.42"));
  assert.equal(out.result.counts.ips, 1);
});

test("counts.total is sum of categories", async () => {
  const out = await tool.run(scrub("jane@acme.com 4532015112830366 123-45-6789 sk-live9f8e7d6c5b4a3f2e1d0c 10.0.0.1 +1 (555) 123-4567"));
  const c = out.result.counts;
  assert.equal(c.emails, 1);
  assert.equal(c.cards, 1);
  assert.equal(c.ssn_like, 1);
  assert.equal(c.api_keys, 1);
  assert.equal(c.ips, 1);
  assert.equal(c.phones, 1);
  assert.equal(c.total, c.emails + c.phones + c.cards + c.ssn_like + c.api_keys + c.ips);
  assert.equal(c.total, 6);
  assert.ok(!/\d/.test(out.result.redacted.replace(/\[.*?\]/g, "")), "no raw PII digits left outside placeholders");
});

test("determinism: two runs equal (redacted + counts)", async () => {
  const text = "jane@acme.com, 4532 0151 1283 0366, 123-45-6789, sk-test_9f8e7d6c5b4a3f2e1d, 10.0.0.5, +1 555 123 4567";
  const a = await tool.run(scrub(text));
  const b = await tool.run(scrub(text));
  assert.equal(a.result.redacted, b.result.redacted);
  assert.deepEqual(a.result.counts, b.result.counts);
});

test("validate rejects missing/empty text", () => {
  assert.equal(tool.validate({}).ok, false);
  assert.equal(tool.validate({ text: "" }).ok, false);
  assert.equal(tool.validate({ text: "   " }).ok, false);
});

test("validate rejects text > 20000 chars", () => {
  assert.equal(tool.validate({ text: "x".repeat(20001) }).ok, false);
  assert.equal(tool.validate({ text: "x".repeat(20000) }).ok, true, "20000 exactly is allowed");
});

test("validate rejects invalid keep_domain", () => {
  assert.equal(tool.validate({ text: "hi", keep_domain: "maybe" }).ok, false);
});

test("lengths reported", async () => {
  const out = await tool.run(scrub("email bob@corp.io now"));
  assert.equal(out.result.original_length, "email bob@corp.io now".length);
  assert.equal(out.result.redacted_length, out.result.redacted.length);
  assert.ok(out.result.checked_at);
});
