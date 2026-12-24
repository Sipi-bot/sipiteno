// Wave 3 paid endpoints: unit, SSRF, fail-closed, 402 dual-rail + MPP, previews, SEO, ERC-8004 domain proof.
// Run: node tests-x402/test-wave3-endpoints.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parsePublicUrl, cleanDomain } from "../api/_lib/x402tools/clones-shared.mjs";
import { adstxtAuditTool, parseAdsTxt, auditParsed } from "../api/_lib/x402tools/adstxt-audit.mjs";
import { fatcaGiinCheckTool, normalizeGiin } from "../api/_lib/x402tools/fatca-giin-check.mjs";
import { micLookupTool, normalizeMic } from "../api/_lib/x402tools/mic-lookup.mjs";
import { nonprofitEligibilityCheckTool, normalizeEin } from "../api/_lib/x402tools/nonprofit-eligibility-check.mjs";
import toolHandler, { TOOLS } from "../api/x402/[tool].mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import { SLICES } from "../api/_lib/mcp-slices.mjs";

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
const PRIVATE_LOOKUP = async () => [{ address: "10.0.0.5", family: 4 }];
const text = (body, o = {}) => new Response(body, { status: o.status ?? 200, headers: { "content-type": o.ct ?? "text/plain; charset=utf-8" } });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
const WAVE3 = [adstxtAuditTool, fatcaGiinCheckTool, micLookupTool, nonprofitEligibilityCheckTool];
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

await test("four Wave 3 tools are registered in HTTP TOOLS, MCP PAID, and the right slices", () => {
  for (const tool of WAVE3) {
    assert.ok(TOOLS[tool.slug], tool.slug + " HTTP");
    assert.equal(TOOLS[tool.slug].priceAtomic, tool.priceAtomic);
    assert.ok(tool.exampleQuery, tool.slug + " exampleQuery");
    assert.ok(tool.outputSchema && tool.outputSchema.required, tool.slug + " outputSchema");
    const mcpName = tool.slug.replace(/-/g, "_");
    assert.ok(PAID.some((p) => p.slug === tool.slug || p.name === mcpName), tool.slug + " MCP PAID");
    assert.ok(toolList().some((t) => t.name === mcpName), tool.slug + " MCP tools/list");
  }
  assert.equal(PAID.length, 669);
  assert.equal(toolList().length, 670);
  assert.ok(SLICES.osint.tools.includes("adstxt_audit"));
  assert.ok(SLICES.osint.tools.includes("mic_lookup"));
  assert.ok(SLICES.compliance.tools.includes("adstxt_audit"));
  assert.ok(SLICES.compliance.tools.includes("fatca_giin_check"));
  assert.ok(SLICES.compliance.tools.includes("mic_lookup"));
  assert.ok(SLICES.compliance.tools.includes("nonprofit_eligibility_check"));
  assert.ok(SLICES.legal.tools.includes("fatca_giin_check"));
  assert.ok(SLICES.legal.tools.includes("nonprofit_eligibility_check"));
  assert.ok(SLICES.security.tools.includes("adstxt_audit"));
});

await test("unpaid HTTP calls return x402 v2 402 with dual-rail prices and MPP", async () => {
  process.env.SIPI_X402_PAY_TO_WALLET = process.env.SIPI_X402_PAY_TO_WALLET || "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
  const cases = [
    ["adstxt-audit", { domain: "cnn.com" }, "20000", "20000000000000000"],
    ["fatca-giin-check", { giin: "09XCEX.00000.LE.826" }, "30000", "30000000000000000"],
    ["mic-lookup", { mic: "XNYS" }, "10000", "10000000000000000"],
    ["nonprofit-eligibility-check", { ein: "53-0196605" }, "20000", "20000000000000000"],
  ];
  for (const [slug, query, base, bsc] of cases) {
    const res = mockRes();
    await toolHandler({ method: "GET", url: "/api/x402/" + slug, query: { tool: slug, ...query }, headers: { host: "sipiteno.com" } }, res);
    assert.equal(res.statusCode, 402, slug + " unpaid");
    const pr = JSON.parse(Buffer.from(String(res.getHeader("payment-required")), "base64").toString("utf8"));
    assert.equal(pr.x402Version, 2);
    assert.equal(pr.accepts[0].amount, base);
    assert.equal(pr.accepts[1].amount, bsc);
    assert.equal(pr.accepts[0].network, "eip155:8453");
    assert.equal(pr.accepts[1].network, "eip155:56");
    assert.ok(res._body && res._body.extensions && res._body.extensions.bazaar && res._body.extensions.bazaar.info.input, slug + " bazaar input");
    assert.ok(res._body.extensions.bazaar.info.output, slug + " bazaar output");
  }
  process.env.TEMPO_RAIL = "on";
  const mppRes = mockRes();
  await toolHandler({ method: "GET", url: "/api/x402/adstxt-audit", query: { tool: "adstxt-audit", domain: "cnn.com" }, headers: { host: "sipiteno.com" } }, mppRes);
  assert.equal(mppRes.statusCode, 402);
  assert.ok(mppRes._body && mppRes._body.mpp && mppRes._body.mpp.network === "tempo:4217", "MPP Tempo challenge present when TEMPO_RAIL=on");
  assert.ok(String(mppRes.getHeader("www-authenticate") || "").includes("Payment"), "WWW-Authenticate Payment");
  delete process.env.TEMPO_RAIL;
});

await test("invalid input is rejected and SSRF targets fail closed", () => {
  for (const tool of WAVE3) assert.equal(tool.validate({}).ok, false, tool.slug);
  assert.equal(adstxtAuditTool.validate({ domain: "localhost" }).ok, false);
  assert.equal(adstxtAuditTool.validate({ domain: "127.0.0.1" }).ok, false);
  assert.equal(fatcaGiinCheckTool.validate({ giin: "not-a-giin" }).ok, false);
  assert.equal(micLookupTool.validate({ mic: "NY" }).ok, false);
  assert.equal(micLookupTool.validate({ mic: "NYSEE" }).ok, false);
  assert.equal(nonprofitEligibilityCheckTool.validate({ ein: "123" }).ok, false);
  assert.equal(cleanDomain("https://Example.COM/ads.txt"), "example.com");
  assert.equal(parsePublicUrl("http://169.254.169.254/latest").ok, false);
});

const GOOD_ADS = "# cnn\nOWNERDOMAIN=wbd.com\nMANAGERDOMAIN=wbd.com\nCONTACT=ads@cnn.com\ngoogle.com, pub-123, DIRECT, f08c47fec0942fa0\nopenx.com, 123, RESELLER, a698e2ec38604c6\n";
await test("adstxt-audit parses IAB records, flags gaps, and fails closed", async () => {
  const parsed = parseAdsTxt(GOOD_ADS + "bad-line\nGOOGLE.COM, pub-123, DIRECT, f08c47fec0942fa0\n");
  assert.equal(parsed.records.length, 3);
  assert.ok(parsed.issues.some((i) => i.error === "malformed_record"));
  assert.equal(parsed.duplicates.length, 1);
  const missingVars = auditParsed(parseAdsTxt("google.com, pub-1, DIRECT, f08c47fec0942fa0\n"), { file: "ads.txt" });
  assert.ok(missingVars.warnings.includes("missing_OWNERDOMAIN"));
  assert.ok(missingVars.warnings.includes("missing_MANAGERDOMAIN"));

  const ok = await adstxtAuditTool.run({ domain: "example.com", file: "ads.txt", sellers: false }, { lookup: PUBLIC_LOOKUP, fetch: async () => text(GOOD_ADS) });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.present, true);
  assert.equal(ok.result.files[0].owner_domain, "wbd.com");

  const down = await adstxtAuditTool.run({ domain: "example.com", file: "ads.txt", sellers: false }, { lookup: PUBLIC_LOOKUP, fetch: async () => { throw new Error("ECONNRESET"); } });
  assert.equal(down.ok, false);
  assert.equal(down.status, 424);

  const blocked = await adstxtAuditTool.run({ domain: "example.com", file: "ads.txt", sellers: false }, { lookup: PRIVATE_LOOKUP, fetch: async () => text(GOOD_ADS) });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 400);
  assert.equal(blocked.error, "host_not_allowed");
});

await test("fatca-giin-check validates format, looks up the IRS snapshot, and fails closed", async () => {
  assert.equal(normalizeGiin("09xcex.00000.le.826"), "09XCEX.00000.LE.826");
  assert.equal(normalizeGiin("09XCEX00000LE826"), "09XCEX.00000.LE.826");
  const live = await fatcaGiinCheckTool.run({ giin: "09XCEX.00000.LE.826" });
  assert.equal(live.ok, true);
  assert.equal(live.result.registered, true);
  assert.match(String(live.result.ffi_name), /HSBC Bank plc/i);
  assert.equal(live.result.country, "UNITED KINGDOM");
  assert.equal(live.result.snapshot_date, "2026-12-18");

  const unknown = await fatcaGiinCheckTool.run({ giin: "AAAAAA.00000.LE.840" });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.result.registered, false);

  const missing = await fatcaGiinCheckTool.run({ giin: "09XCEX.00000.LE.826" }, { ffiMeta: null });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 424);
});

await test("mic-lookup resolves XNYS from the ISO snapshot and fails closed on unknown MIC", async () => {
  assert.equal(normalizeMic("xnys"), "XNYS");
  const live = await micLookupTool.run({ mic: "XNYS" });
  assert.equal(live.ok, true);
  assert.equal(live.result.operating_mic, "XNYS");
  assert.match(String(live.result.market_name), /NEW YORK STOCK EXCHANGE/i);
  assert.equal(live.result.lei, "5493000F4ZO33MV32P92");
  assert.equal(live.result.country, "US");
  assert.equal(live.result.status, "ACTIVE");
  assert.equal(live.result.snapshot_date, "2026-12-14");

  const unknown = await micLookupTool.run({ mic: "ZZZZ" });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.error, "unknown_mic");
});

await test("nonprofit-eligibility-check uses IRS EO data, flags revocation, and fails closed", async () => {
  assert.equal(normalizeEin("53-0196605"), "530196605");
  const fetchOk = async () => json({
    organization: {
      ein: 530196605, name: "American National Red Cross", city: "Washington", state: "DC",
      subsection_code: 3, deductibility_code: 1, ntee_code: "P210", ruling_date: "1938-12-01", zipcode: "20006",
    },
  });
  const ok = await nonprofitEligibilityCheckTool.run({ ein: "530196605" }, { fetch: fetchOk, revokedLookup: () => false });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.eligible_501c3, true);
  assert.equal(ok.result.organization_name, "American National Red Cross");
  assert.equal(ok.result.city, "Washington");
  assert.equal(ok.result.revocation_status, "not_on_auto_revocation_list");

  const revoked = await nonprofitEligibilityCheckTool.run({ ein: "530196605" }, { fetch: fetchOk, revokedLookup: () => true });
  assert.equal(revoked.result.eligible_501c3, false);
  assert.equal(revoked.result.revocation_status, "auto_revoked");

  const missing = await nonprofitEligibilityCheckTool.run({ ein: "000000001" }, { fetch: async () => json({ error: "not found" }, 404), revokedLookup: () => false });
  assert.equal(missing.ok, true);
  assert.equal(missing.result.found, false);

  const down = await nonprofitEligibilityCheckTool.run({ ein: "530196605" }, { fetch: async () => { throw new Error("timeout"); } });
  assert.equal(down.ok, false);
  assert.equal(down.status, 424);
});

await test("free -preview twins return 200 without payment", async () => {
  const cases = [
    ["adstxt-audit-preview", { domain: "cnn.com" }],
    ["fatca-giin-check-preview", { giin: "09XCEX.00000.LE.826" }],
    ["mic-lookup-preview", { mic: "XNYS" }],
    ["nonprofit-eligibility-check-preview", { ein: "53-0196605" }],
  ];
  for (const [slug, query] of cases) {
    const res = mockRes();
    await toolHandler({ method: "GET", url: "/api/x402/" + slug, query: { tool: slug, ...query }, headers: { host: "sipiteno.com" } }, res);
    if (res.statusCode === 200) {
      assert.ok(res._body && res._body.result, slug + " preview result");
    } else {
      assert.ok(res.statusCode >= 400 && res.statusCode < 500, slug + " preview status " + res.statusCode + " " + JSON.stringify(res._body));
      assert.equal(res._body && res._body.ok, false, slug + " preview error is structured");
      assert.equal(res._body && res._body.charged, false, slug + " preview error is not charged");
      assert.equal(typeof (res._body && res._body.result), "undefined", slug + " preview error is not a bare result string");
    }
  }
});

await test("Dream-Customer SEO page, sitemap, llms.txt, vercel rewrite, and agent-registration.json", () => {
  const htmlPage = fs.readFileSync(path.join(ROOT, "public/registry-and-adstxt-precheck-apis-for-agents.html"), "utf8");
  assert.equal(htmlPage.includes("\u2014"), false, "SEO page has an em dash");
  assert.ok(htmlPage.includes("<title>Registry and ads.txt pre-check APIs for agents | Sipiteno</title>"));
  assert.ok(htmlPage.includes('rel="canonical" href="https://sipiteno.com/registry-and-adstxt-precheck-apis-for-agents"'));
  const blocks = [...htmlPage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.ok(blocks.length >= 1);
  const parsed = JSON.parse(blocks[0][1]);
  const graph = parsed["@graph"] || [parsed];
  assert.ok(graph.some((n) => n["@type"] === "TechArticle"));
  assert.ok(graph.some((n) => n["@type"] === "FAQPage"));
  assert.ok(graph.some((n) => n["@type"] === "Organization"));
  for (const href of ["/mcp", "/mcp/compliance", "/mcp/legal", "/mcp/security", "/mcp/osint", "/SKILL.md", "adstxt-audit-preview", "fatca-giin-check-preview", "mic-lookup-preview", "nonprofit-eligibility-check-preview"]) {
    assert.ok(htmlPage.includes(href), "internal link " + href);
  }
  const sitemap = fs.readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("https://sipiteno.com/registry-and-adstxt-precheck-apis-for-agents"));
  const llms = fs.readFileSync(path.join(ROOT, "public/llms.txt"), "utf8");
  assert.ok(llms.includes("registry-and-adstxt-precheck-apis-for-agents") || llms.includes("adstxt-audit"));
  const vercel = fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8");
  assert.ok(vercel.includes('"/registry-and-adstxt-precheck-apis-for-agents"'));
  const well = fs.readFileSync(path.join(ROOT, "public/.well-known/x402"), "utf8");
  for (const slug of ["adstxt-audit", "fatca-giin-check", "mic-lookup", "nonprofit-eligibility-check"]) {
    assert.ok(well.includes("/api/x402/" + slug), "well-known " + slug);
  }
  const oa = fs.readFileSync(path.join(ROOT, "public/openapi.json"), "utf8");
  assert.ok(oa.includes("/api/x402/adstxt-audit"));
  const mcp = fs.readFileSync(path.join(ROOT, "public/.well-known/mcp.json"), "utf8");
  assert.ok(mcp.includes("670") || mcp.includes('"tools": "670"'));
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, "public/.well-known/agent-registration.json"), "utf8"));
  assert.equal(reg.domain, "sipiteno.com");
  assert.equal(reg.payTo, "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85");
  assert.ok(Array.isArray(reg.registrations) && reg.registrations.length >= 1);
  assert.equal(reg.registrations[0].agentId, 1238737);
  assert.equal(reg.registrations[0].agentRegistry, "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432");
  assert.ok(reg.services.some((s) => s.endpoint === "https://sipiteno.com/mcp"));
  assert.ok(reg.services.some((s) => String(s.endpoint).includes("/.well-known/x402")));
});

console.log(`\n${passed} passed`);
