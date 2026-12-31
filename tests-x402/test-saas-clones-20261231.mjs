// Tests for agentic SaaS-clone endpoints:
// tech-stack-detect, sec-edgar-filings, geo-ai-visibility-audit.
// Run: node tests-x402/test-saas-clones-20261231.mjs [--live]

const { techStackDetectTool } = await import("../api/_lib/x402tools/tech-stack-detect.mjs");
const { secEdgarFilingsTool } = await import("../api/_lib/x402tools/sec-edgar-filings.mjs");
const { geoAiVisibilityAuditTool, parseRobotsForAiBots } = await import("../api/_lib/x402tools/geo-ai-visibility-audit.mjs");

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log("PASS " + label); }
  else { failed++; console.error("FAIL " + label); }
}

// --- 1. tech-stack-detect ---
ok(!techStackDetectTool.validate({}).ok, "tech-stack rejects missing url");
ok(!techStackDetectTool.validate({ url: "http://127.0.0.1:8080" }).ok, "tech-stack rejects localhost/private IP");
ok(!techStackDetectTool.validate({ url: "ftp://example.com" }).ok, "tech-stack rejects non-http");
const tv = techStackDetectTool.validate({ url: "example.com" });
ok(tv.ok && tv.value.url === "https://example.com/", "tech-stack normalizes bare domain");

const mockTechFetch = async (url) => {
  if (url.includes("cloudflare-dns.com") && url.includes("type=TXT")) {
    return { ok: true, status: 200, json: async () => ({ Answer: [{ data: '"v=spf1 include:_spf.google.com include:sendgrid.net ~all"' }] }) };
  }
  if (url.includes("cloudflare-dns.com") && url.includes("type=MX")) {
    return { ok: true, status: 200, json: async () => ({ Answer: [{ data: "10 aspmx.l.google.com." }] }) };
  }
  if (url.endsWith("/llms.txt")) return { ok: true, status: 200, headers: new Headers({ "content-type": "text/plain" }), text: async () => "# Example" };
  if (url.endsWith("/.well-known/x402.json")) return { ok: false, status: 404, headers: new Headers({ "content-type": "text/html" }), text: async () => "404" };
  return {
    ok: true,
    status: 200,
    url: "https://example.com/",
    headers: new Headers({ server: "cloudflare", "x-vercel-id": "iad1::123", "content-type": "text/html" }),
    text: async () => '<html><head><script src="https://js.stripe.com/v3/"></script></head><body><div id="__NEXT_DATA__"></div></body></html>',
  };
};
const tr = await techStackDetectTool.run(tv.value, { fetch: mockTechFetch });
ok(tr.ok && tr.result.technologies.some(t => t.name === "Cloudflare"), "tech-stack detects Cloudflare header");
ok(tr.ok && tr.result.technologies.some(t => t.name === "Stripe"), "tech-stack detects Stripe script");
ok(tr.ok && tr.result.technologies.some(t => t.name === "Next.js"), "tech-stack detects Next.js");
ok(tr.ok && tr.result.technologies.some(t => t.name === "Google Workspace"), "tech-stack detects Google Workspace DNS");
ok(tr.ok && tr.result.agentic_readiness.llms_txt === true && tr.result.agentic_readiness.well_known_x402 === false, "tech-stack checks agentic readiness");

const trFail = await techStackDetectTool.run(tv.value, { fetch: async () => { throw new Error("ECONNREFUSED"); } });
ok(!trFail.ok && trFail.status === 424 && trFail.error === "target_unreachable", "tech-stack fails closed (424) on unreachable target");

// --- 2. sec-edgar-filings ---
ok(!secEdgarFilingsTool.validate({}).ok, "sec-edgar rejects empty query");
ok(!secEdgarFilingsTool.validate({ ticker: "BAD TICKER!!" }).ok, "sec-edgar rejects malformed ticker");
ok(!secEdgarFilingsTool.validate({ cik: "abc" }).ok, "sec-edgar rejects non-numeric cik");
const sv = secEdgarFilingsTool.validate({ ticker: "aapl", form: "10-k", limit: "3" });
ok(sv.ok && sv.value.ticker === "AAPL" && sv.value.form === "10-K" && sv.value.limit === 3, "sec-edgar normalizes ticker/form/limit");

const mockSecFetch = async (url) => {
  if (url.includes("company_tickers.json")) {
    return { ok: true, status: 200, json: async () => ({ "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." } }) };
  }
  if (url.includes("CIK0000320193.json")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        name: "Apple Inc.",
        entityType: "operating",
        tickers: ["AAPL"],
        exchanges: ["Nasdaq"],
        sic: "3571",
        sicDescription: "Electronic Computers",
        fiscalYearEnd: "0926",
        filings: {
          recent: {
            form: ["8-K", "10-K", "10-Q"],
            filingDate: ["2026-12-01", "2026-10-30", "2026-08-01"],
            reportDate: ["2026-12-01", "2026-09-26", "2026-06-28"],
            accessionNumber: ["0000320193-26-000111", "0000320193-26-000106", "0000320193-26-000080"],
            primaryDocument: ["a8k.htm", "aapl-20260926.htm", "a10q.htm"],
            primaryDocDescription: ["8-K", "10-K", "10-Q"],
            items: [["2.02"], [], []],
          },
        },
      }),
    };
  }
  return { ok: false, status: 404 };
};
const sr = await secEdgarFilingsTool.run(sv.value, { fetch: mockSecFetch });
ok(sr.ok && sr.result.cik === "0000320193" && sr.result.filing_count === 1 && sr.result.filings[0].form === "10-K", "sec-edgar resolves ticker and filters 10-K");
ok(sr.ok && sr.result.filings[0].document_url === "https://www.sec.gov/Archives/edgar/data/320193/000032019326000106/aapl-20260926.htm", "sec-edgar builds exact sec.gov archive URL");

const srMissing = await secEdgarFilingsTool.run({ ticker: "ZZZZZZ", cik: null, form: null, limit: 5 }, { fetch: mockSecFetch });
ok(!srMissing.ok && srMissing.status === 404 && srMissing.error === "ticker_not_found", "sec-edgar fails closed (404) on unknown ticker");

// --- 3. geo-ai-visibility-audit ---
ok(!geoAiVisibilityAuditTool.validate({ url: "http://192.168.1.1" }).ok, "geo-audit rejects private IP");
const robotsParsed = parseRobotsForAiBots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nAllow: /\n\nUser-agent: *\nAllow: /");
ok(robotsParsed.GPTBot === "blocked" && robotsParsed.ClaudeBot === "allowed" && robotsParsed.PerplexityBot === "default_allowed", "geo-audit parses robots.txt AI bots accurately");

const gv = geoAiVisibilityAuditTool.validate({ url: "https://example.com" });
const mockGeoFetch = async (url) => {
  if (url.endsWith("/robots.txt")) return { ok: true, status: 200, headers: new Headers({ "content-type": "text/plain" }), text: async () => "User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /" };
  if (url.endsWith("/llms.txt")) return { ok: true, status: 200, headers: new Headers({ "content-type": "text/plain" }), text: async () => "# Example\n- [Docs](https://example.com/docs)\n- [Pricing](https://example.com/pricing)\n- [API](https://example.com/api)" };
  if (url.endsWith("/sitemap.xml")) return { ok: true, status: 200, headers: new Headers({ "content-type": "application/xml" }), text: async () => "<urlset><url><loc>https://example.com/</loc></url></urlset>" };
  return {
    ok: true,
    status: 200,
    url: "https://example.com/",
    headers: new Headers({ "content-type": "text/html" }),
    text: async () => '<html><head><title>Example Agent API Platform</title><meta name="description" content="Pay-per-call API platform for AI agents with live verified data and zero subscriptions."><link rel="canonical" href="https://example.com/"><meta property="og:title" content="Example"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Example"}</script></head><body><h1>Example API</h1><p>' + "word ".repeat(160) + "</p></body></html>",
  };
};
const gr = await geoAiVisibilityAuditTool.run(gv.value, { fetch: mockGeoFetch });
ok(gr.ok && gr.result.score >= 80 && gr.result.grade === "A" && gr.result.verdict === "ready", "geo-audit computes accurate score/grade/verdict");
ok(gr.ok && gr.result.blocked_core_ai_bots.includes("GPTBot") && gr.result.fixes.some(f => f.includes("GPTBot")), "geo-audit flags blocked GPTBot in fixes");

const grFail = await geoAiVisibilityAuditTool.run(gv.value, { fetch: async () => { throw new Error("timeout"); } });
ok(!grFail.ok && grFail.status === 424 && grFail.error === "target_unreachable", "geo-audit fails closed (424) on unreachable target");

if (process.argv.includes("--live")) {
  console.log("\n--- LIVE SMOKE TESTS ---");
  const liveTech = await techStackDetectTool.run(techStackDetectTool.validate({ url: "https://stripe.com" }).value, {});
  ok(liveTech.ok && liveTech.result.technology_count > 0, "LIVE tech-stack-detect stripe.com -> " + liveTech.result?.technology_count + " techs");
  const liveSec = await secEdgarFilingsTool.run(secEdgarFilingsTool.validate({ ticker: "AAPL", form: "10-K", limit: "2" }).value, {});
  ok(liveSec.ok && liveSec.result.cik === "0000320193" && liveSec.result.filings.length === 2, "LIVE sec-edgar-filings AAPL -> " + liveSec.result?.filings?.[0]?.filing_date);
  const liveGeo = await geoAiVisibilityAuditTool.run(geoAiVisibilityAuditTool.validate({ url: "https://sipiteno.com" }).value, {});
  ok(liveGeo.ok && liveGeo.result.score > 50, "LIVE geo-ai-visibility-audit sipiteno.com -> score " + liveGeo.result?.score + " (" + liveGeo.result?.grade + ")");
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
