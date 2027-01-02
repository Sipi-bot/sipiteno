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

// ---- QA #181 round 2 (2 Jan 2027) ----
import dns from "node:dns";
import https from "node:https";
import tls from "node:tls";
import { EventEmitter } from "node:events";
const guard = await import("../api/_lib/ssrf-guard.mjs");

// normalizeDomain: trailing dot, octal, short, internal names
for (const d of ["metadata.google.internal", "metadata.google.internal.", "localhost.", "0177.0.0.1", "127.1", "foo.localhost", "a.local"]) {
  ok(normalizeDomain(d) === null, "identity-binding normalizeDomain rejects " + d);
}

// guard block => ok:false (no settle) when the domain resolves private
{
  const realLookup = dns.promises.lookup;
  dns.promises.lookup = async (_h, o) => (o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 });
  try {
    const r = await identityBindingTool.run(identityBindingTool.validate({ domain: "rebind-private.test" }).value, { env: {} });
    ok(r.ok === false, "identity-binding private-resolving domain => ok:false, got " + JSON.stringify(r).slice(0, 120));
  } finally { dns.promises.lookup = realLookup; }
}

// 6to4 / Teredo literals blocked, public IPv6 kept
ok(guard.isPrivateIp("2002:7f00:1::") === true, "6to4 2002::/16 is private");
ok(guard.isPrivateIp("2001:0:4136:e378:8000:63bf:3fff:fdd2") === true, "Teredo 2001:0::/32 is private");
ok(guard.isPrivateIp("2606:4700::1111") === false, "public IPv6 stays public");
for (const u of ["http://[2002:7f00:1::]/", "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/"]) {
  let blocked = false;
  try { await guard.assertPublicHttpUrl(u); } catch { blocked = true; }
  ok(blocked, "assertPublicHttpUrl blocks " + u);
}

// DNS rebinding: validation lookups answer public, any later resolution would answer private.
// The socket must connect to the validated public address via the pinned lookup.
{
  const realLookup = dns.promises.lookup;
  let n = 0;
  dns.promises.lookup = async (_h, o) => {
    n++;
    const address = n <= 2 ? "93.184.216.34" : "127.0.0.1";
    return o && o.all ? [{ address, family: 4 }] : { address, family: 4 };
  };
  const realReq = https.request;
  let seen = null;
  https.request = (opts, cb) => {
    const req = new EventEmitter();
    req.end = () => {
      opts.lookup(opts.hostname, { all: true }, (_e, list) => { seen = { hostname: opts.hostname, servername: opts.servername, address: list[0].address }; });
      const res = Readable.from(["ok"]);
      res.statusCode = 200; res.statusMessage = "OK"; res.headers = { "content-type": "text/plain" };
      queueMicrotask(() => cb(res));
    };
    req.destroy = () => {};
    return req;
  };
  try {
    const r = await guard.guardedFetch("https://rebind.test/");
    ok(r.status === 200, "rebinding fetch completes against pinned address");
    ok(seen && seen.address === "93.184.216.34", "guardedFetch pins the validated public IP, got " + JSON.stringify(seen));
    ok(seen && seen.servername === "rebind.test", "guardedFetch keeps SNI = hostname");
  } finally { https.request = realReq; dns.promises.lookup = realLookup; }
}

// rebinding between the check and the pin resolution fails closed
{
  const realLookup = dns.promises.lookup;
  let n = 0;
  dns.promises.lookup = async (_h, o) => {
    n++;
    const address = n === 1 ? "93.184.216.34" : "127.0.0.1";
    return o && o.all ? [{ address, family: 4 }] : { address, family: 4 };
  };
  let blocked = false;
  try { await guard.guardedFetch("https://rebind2.test/"); } catch (e) { blocked = /host_not_allowed/.test(String(e.message)); }
  finally { dns.promises.lookup = realLookup; }
  ok(blocked, "guardedFetch refuses when the second resolution is private");
}

// ssl-expiry: TLS connects to the validated IP, SNI = hostname; port allowlist
{
  const realLookup = dns.promises.lookup;
  let n = 0;
  dns.promises.lookup = async (_h, o) => {
    n++;
    const address = n === 1 ? "93.184.216.34" : "127.0.0.1";
    return o && o.all ? [{ address, family: 4 }] : { address, family: 4 };
  };
  const realConnect = tls.connect;
  let seen = null;
  tls.connect = (opts, cb) => {
    seen = { host: opts.host, servername: opts.servername };
    const s = new EventEmitter();
    s.getPeerCertificate = () => ({ subject: { CN: "x" }, issuer: { O: "y" }, valid_to: new Date(Date.now() + 90 * 86400000).toUTCString() });
    s.getProtocol = () => "TLSv1.3";
    s.destroy = () => {};
    queueMicrotask(() => cb());
    return s;
  };
  try {
    const v = ssl.sslExpiryVerdictTool.validate({ host: "rebind-tls.test" });
    ok(v.ok, "ssl-expiry validates public name");
    await ssl.sslExpiryVerdictTool.run(v.value, { env: {} });
    ok(seen && seen.host === "93.184.216.34", "ssl-expiry connects to the validated IP, got " + JSON.stringify(seen));
    ok(seen && seen.servername === "rebind-tls.test", "ssl-expiry SNI = hostname");
  } finally { tls.connect = realConnect; dns.promises.lookup = realLookup; }
  for (const p of [22, 6379, 80, 8080]) ok(ssl.sslExpiryVerdictTool.validate({ host: "example.com", port: p }).ok === false, "ssl-expiry rejects port " + p);
  for (const p of [443, 8443, 465, 993, 995, 636, 5061]) ok(ssl.sslExpiryVerdictTool.validate({ host: "example.com", port: p }).ok === true, "ssl-expiry allows TLS port " + p);
}

// tokenURI pointing at a private literal => ok:false (guard block propagates, no settle)
{
  const realLookup = dns.promises.lookup;
  dns.promises.lookup = async (_h, o) => (o && o.all ? [{ address: "93.184.216.34", family: 4 }] : { address: "93.184.216.34", family: 4 });
  const realFetch = globalThis.fetch;
  const enc = (uri) => { const hex = Buffer.from(uri).toString("hex"); return "0x" + (32).toString(16).padStart(64, "0") + Buffer.from(uri).length.toString(16).padStart(64, "0") + hex.padEnd(Math.ceil(hex.length / 64) * 64, "0"); };
  let uri = "http://169.254.169.254/meta.json";
  const fetched = [];
  guard.setGuardedFetchTransportForTests(async (url) => {
    fetched.push(String(url));
    if (String(url).includes("/.well-known/x402")) return new Response(JSON.stringify({ registrations: [{ type: "erc-8004", agentId: 1, chain: "base" }] }), { status: 200 });
    return new Response("{}", { status: 200 });
  });
  globalThis.fetch = async (_u, init) => (init && init.method === "POST" ? new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: enc(uri) }), { status: 200 }) : new Response("{}", { status: 200 }));
  try {
    const r = await identityBindingTool.run(identityBindingTool.validate({ domain: "example.com" }).value, { env: {} });
    ok(r.ok === false && r.status === 400, "identity-binding private tokenURI => ok:false 400, got " + JSON.stringify(r).slice(0, 140));
    ok(!fetched.some((u) => u.includes("169.254")), "private tokenURI never fetched");
    uri = "https://example.com/meta.json";
    const r2 = await identityBindingTool.run(identityBindingTool.validate({ domain: "example.com" }).value, { env: {} });
    ok(r2.ok === true, "identity-binding public tokenURI stays ok:true, got " + JSON.stringify(r2).slice(0, 140));
  } finally { guard.setGuardedFetchTransportForTests(null); globalThis.fetch = realFetch; dns.promises.lookup = realLookup; }
}
console.log("PASS", pass);
