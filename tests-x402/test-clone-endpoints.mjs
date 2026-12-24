import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { wcagPageAuditTool, auditWcagHtml } from "../api/_lib/x402tools/wcag-page-audit.mjs";
import { cookieConsentAuditTool, auditCookieHtml, classifyCookie } from "../api/_lib/x402tools/cookie-consent-audit.mjs";
import { lookalikeDomainScanTool, generateLookalikes } from "../api/_lib/x402tools/lookalike-domain-scan.mjs";
import { eoriCheckTool, parseEori, parseEosResponse, eoriScope } from "../api/_lib/x402tools/eori-check.mjs";
import { npmLicenseAuditTool, classifyLicense, parsePackageSpec } from "../api/_lib/x402tools/npm-license-audit.mjs";
import { validateHttpsUrl } from "../api/_lib/x402tools/html-audit-fetch.mjs";
import toolHandler, { TOOLS } from "../api/x402/[tool].mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${passed}: ${name}`);
}

function mockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  const res = {
    get statusCode() { return statusCode; },
    set statusCode(v) { statusCode = v; },
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(c) { statusCode = c; return res; },
    json(b) { body = b; return res; },
    send(b) { body = b; return res; },
    end(b) { if (b !== undefined) body = b; return res; },
    _headers: headers,
    get _body() { return body; },
  };
  return res;
}

const PUBLIC_LOOKUP = async () => [{ address: "93.184.216.34", family: 4 }];
const PRIVATE_LOOKUP = async () => [{ address: "127.0.0.1", family: 4 }];

const GOOD_HTML = `<!doctype html><html lang="en"><head><title>Accessible page</title></head>
<body>
<a href="#main">Skip to content</a>
<main id="main">
<h1>Hello</h1>
<img src="x.png" alt="diagram">
<form><label for="email">Email</label><input id="email" name="email"></form>
<a href="/about">About us</a>
<button>Save</button>
<iframe title="map" src="https://example.com/map"></iframe>
<table><tr><th>Name</th></tr><tr><td>Ada</td></tr></table>
</main>
</body></html>`;

const BAD_HTML = `<html><head></head><body>
<img src="x.png">
<input name="email">
<a href="/x"></a>
<button></button>
<iframe src="https://example.com/x"></iframe>
<div id="dup"></div><div id="dup"></div>
<h1>A</h1><h3>C</h3>
<meta name="viewport" content="width=device-width, user-scalable=no">
<div tabindex="3">x</div>
<video autoplay src="a.mp4"></video>
<meta http-equiv="refresh" content="5">
<table><tr><td>x</td></tr></table>
</body></html>`;

function htmlFetch(html, extra = {}) {
  return async (url) => {
    const u = String(url);
    if (extra[u]) return extra[u]();
    return new Response(html, { status: 200, headers: { "content-type": extra.contentType || "text/html; charset=utf-8", ...(extra.headers || {}) } });
  };
}

await test("five clone tools are registered in HTTP TOOLS and MCP PAID", () => {
  for (const slug of ["wcag-page-audit", "cookie-consent-audit", "lookalike-domain-scan", "eori-check", "npm-license-audit"]) {
    assert.ok(TOOLS[slug], slug + " in TOOLS");
    assert.ok(PAID.some((p) => p.slug === slug), slug + " in MCP PAID");
  }
  assert.equal(PAID.length, 665);
  assert.equal(toolList().length, 666);
});

await test("SSRF validation rejects private, credentialed, and non-default-port URLs", () => {
  assert.equal(validateHttpsUrl({}).ok, false);
  assert.equal(validateHttpsUrl({ url: "http://127.0.0.1/" }).ok, false);
  assert.equal(validateHttpsUrl({ url: "http://169.254.169.254/latest" }).ok, false);
  assert.equal(validateHttpsUrl({ url: "https://user:pass@example.com/" }).ok, false);
  assert.equal(validateHttpsUrl({ url: "https://example.com:8443/" }).ok, false);
  assert.equal(validateHttpsUrl({ url: "file:///etc/passwd" }).ok, false);
  assert.equal(validateHttpsUrl({ url: "https://example.com/" }).ok, true);
});

await test("WCAG audit scores a well-formed page as pass and a broken page as fail", () => {
  const good = auditWcagHtml(GOOD_HTML);
  assert.equal(good.rules.length, 16);
  assert.equal(good.verdict, "pass");
  assert.equal(good.score, 100);
  const bad = auditWcagHtml(BAD_HTML);
  assert.equal(bad.verdict, "fail");
  assert.ok(bad.failed >= 8);
  assert.ok(bad.rules.some((r) => r.id === "image_alt" && r.status === "fail" && r.evidence));
});

await test("wcag-page-audit.run returns SHA-256 and fails closed on non-HTML, fetch errors, and private DNS", async () => {
  const ok = await wcagPageAuditTool.run({ url: "https://example.com/" }, { fetch: htmlFetch(GOOD_HTML), lookup: PUBLIC_LOOKUP });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.html_sha256.length, 64);
  assert.equal(ok.result.verdict, "pass");

  const notHtml = await wcagPageAuditTool.run({ url: "https://example.com/" }, { fetch: htmlFetch("{}", { contentType: "application/json" }), lookup: PUBLIC_LOOKUP });
  assert.equal(notHtml.ok, false);
  assert.equal(notHtml.status, 415);

  const down = await wcagPageAuditTool.run({ url: "https://example.com/" }, { fetch: async () => { throw new Error("offline"); }, lookup: PUBLIC_LOOKUP });
  assert.equal(down.ok, false);
  assert.equal(down.status, 424);

  const ssrf = await wcagPageAuditTool.run({ url: "https://example.com/" }, { fetch: htmlFetch(GOOD_HTML), lookup: PRIVATE_LOOKUP });
  assert.equal(ssrf.ok, false);
  assert.equal(ssrf.status, 400);
  assert.equal(ssrf.error, "host_not_allowed");
});

await test("cookie-consent-audit classifies cookies, CMPs, trackers, and fails closed", async () => {
  assert.equal(classifyCookie("_ga=1").class, "non-essential");
  assert.equal(classifyCookie("OptanonConsent=1").class, "consent-state");
  assert.equal(classifyCookie("sessionid=abc").class, "unknown");
  const dirty = auditCookieHtml(`<html><script src="https://www.googletagmanager.com/gtm.js?id=GTM-ABC"></script><script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js"></script></html>`, ["_ga=GA1.1"]);
  assert.ok(dirty.cmps.includes("onetrust"));
  assert.ok(dirty.trackers.includes("google_tag_manager"));
  assert.equal(dirty.verdict, "fail");

  const fetchImpl = async () => new Response(GOOD_HTML, { status: 200, headers: { "content-type": "text/html", "set-cookie": "_ga=GA1.1; Path=/" } });
  const out = await cookieConsentAuditTool.run({ url: "https://example.com/" }, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  assert.equal(out.ok, true);
  assert.ok(out.result.cookies.some((c) => c.name === "_ga" && c.class === "non-essential"));

  const notHtml = await cookieConsentAuditTool.run({ url: "https://example.com/" }, { fetch: htmlFetch("png", { contentType: "image/png" }), lookup: PUBLIC_LOOKUP });
  assert.equal(notHtml.status, 415);
  const ssrf = await cookieConsentAuditTool.run({ url: "https://example.com/" }, { fetch: htmlFetch(GOOD_HTML), lookup: PRIVATE_LOOKUP });
  assert.equal(ssrf.status, 400);
  assert.equal(ssrf.error, "host_not_allowed");
});

await test("lookalike generator is deterministic and scan fails closed when DNS is down", async () => {
  const a = generateLookalikes("example.com", 20);
  const b = generateLookalikes("example.com", 20);
  assert.deepEqual(a, b);
  assert.equal(a.length, 20);
  assert.ok(a.every((x) => x.domain !== "example.com" && x.fuzzer));
  assert.equal(lookalikeDomainScanTool.validate({ domain: "example.com", limit: "9" }).ok, false);
  assert.equal(lookalikeDomainScanTool.validate({ domain: "example.com", limit: "20" }).ok, true);

  const dnsDown = async () => { throw new Error("doh_failed"); };
  const fail = await lookalikeDomainScanTool.run({ domain: "example.com", limit: 10 }, { fetch: dnsDown });
  assert.equal(fail.ok, false);
  assert.equal(fail.status, 424);

  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes("dns-query") || u.includes("dns.google")) {
      const name = decodeURIComponent((u.match(/name=([^&]+)/) || [])[1] || "");
      if (name === "example.net") return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 2, data: "a.iana-servers.net.", TTL: 60 }] }), { status: 200 });
      return new Response(JSON.stringify({ Status: 3, Answer: [] }), { status: 200 });
    }
    if (u.includes("rdap.org")) return new Response(JSON.stringify({ events: [{ eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" }], nameservers: [{ ldhName: "a.iana-servers.net" }] }), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  const ok = await lookalikeDomainScanTool.run({ domain: "example.com", limit: 40 }, { fetch: fetchImpl });
  assert.equal(ok.ok, true);
  assert.ok(["low", "medium", "high"].includes(ok.result.risk));
  assert.ok(ok.result.counts_by_fuzzer);
});

await test("eori-check parses EOS SOAP, scopes GB/non-EU, and fails closed on faults", async () => {
  assert.equal(parseEori("de 123").eori, "DE123");
  assert.equal(eoriScope("DE"), "EU");
  assert.equal(eoriScope("GB"), "GB");
  assert.equal(eoriScope("US"), "non-EU");
  const xml = `<?xml version='1.0'?><S:Envelope><S:Body><ns0:validateEORIResponse><return><requestDate>23/12/2026</requestDate><result><eori>DE123456789012345</eori><status>1</status><statusDescr>Not valid</statusDescr></result></return></ns0:validateEORIResponse></S:Body></S:Envelope>`;
  const parsed = parseEosResponse(xml);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.results[0].valid, false);

  const fetchImpl = async () => new Response(xml, { status: 200, headers: { "content-type": "text/xml" } });
  const out = await eoriCheckTool.run({ items: [parseEori("DE123456789012345")] }, { fetch: fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.result.results[0].valid, false);
  assert.equal(out.result.results[0].scope, "EU");

  const gb = await eoriCheckTool.run({ items: [parseEori("GB123456789000")] }, { fetch: async () => { throw new Error("should not call EOS"); } });
  assert.equal(gb.ok, true);
  assert.match(gb.result.results[0].note, /HMRC/);

  const fault = await eoriCheckTool.run({ items: [parseEori("DE123")] }, { fetch: async () => new Response("<Fault><faultstring>busy</faultstring></Fault>", { status: 200 }) });
  assert.equal(fault.status, 424);
  const down = await eoriCheckTool.run({ items: [parseEori("DE123")] }, { fetch: async () => { throw new Error("offline"); } });
  assert.equal(down.status, 424);
});

await test("npm-license-audit classifies licenses, applies policy, and fails closed", async () => {
  assert.equal(parsePackageSpec("lodash@4.17.21").version, "4.17.21");
  assert.equal(parsePackageSpec("@scope/pkg@1.0.0").name, "@scope/pkg");
  assert.equal(classifyLicense("MIT"), "permissive");
  assert.equal(classifyLicense("LGPL-3.0"), "weak_copyleft");
  assert.equal(classifyLicense("GPL-3.0"), "strong_copyleft");
  assert.equal(classifyLicense("AGPL-3.0"), "network_copyleft");
  assert.equal(classifyLicense("UNLICENSED"), "proprietary");

  const registry = {
    "https://registry.npmjs.org/safe-pkg": {
      "dist-tags": { latest: "1.0.0" },
      versions: { "1.0.0": { license: "MIT", dependencies: { "gpl-pkg": "1.0.0" } } },
    },
    "https://registry.npmjs.org/gpl-pkg": {
      "dist-tags": { latest: "1.0.0" },
      versions: { "1.0.0": { license: "GPL-3.0", deprecated: "use other" } },
    },
  };
  const fetchImpl = async (url) => {
    const hit = registry[String(url)];
    if (!hit) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(hit), { status: 200, headers: { "content-type": "application/json" } });
  };
  const fail = await npmLicenseAuditTool.run({ name: "safe-pkg", version: null, policy: "permissive" }, { fetch: fetchImpl });
  assert.equal(fail.ok, true);
  assert.equal(fail.result.verdict, "fail");
  assert.ok(fail.result.violations.some((v) => v.name === "gpl-pkg" && v.path.includes("safe-pkg")));
  assert.equal(fail.result.deprecated.length, 1);

  const missing = await npmLicenseAuditTool.run({ name: "no-such-pkg", version: null, policy: "permissive" }, { fetch: fetchImpl });
  assert.equal(missing.status, 404);
  const down = await npmLicenseAuditTool.run({ name: "safe-pkg", version: null, policy: "permissive" }, { fetch: async () => { throw new Error("offline"); } });
  assert.equal(down.status, 424);
});

await test("unpaid HTTP calls return x402 v2 402 with dual-rail prices", async () => {
  process.env.SIPI_X402_PAY_TO_WALLET = process.env.SIPI_X402_PAY_TO_WALLET || "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
  const cases = [
    ["wcag-page-audit", { url: "https://example.com/" }, "30000", "30000000000000000"],
    ["cookie-consent-audit", { url: "https://example.com/" }, "30000", "30000000000000000"],
    ["lookalike-domain-scan", { domain: "example.com", limit: "20" }, "40000", "40000000000000000"],
    ["eori-check", { eori: "DE123456789012345" }, "10000", "10000000000000000"],
    ["npm-license-audit", { package: "lodash", policy: "permissive" }, "30000", "30000000000000000"],
  ];
  for (const [slug, query, base, bsc] of cases) {
    const res = mockRes();
    await toolHandler({ method: "GET", url: "/api/x402/" + slug, query: { tool: slug, ...query }, headers: { host: "sipiteno.com" } }, res);
    assert.equal(res.statusCode, 402, slug + " unpaid");
    const pr = JSON.parse(Buffer.from(String(res.getHeader("payment-required")), "base64").toString("utf8"));
    assert.equal(pr.x402Version, 2);
    assert.equal(pr.accepts[0].amount, base);
    assert.equal(pr.accepts[1].amount, bsc);
    const body = res._body;
    assert.ok(body && body.extensions && body.extensions.bazaar && body.extensions.bazaar.info.input, slug + " bazaar input");
    assert.ok(body.extensions.bazaar.info.output, slug + " bazaar output");
    assert.ok(res.getHeader("www-authenticate") || res.getHeader("mpp-problem") || body.accepts, slug + " payment challenge");
  }
  process.env.TEMPO_RAIL = "on";
  const mppRes = mockRes();
  await toolHandler({ method: "GET", url: "/api/x402/wcag-page-audit", query: { tool: "wcag-page-audit", url: "https://example.com/" }, headers: { host: "sipiteno.com" } }, mppRes);
  assert.equal(mppRes.statusCode, 402);
  assert.ok(mppRes._body && mppRes._body.mpp && mppRes._body.mpp.network === "tempo:4217", "MPP Tempo challenge present when TEMPO_RAIL=on");
  delete process.env.TEMPO_RAIL;
});

await test("SEO pages, sitemap, llms.txt, and vercel rewrites exist with no em dashes", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const pages = [
    ["public/pay-per-call-compliance-audit-api-alternative.html", "https://sipiteno.com/pay-per-call-compliance-audit-api-alternative", "Pay-per-call compliance audit API alternative to cookie and accessibility subscriptions | Sipiteno"],
    ["public/mcp-tools-pay-per-call.html", "https://sipiteno.com/mcp-tools-pay-per-call", "666 live MCP tools with HTTP 402 pay-per-call pricing, no API keys | Sipiteno"],
  ];
  for (const [rel, canonical, title] of pages) {
    const html = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(html.includes("\u2014"), false, rel + " has an em dash");
    assert.ok(html.includes(`<title>${title}</title>`), "title " + rel);
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`), "canonical " + rel);
    assert.equal(/draft/i.test(html), false, rel + " draft banner");
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length >= 1);
    const parsed = JSON.parse(blocks[0][1]);
    const graph = parsed["@graph"] || [parsed];
    assert.ok(graph.some((n) => n["@type"] === "SoftwareApplication"));
    assert.ok(graph.some((n) => n["@type"] === "FAQPage"));
  }
  const sitemap = fs.readFileSync(path.join(root, "public/sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("https://sipiteno.com/pay-per-call-compliance-audit-api-alternative"));
  assert.ok(sitemap.includes("https://sipiteno.com/mcp-tools-pay-per-call"));
  const llms = fs.readFileSync(path.join(root, "public/llms.txt"), "utf8");
  assert.ok(llms.includes("pay-per-call-compliance-audit-api-alternative"));
  assert.ok(llms.includes("mcp-tools-pay-per-call"));
  const vercel = fs.readFileSync(path.join(root, "vercel.json"), "utf8");
  assert.ok(vercel.includes('"/pay-per-call-compliance-audit-api-alternative"'));
  assert.ok(vercel.includes('"/mcp-tools-pay-per-call"'));
});

console.log(`\n${passed} passed`);
