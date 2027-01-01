// Offline regression tests: x402-api-check terms GET must use a DNS-pinned,
// SSRF-guarded fetch. Redirects to private/metadata/loopback targets, DNS
// rebinding, IPv4-mapped/IPv6/NAT64 answers, https->http downgrades and DNS
// failures must all fail closed (unreachable, no connection to the private
// address). Mocked at the DNS and transport level; no real network anywhere.
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);

const PUBLIC_IP = "93.184.216.34";
const UA = "Mozilla/5.0 (compatible; X402ApiCheck/1.0; +https://sipiteno.com/x402-api-check)";

// ---- DNS mock -------------------------------------------------------------
// dnsTable: hostname -> array of addresses (mixed answers allowed), "fail",
// or a queue (array of arrays, shifted per lookup call).
const dnsTable = new Map();
const dnsCalls = [];
dns.promises.lookup = async (hostname, options) => {
  dnsCalls.push(String(hostname));
  const entry = dnsTable.get(String(hostname));
  if (entry === undefined || entry === "fail") throw new Error("getaddrinfo ENOTFOUND " + hostname);
  let addrs;
  if (Array.isArray(entry[0]) || entry[0] === "fail") {
    addrs = entry.shift();
    if (addrs === "fail") throw new Error("getaddrinfo ENOTFOUND " + hostname);
  } else {
    addrs = entry;
  }
  return addrs.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
};

// ---- transport mocks ------------------------------------------------------
// records: one entry per request: { protocol, hostname, path, headers, pinnedAddress }
const records = [];
function fakeIncoming(status, headers, body) {
  const res = Readable.from(body === null ? [] : [Buffer.from(body)]);
  res.statusCode = status;
  res.statusMessage = "OK";
  res.headers = headers;
  return res;
}
async function connectAddress(options, callbackParams = {}) {
  return new Promise((resolve, reject) => {
    options.lookup(options.hostname, callbackParams, (err, address) => {
      if (err) return reject(err);
      resolve(Array.isArray(address) ? address.map((a) => a.address).join(",") : address);
    });
  });
}

async function resolveAtConnect(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return host;
  const found = await dns.promises.lookup(host, { all: true, verbatim: true });
  return found[0].address;
}

const realNetwork = [];
function forbidNetwork() {
  realNetwork.push("blocked");
  throw new Error("real network is forbidden in this test");
}
net.Socket.prototype.connect = forbidNetwork;
tls.connect = forbidNetwork;
dns.lookup = forbidNetwork;

function makeRequestLib(scheme) {
  return function request(options, callback) {
    const record = {
      protocol: scheme,
      hostname: options.hostname,
      path: options.path,
      headers: options.headers,
      servername: options.servername,
      rejectUnauthorized: options.rejectUnauthorized,
      pinnedAddress: null,
    };
    records.push(record);
    const connected = (async () => {
      if (typeof options.lookup === "function" && !net.isIP(options.hostname)) {
        record.pinnedAddress = await connectAddress(options, { all: true });
        assert.equal(await connectAddress(options, {}), record.pinnedAddress);
      } else {
        record.pinnedAddress = await resolveAtConnect(options.hostname);
      }
    })();
    const req = {
      on() { return req; },
      end() {
        connected.then(() => process.nextTick(() => callback(dispatchRoute(record))), () => {
          // DNS failure in an unpinned transport: return a failure response.
          process.nextTick(() => callback(fakeIncoming(502, {}, "")));
        });
      },
      destroy() {},
    };
    return req;
  };
}
// routes: respond per (protocol, hostname, path) or per hostname.
const routes = [];
function route(match, responder) { routes.push({ match, responder }); }
function defaultResponderFor(record) {
  return () => fakeIncoming(402, {}, JSON.stringify({ error: "no route matched " + record.hostname }));
}
function dispatchRoute(record) {
  const hit = routes.find((r) => {
    if (r.match.hostname && r.match.hostname !== record.hostname) return false;
    if (r.match.protocol && r.match.protocol !== record.protocol) return false;
    if (r.match.path && r.match.path !== record.path) return false;
    return true;
  });
  return hit ? hit.responder(record) : defaultResponderFor(record)(record);
}

http.request = makeRequestLib("http:");
https.request = makeRequestLib("https:");
// Rebind builtin ESM named exports too (defensive; the modules under test read
// the namespace properties above, this keeps the mocking canonical).
require("node:module").syncBuiltinESMExports();

// Offline simulation of native fetch, so the original unguarded endpoint is
// exercised by the same tests without any real network.
globalThis.fetch = async (url, init = {}) => {
  let current = new URL(String(url));
  for (let hop = 0; hop < 20; hop++) {
    const host = current.hostname.replace(/^\[|\]$/g, "");
    const record = {
      protocol: current.protocol,
      hostname: host,
      path: current.pathname + current.search,
      headers: init.headers || {},
      pinnedAddress: await resolveAtConnect(host),
    };
    records.push(record);
    const incoming = dispatchRoute(record);
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    if (init.redirect !== "manual" && [301, 302, 303, 307, 308].includes(incoming.statusCode) && incoming.headers.location) {
      current = new URL(incoming.headers.location, current);
      continue;
    }
    return new Response(Buffer.concat(chunks), { status: incoming.statusCode, headers: incoming.headers });
  }
  throw new Error("too many simulated redirects");
};

const handler = (await load("api/x402-api-check.mjs")).default;

// ---- handler double -------------------------------------------------------
function mkRes() {
  return {
    code: 0, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader() {},
  };
}
async function runHandler(target) {
  const res = mkRes();
  await handler({ url: "/api/x402-api-check?url=" + encodeURIComponent(target) }, res);
  return res.body;
}

const ENVELOPE = { accepts: [{ scheme: "exact", network: "eip155:8453", maxAmountRequired: "1000000", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" }] };
const reset = () => { dnsTable.clear(); dnsCalls.length = 0; records.length = 0; routes.length = 0; };
let passed = 0;
const failures = [];
async function test(name, fn) {
  reset();
  try { await fn(); passed++; console.log("PASS", name); }
  catch (e) { failures.push(name); console.error("FAIL", name, "-", e && e.message ? e.message : e); }
}

// helper: a 302 from hostname to location
function redirectFrom(hostname, location) {
  route({ hostname }, () => fakeIncoming(302, { location }, ""));
}
function json402From(hostname, status = 402, headers = {}) {
  route({ hostname }, () => fakeIncoming(status, { "content-type": "application/json", ...headers }, JSON.stringify(ENVELOPE)));
}
function uaHeader(headers) {
  return headers["User-Agent"] ?? headers["user-agent"];
}

// 1. successful public redirect between public hosts: still works, both hops pinned
await test("public redirect between public hosts succeeds and pins DNS", async () => {
  dnsTable.set("start.example", [PUBLIC_IP]);
  dnsTable.set("final.example", ["198.51.100.7"]);
  redirectFrom("start.example", "https://final.example/api");
  json402From("final.example");
  const out = await runHandler("https://start.example/api");
  assert.equal(out.status_probed, 402);
  assert.equal(out.verdict, "x402_ready");
  assert.equal(records.length, 2);
  assert.equal(records[0].pinnedAddress, PUBLIC_IP);
  assert.equal(records[1].pinnedAddress, "198.51.100.7");
  assert.equal(records[0].hostname, "start.example");
  assert.equal(records[1].hostname, "final.example");
  for (const r of records) {
    assert.equal(r.servername, r.hostname);
    assert.equal(r.rejectUnauthorized, true);
  }
  assert.equal(uaHeader(records[0].headers), UA);
});

// 2-4. redirects to private / metadata / loopback targets are blocked
for (const [ip, label] of [["10.0.0.5", "10.0.0.5"], ["169.254.169.254", "169.254.169.254 (metadata)"], ["127.0.0.1", "127.0.0.1 (loopback)"]]) {
  await test("redirect to " + label + " is blocked", async () => {
    dnsTable.set("public.example", [PUBLIC_IP]);
    dnsTable.set("evil.example", [ip]);
    redirectFrom("public.example", "https://evil.example/steal");
    const out = await runHandler("https://public.example/api");
    assert.equal(out.status_probed, 0, "must fail closed as unreachable");
    assert.equal(records.length, 1, "no connection to the private target");
    assert.ok(records.every((r) => r.pinnedAddress && !r.pinnedAddress.includes(ip)), "never pinned to " + ip);
  });
}

// 5. DNS rebinding: first lookup public, later lookup private -> never connects
await test("DNS rebinding (public then private) never connects to the private IP", async () => {
  dnsTable.set("rebind.example", [[PUBLIC_IP], ["10.0.0.5"]]);
  redirectFrom("rebind.example", "https://rebind.example/next");
  const out = await runHandler("https://rebind.example/start");
  assert.equal(out.status_probed, 0, "second hop must fail closed");
  assert.equal(records.length, 1, "only the first hop may connect");
  assert.equal(records[0].pinnedAddress, PUBLIC_IP);
  assert.ok(records.every((r) => r.pinnedAddress.includes(PUBLIC_IP) && !r.pinnedAddress.includes("10.0.0.5")));
});

// 6. direct DNS answers: IPv4-mapped, IPv6 loopback, NAT64 (incl. embedded private)
for (const [addr, label] of [
  ["::ffff:10.0.0.5", "IPv4-mapped ::ffff:10.0.0.5"],
  ["::1", "IPv6 loopback ::1"],
  ["64:ff9b::a00:5", "NAT64 64:ff9b::a00:5"],
  ["64:ff9b:1::10", "NAT64 local-use 64:ff9b:1::10"],
  ["::ffff:0:a00:5", "IPv4-mapped hex ::ffff:0:a00:5"],
]) {
  await test("DNS answer " + label + " is blocked", async () => {
    dnsTable.set("mapped.example", [addr]);
    const out = await runHandler("https://mapped.example/api");
    assert.equal(out.status_probed, 0);
    assert.equal(records.length, 0, "no socket at all");
  });
}

// 7. mixed public/private DNS answers fail closed
await test("mixed public/private DNS answers are refused", async () => {
  dnsTable.set("mixed.example", [PUBLIC_IP, "10.0.0.5"]);
  const out = await runHandler("https://mixed.example/api");
  assert.equal(out.status_probed, 0);
  assert.equal(records.length, 0);
});

// 8. https->http downgrade redirect refused
await test("https->http downgrade redirect is refused", async () => {
  dnsTable.set("secure.example", [PUBLIC_IP]);
  dnsTable.set("plain.example", [PUBLIC_IP]);
  redirectFrom("secure.example", "http://plain.example/api");
  const out = await runHandler("https://secure.example/api");
  assert.equal(out.status_probed, 0);
  assert.equal(records.length, 1, "downgrade target never contacted");
});

// 9. DNS failure fails closed
await test("DNS failure fails closed", async () => {
  dnsTable.set("dead.example", "fail");
  const out = await runHandler("https://dead.example/api");
  assert.equal(out.status_probed, 0);
  assert.equal(records.length, 0);
});

// 10. direct literal private target is normalized away by the endpoint (400)
await test("literal private IP target is rejected by normalizeTarget", async () => {
  const res = mkRes();
  await handler({ url: "/api/x402-api-check?url=" + encodeURIComponent("https://10.0.0.5/api") }, res);
  assert.equal(res.code, 400);
  assert.equal(records.length, 0);
});

// 11. credentials in redirect target refused
await test("redirect target with credentials is refused", async () => {
  dnsTable.set("cred.example", [PUBLIC_IP]);
  dnsTable.set("victim.example", [PUBLIC_IP]);
  redirectFrom("cred.example", "https://user:pass@victim.example/api");
  const out = await runHandler("https://cred.example/api");
  assert.equal(out.status_probed, 0);
  assert.equal(records.length, 1);
});

// 12. plain 402 on a public host still grades x402_ready (format preserved)
await test("plain public 402 still returns x402_ready", async () => {
  dnsTable.set("seller.example", [PUBLIC_IP]);
  json402From("seller.example");
  const out = await runHandler("https://seller.example/api");
  assert.equal(out.status_probed, 402);
  assert.equal(out.verdict, "x402_ready");
  assert.equal(out.signals_passed, 4);
  assert.equal(records[0].pinnedAddress, PUBLIC_IP);
  assert.equal(uaHeader(records[0].headers), UA);
});

// 13. body is capped at the existing 60000-byte limit
await test("response body is capped at 60000 bytes", async () => {
  dnsTable.set("big.example", [PUBLIC_IP]);
  route({ hostname: "big.example" }, () => fakeIncoming(402, { "content-type": "application/json" }, JSON.stringify(ENVELOPE) + "x".repeat(80000)));
  const out = await runHandler("https://big.example/api");
  assert.equal(out.status_probed, 402);
  assert.ok(out.verdict === "partial_x402" || out.verdict === "not_selling");
});

for (const ip of ["10.0.0.5", "169.254.169.254", "127.0.0.1"]) {
  await test("redirect to literal " + ip + " is blocked", async () => {
    dnsTable.set("public.example", [PUBLIC_IP]);
    redirectFrom("public.example", "https://" + ip + "/private");
    const out = await runHandler("https://public.example/api");
    assert.equal(out.status_probed, 0);
    assert.equal(records.length, 1, "literal private target never contacted");
  });
}

await test("connection uses the validated address when DNS changes before connect", async () => {
  dnsTable.set("rebind.example", [[PUBLIC_IP], ["10.0.0.5"]]);
  json402From("rebind.example");
  const out = await runHandler("https://rebind.example/api");
  assert.equal(records.length, 1);
  assert.equal(records[0].pinnedAddress, PUBLIC_IP);
  assert.equal(dnsCalls.length, 1, "connection must not resolve the hostname again");
  assert.equal(out.status_probed, 402);
});

await test("public IPv6 is allowed over http and may redirect to https", async () => {
  dnsTable.set("v6.example", ["2606:4700:4700::1111"]);
  dnsTable.set("secure.example", [PUBLIC_IP]);
  redirectFrom("v6.example", "https://secure.example/api");
  json402From("secure.example");
  const out = await runHandler("http://v6.example/api");
  assert.equal(out.status_probed, 402);
  assert.equal(records[0].protocol, "http:");
  assert.equal(records[0].pinnedAddress, "2606:4700:4700::1111");
  assert.equal(records[1].protocol, "https:");
});

for (const addr of ["::ffff:808:808", "64:ff9b::808:808", "2002:a00:5::", "2001::1", "invalid"]) {
  await test("redirect to translated or invalid address " + addr + " is blocked", async () => {
    dnsTable.set("public.example", [PUBLIC_IP]);
    dnsTable.set("translated.example", [addr]);
    redirectFrom("public.example", "https://translated.example/api");
    const out = await runHandler("https://public.example/api");
    assert.equal(out.status_probed, 0);
    assert.equal(records.length, 1);
  });
}

await test("redirect loop stops", async () => {
  dnsTable.set("loop.example", [PUBLIC_IP]);
  redirectFrom("loop.example", "https://loop.example/again");
  const out = await runHandler("https://loop.example/api");
  assert.equal(out.status_probed, 0);
  assert.equal(records.length, 5);
});

await test("no real socket or DNS access occurred", async () => {
  assert.deepEqual(realNetwork, []);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.error("FAILED:", failures.join(", ")); process.exit(1); }
