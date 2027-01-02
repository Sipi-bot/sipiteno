// Regression: 2 Jan 2027 API quality sweep (D1 identity-binding SSRF, D2 list402 SSRF, D5 HEAD 405).
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { normalizeDomain, identityBindingTool } from "../api/_lib/x402tools/x402-identity-binding.mjs";
import { preflight } from "../api/_lib/list402.mjs";

let pass = 0;
const ok = (c, l) => { assert.ok(c, l); pass++; };

// D1: IP literals are not seller domains
for (const d of ["169.254.169.254", "127.0.0.1", "10.0.0.1", "[::1]", "https://169.254.169.254/latest/meta-data/", "2852039166", "0x7f000001"]) {
  ok(normalizeDomain(d) === null, "identity-binding rejects IP literal " + d);
}
for (const d of ["example.com", "https://www.Example.com/", "koreadoccheck.onrender.com"]) ok(typeof normalizeDomain(d) === "string", "identity-binding keeps domain " + d);
const tool = identityBindingTool;
if (tool) ok(tool.validate({ domain: "169.254.169.254" }).ok === false, "identity-binding validate rejects metadata IP");

// D1/D2: no outbound request reaches a private literal host
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => { calls.push(String(url && url.url ? url.url : url)); throw new Error("blocked_in_test"); };
try {
  const ib = tool || null;
  if (ib) {
    const v = ib.validate({ domain: "metadata.google.internal" });
    if (v.ok) await ib.run(v.value, { env: {} });
  }
  await preflight("https://169.254.169.254/latest/meta-data/");
  await preflight("http://127.0.0.1:6379/");
  await preflight("https://10.0.0.1/");
} finally { globalThis.fetch = realFetch; }
const priv = calls.filter((u) => /169\.254\.|127\.0\.0\.1|\/\/10\.|metadata\.google\.internal/.test(u));
ok(priv.length === 0, "no fetch to private hosts, got: " + priv.join(" "));

// D5: HEAD on /api/x402/<tool> returns the 402 challenge
process.env.SIPI_X402_PAY_TO_WALLET = process.env.SIPI_X402_PAY_TO_WALLET || "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const mod = await import("../api/x402/[tool].mjs");
async function call(slug, method) {
  const req = Readable.from([]); req.method = method; req.headers = { host: "sipiteno.com" }; req.query = { tool: slug }; req.url = "/api/x402/" + slug;
  const res = { statusCode: 200, headers: {}, body: undefined };
  res.setHeader = (k, v) => { res.headers[String(k).toLowerCase()] = v; return res; };
  res.getHeader = (k) => res.headers[String(k).toLowerCase()];
  res.removeHeader = (k) => { delete res.headers[String(k).toLowerCase()]; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; }; res.send = res.json; res.end = (b) => { if (b !== undefined) res.body = b; return res; };
  await mod.default(req, res);
  return res;
}
for (const slug of ["store-policy", "uk-officers-psc", "csv-preflight"]) {
  const r = await call(slug, "HEAD");
  ok(r.statusCode === 402, "HEAD " + slug + " -> 402, got " + r.statusCode);
  ok(Boolean(r.headers["payment-required"]), "HEAD " + slug + " has PAYMENT-REQUIRED");
}
const del = await call("store-policy", "DELETE");
ok(del.statusCode === 405, "DELETE still 405");
const ssl = await import("../api/_lib/x402tools/x402-ssl-expiry-verdict.mjs");
for (const h of ["localhost", "127.0.0.1", "169.254.169.254", "10.0.0.1", "metadata.google.internal"]) {
  ok(ssl.sslExpiryVerdictTool.validate({ host: h }).ok === false, "ssl-expiry rejects " + h);
}
ok(ssl.sslExpiryVerdictTool.validate({ host: "example.com" }).ok === true, "ssl-expiry keeps public host");
console.log("PASS", pass);
