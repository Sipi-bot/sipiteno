import "./fixtures/legacy-settlement-proof.mjs";
// Store Check + WooCommerce 11.4 agentic health checklist.
// Run: node tests-x402/test-store-check-woo-health.mjs
import storeCheck, { storeReached, mergeStoreResult, isRealResult } from "../api/x402-store-check.mjs";
import preview from "../api/x402-store-check-preview.mjs";
import { buildAgenticHealth } from "../api/_lib/store-agentic-health.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const ENV = { SIPI_X402_PAY_TO_WALLET: PAYTO };
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    statusCode: 0, headers: {}, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
  };
}

function payHeader() {
  return Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network: "eip155:8453", amount: "50000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: "50000", nonce: "0x01" } },
  })).toString("base64");
}

const HOME = `<!doctype html><html><head><meta name="generator" content="WooCommerce 11.4.1"><link rel="stylesheet" href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css"></head>
<body class="home"><a href="/product/oak-stool/">Oak stool</a>
<a href="/return-policy/">Returns</a><a href="/privacy-policy/">Privacy</a><a href="/terms/">Terms</a><a href="/shipping-policy/">Shipping</a>
<img src="/visa.svg" alt="Visa"></body></html>`;

const PRODUCT = `<!doctype html><html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Oak stool","image":"https://shop.example/oak.jpg","brand":{"@type":"Brand","name":"Oak Co"},"gtin13":"4006381333931","offers":{"@type":"Offer","price":"160.00","priceCurrency":"USD"}}</script></head>
<body class="single-product product-type-simple"><span class="woocommerce-Price-amount">160.00</span></body></html>`;

const UCP = JSON.stringify({ ucp: { version: "2026-08-25", services: { "dev.ucp.shopping": { version: "2026-08-25" } } } });
const LLMS = "# Oak Shop\n\n> Handmade stools.\n\n- [Shop](https://shop.example/shop/)\n- [Cart](https://shop.example/cart/)\n- [Returns](https://shop.example/return-policy/)\n";
const SITEMAP = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://shop.example/product/oak-stool/</loc></url></urlset>`;

function htmlRes(body, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}
function textRes(body, status = 200, type = "text/plain") {
  return new Response(body, { status, headers: { "content-type": type } });
}

function mockFetch({ backend, site = "woo", settle = true } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("store-check.fly.dev")) {
      if (backend === "down") throw new Error("backend down");
      return new Response(JSON.stringify(backend), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: settle, transaction: "0xtx", network: "eip155:8453", payer: "0xpayer" }));
    if (site === "down") throw new Error("fetch failed");
    const path = new URL(u).pathname + new URL(u).search;
    if (path === "/" ) return htmlRes(HOME);
    if (path.startsWith("/product/oak-stool")) return htmlRes(PRODUCT);
    if (path === "/.well-known/ucp") return site === "no-ucp" ? htmlRes("not found", 404) : textRes(UCP, 200, "application/json");
    if (path === "/llms.txt") return textRes(LLMS);
    if (path === "/wp-sitemap.xml" || path === "/sitemap.xml" || path === "/sitemap_index.xml") return textRes(SITEMAP, 200, "application/xml");
    if (path === "/robots.txt") return textRes("User-agent: *\n");
    if (path.startsWith("/wp-json/wc/store/v1/products")) return textRes(JSON.stringify([{ permalink: "https://shop.example/product/oak-stool/" }]), 200, "application/json");
    return textRes("nope", 404);
  };
  return { calls, fetchImpl };
}

const lookup = async () => [{ address: "8.8.8.8", family: 4 }];
const wooBackendErrors = {
  domain: "shop.example",
  checked_at: "2027-01-01 00:00 UTC",
  questions: [
    { key: "cutoff", answer: "ERROR: HTTPError: HTTP Error 404: Not Found", verdict: "error", found: false },
    { key: "returns", answer: "ERROR: HTTPError: HTTP Error 404: Not Found", verdict: "error", found: false },
  ],
  score: 0,
  verdict_label: "Could not reach the store's agent endpoint",
};
const shopifyBackend = {
  domain: "mudwtr.com",
  questions: [
    { key: "cutoff", answer: "missing", verdict: "missing", found: false },
    { key: "returns", answer: "30 days", verdict: "present", found: true, window_days: 30 },
  ],
  score: 1,
  verdict_label: "Half-ready",
};

async function paid(domain, opts) {
  const { calls, fetchImpl } = mockFetch(opts);
  const res = mkRes();
  await storeCheck(
    { method: "GET", url: `/api/x402-store-check?domain=${domain}`, headers: { "payment-signature": payHeader() }, query: { domain } },
    res,
    { fetch: fetchImpl, env: ENV, lookup },
  );
  return { res, calls };
}

// unit: reachability
ok(storeReached(wooBackendErrors, { reachable: true, store_evidence: true }) === true, "Woo store with Shopify MCP errors is reached when homepage is readable");
ok(storeReached(wooBackendErrors, { reachable: true, store_evidence: false }) === false, "homepage readable but no store evidence is NOT reached (allow rule)");
ok(storeReached(wooBackendErrors, { reachable: false }) === false, "all-error backend and unreadable homepage is not reached");
ok(storeReached(shopifyBackend, { reachable: false }) === true, "Shopify answers still count when homepage audit fails");
ok(isRealResult(shopifyBackend) === true, "existing isRealResult still accepts Shopify answers");

const merged = mergeStoreResult("shop.example", wooBackendErrors, { reachable: true, report: { score: 80 } });
ok(merged.shopify_agent_endpoint === "not_available" && merged.agentic_health.score === 80, "merge keeps backend questions and attaches agentic_health");

// unpaid challenge keeps price and wallet
{
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=shop.example", headers: {}, query: { domain: "shop.example" } }, res, { fetch: async () => { throw new Error("no"); }, env: ENV });
  const accepts = (res.body && res.body.accepts) || [];
  ok(res.statusCode === 402, "unpaid call is 402");
  ok(accepts.some((a) => a.network === "eip155:8453" && a.amount === "50000"), "Base price stays 0.05 USDC (50000 atomic)");
  ok(accepts.length > 0 && accepts.every((a) => a.payTo === PAYTO), "every rail pays to 0xD9F5");
  ok(!JSON.stringify(res.body).includes("0xe30f"), "challenge does not mention the retired wallet");
  ok(/llms\.txt/.test(res.body.description) && /well-known\/ucp/.test(res.body.description), "description mentions the new checklist");
}

// Woo store: backend errors, homepage readable -> 200, settled, checklist present
{
  const { res, calls } = await paid("shop.example", { backend: wooBackendErrors, site: "woo" });
  ok(res.statusCode === 200, "reachable Woo store returns 200, got " + res.statusCode + " " + JSON.stringify(res.body && res.body.error));
  ok(calls.some((u) => u.endsWith("/settle")), "reachable Woo store is settled");
  const h = res.body && res.body.agentic_health;
  ok(h && h.woocommerce_detected === true, "WooCommerce detected");
  ok(h && h.findings.some((f) => f.id === "ucp_profile" && f.status === "pass"), "UCP profile pass");
  ok(h && h.findings.some((f) => f.id === "llms_txt" && f.status === "pass"), "llms.txt pass");
  ok(h && h.findings.some((f) => f.id === "product_price" && f.status === "pass"), "product price pass");
  ok(h && h.findings.some((f) => f.id === "product_gtin_mpn" && f.status === "pass"), "GTIN pass");
  ok(h && Array.isArray(h.prioritized_fixes), "prioritized_fixes array present");
  ok(res.body && res.body.x402 && res.body.x402.amount === "0.05", "paid amount remains 0.05");
}

// missing UCP becomes a high priority fix
{
  const { res } = await paid("shop.example", { backend: wooBackendErrors, site: "no-ucp" });
  const fixes = res.body && res.body.agentic_health && res.body.agentic_health.prioritized_fixes;
  ok(res.statusCode === 200 && fixes && fixes[0] && fixes[0].id === "ucp_profile" && fixes[0].severity === "high", "missing UCP profile is the first high-priority fix");
}

// unreachable store: no settle
{
  const { res, calls } = await paid("shop.example", { backend: wooBackendErrors, site: "down" });
  ok(res.statusCode === 424, "unreachable store returns 424, got " + res.statusCode);
  ok(res.body && res.body.charged === false, "unreachable store says charged false");
  ok(!calls.some((u) => u.endsWith("/settle")), "unreachable store is not settled");
}

// backend down and site down: 502, no settle
{
  const { res, calls } = await paid("shop.example", { backend: "down", site: "down" });
  ok(res.statusCode === 502, "backend and store both down returns 502, got " + res.statusCode);
  ok(!calls.some((u) => u.endsWith("/settle")), "backend and store down is not settled");
}

// Shopify answers still work and include checklist
{
  const { res, calls } = await paid("mudwtr.com", { backend: shopifyBackend, site: "woo" });
  ok(res.statusCode === 200 && calls.some((u) => u.endsWith("/settle")), "Shopify store still settles");
  ok(res.body && res.body.questions && res.body.questions.length === 2, "Shopify policy questions preserved");
  ok(res.body && res.body.agentic_health && res.body.agentic_health.findings, "Shopify response also carries agentic health");
}

// preview does not charge and includes checklist
{
  const { fetchImpl } = mockFetch({ backend: wooBackendErrors, site: "woo" });
  const res = mkRes();
  await preview({ method: "GET", url: "/api/x402-store-check-preview?domain=shop.example", headers: {}, query: { domain: "shop.example" } }, res, { fetch: fetchImpl, lookup });
  ok(res.statusCode === 200 && res.body.charged === false, "preview is free");
  ok(res.body.would_charge === true, "preview says a reachable Woo store would be charged");
}

// pure builder: prioritized order high before medium
{
  const report = buildAgenticHealth({
    home: { ok: true, final_url: "https://shop.example/", html: HOME },
    product: { ok: true, final_url: "https://shop.example/product/oak-stool/", html: PRODUCT.replace("gtin13\":\"4006381333931\",", "") },
    docs: {
      ucp: { ok: false, status: 404, final_url: "https://shop.example/.well-known/ucp" },
      llms: { ok: false, status: 404, final_url: "https://shop.example/llms.txt" },
      sitemap: { ok: true, status: 200, text: SITEMAP, final_url: "https://shop.example/sitemap.xml" },
    },
  });
  const sev = report.prioritized_fixes.map((f) => f.severity);
  const rank = { high: 0, medium: 1, low: 2 };
  ok(sev.every((s, i) => i === 0 || rank[sev[i - 1]] <= rank[s]), "fixes are ordered high, then medium, then low");
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
