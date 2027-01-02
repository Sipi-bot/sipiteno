import "./fixtures/legacy-settlement-proof.mjs";
// PR #138 QA fixes: charge gate for empty/challenge/parked pages, DNS pinning,
// deadlines, partial flag, domain validation. Offline: Tempo bridge is mocked,
// outbound network is never used.
// Run: node tests-x402/test-store-check-pr138-fixes.mjs
import assert from "node:assert/strict";
import https from "node:https";
import http from "node:http";
import { EventEmitter } from "node:events";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
for (const k of Object.keys(process.env)) {
  if (/^(SOS_|CDP_|SIPI_|X402_|TEMPO_|MPP_|AGENTMAIL_|DATABASE_|POSTGRES|NEON|STRIPE)/.test(k) || /RECEIPT|SIGNING|PRIVATE_KEY/.test(k)) delete process.env[k];
}
Object.assign(process.env, { SIPI_X402_PAY_TO_WALLET: PAYTO, TEMPO_RAIL: "on" });

const { registerHooks } = await import("node:module");
const mockTempo = [
  "export async function tempoChallengeFor() { return null; }",
  "export function hasTempoCredential(req) { return Boolean(req.headers['payment-authorization'] || /^Payment\\s/i.test(String(req.headers.authorization || ''))); }",
  "export async function precheckTempoPayment() { return { ok: true }; }",
  "export async function verifyTempoPayment(tool) { globalThis.__pr138Tempo.push(tool); return { ok: true, payer: 'mock-tempo-payer', receipt: { tx: '0xmocktempo' } }; }",
].join("\n");
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/api/_lib/x402-tempo.mjs")) return { format: "module", shortCircuit: true, source: mockTempo };
    return nextLoad(url, context);
  },
});

// AbortSignal.timeout timers are unref'd; keep the loop alive while mocks wait on them.
const keepAlive = setInterval(() => {}, 1000);
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

const { default: storeCheck, storeReached } = await import("../api/x402-store-check.mjs");
const { default: preview } = await import("../api/x402-store-check-preview.mjs");
const { classifyHomepage, isValidStoreDomain, runAgenticHealth, fetchStoreDoc } = await import("../api/_lib/store-agentic-health.mjs");
const { pinnedLookup, resolvePublicAddress, requestPinned } = await import("../api/_lib/x402tools/net.mjs");
const { fetchPublicHtml } = await import("../api/_lib/x402tools/html-audit-fetch.mjs");

function mkRes() {
  return {
    statusCode: 0, headers: {}, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
  };
}
function payHeader(network = "eip155:8453") {
  return Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network, amount: "50000", payTo: PAYTO },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: "50000", nonce: "0x01" } },
  })).toString("base64");
}

const HOME = '<!doctype html><html><head><meta name="generator" content="WooCommerce 11.4.1"><title>Oak Shop</title></head><body class="home"><h1>Oak Shop handmade stools</h1><a href="/product/oak-stool/">Oak stool</a><a href="/return-policy/">Returns</a></body></html>';
const wooErrors = {
  domain: "shop.example",
  questions: [
    { key: "cutoff", answer: "ERROR: HTTPError: HTTP Error 404: Not Found", verdict: "error", found: false },
    { key: "returns", answer: "ERROR: HTTPError: HTTP Error 404: Not Found", verdict: "error", found: false },
  ],
  score: 0,
};
const shopifyOk = {
  domain: "mudwtr.com",
  questions: [
    { key: "cutoff", answer: "missing", verdict: "missing", found: false },
    { key: "returns", answer: "30 days", verdict: "present", found: true },
  ],
  score: 1,
};

// site: function(url) => Response | throws
function makeFetch(site, backend = wooErrors) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("store-check.fly.dev")) {
      if (backend === "down") throw new Error("backend down");
      if (backend === "hang") return new Promise((_, rej) => init.signal && init.signal.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))));
      return new Response(JSON.stringify(backend), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xpayer" }));
    return site(u, init);
  };
  return { calls, f };
}
const publicLookup = async () => [{ address: "8.8.8.8", family: 4 }];
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const notFound = () => new Response("nope", { status: 404, headers: { "content-type": "text/plain" } });

async function callRail(rail, domain, site, backend, extraDeps = {}) {
  globalThis.__pr138Tempo = [];
  const { calls, f } = makeFetch(site, backend);
  const res = mkRes();
  const headers = rail === "tempo" ? { authorization: "Payment mock-credential" } : { "payment-signature": payHeader(rail) };
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=" + domain, headers, query: { domain } }, res, { fetch: f, env: { ...process.env }, lookup: publicLookup, ...extraDeps });
  const settled = rail === "tempo" ? globalThis.__pr138Tempo.length > 0 : calls.some((u) => u.endsWith("/settle"));
  return { res, settled };
}
async function callPreview(domain, site, backend, extraDeps = {}) {
  const { f } = makeFetch(site, backend);
  const res = mkRes();
  await preview({ method: "GET", url: "/api/x402-store-check-preview?domain=" + domain, headers: { "x-forwarded-for": "t" + Math.random() }, query: { domain } }, res, { fetch: f, lookup: publicLookup, ...extraDeps });
  return res;
}

const RAILS = ["eip155:8453", "eip155:56", "tempo"];

// ---- P1-1: empty / challenge / parked / maintenance / non-2xx homepages ----
const badHomes = {
  empty: () => html(""),
  whitespace: () => html("<!doctype html><html><head></head><body>  </body></html>"),
  status204: () => new Response(null, { status: 204, headers: { "content-type": "text/html" } }),
  status304: () => new Response(null, { status: 304, headers: { "content-type": "text/html" } }),
  redirect302NoLocation: () => new Response("", { status: 302, headers: { "content-type": "text/html" } }),
  cloudflareChallenge: () => html("<!doctype html><html><head><title>Just a moment...</title></head><body><div id=\"challenge-platform\">Enable JavaScript and cookies to continue</div></body></html>", 200, { "cf-mitigated": "challenge" }),
  cloudflareChallengeNoHeader: () => html("<!doctype html><html><head><title>Just a moment...</title></head><body>Checking</body></html>"),
  cloudflareError: () => html("<html><head><link href=\"/cdn-cgi/styles/cf.errors.css\"></head><body>error</body></html>"),
  parked: () => html("<!doctype html><html><head><title>shop.example</title></head><body><h1>This domain is parked</h1><p>Buy this domain.</p></body></html>"),
  parkedLander: () => html("<html><body><script>window.location.href=\"/lander\"<\/script></body></html>"),
  maintenance: () => html("<!doctype html><html><head><title>Maintenance</title></head><body><h1>We'll be back soon</h1><p>Our store is under maintenance.</p></body></html>"),
};
for (const [name, home] of Object.entries(badHomes)) {
  const site = (u) => (new URL(u).pathname === "/" ? home() : notFound());
  for (const rail of RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors);
    ok(res.statusCode === 424 && res.body && res.body.charged === false && !settled, "P1-1 " + name + " on " + rail + ": 424, no settle (got " + res.statusCode + ", settled " + settled + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.statusCode === 200 && pv.body.would_charge === false && pv.body.charged === false, "P1-1 " + name + " preview: would_charge false");
  ok(!/backend unavailable/.test(String(pv.body.decision)), "P2-6 " + name + " preview message does not blame the backend");
}
// Real Woo homepage still charged on each rail
{
  const site = (u) => (new URL(u).pathname === "/" ? html(HOME) : notFound());
  for (const rail of RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors);
    ok(res.statusCode === 200 && settled, "real Woo homepage on " + rail + " still settles (got " + res.statusCode + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.body.would_charge === true, "real Woo homepage preview would_charge true");
  // Shopify answers still count when homepage is a challenge (previous Shopify billing)
  const chal = (u) => (new URL(u).pathname === "/" ? badHomes.cloudflareChallenge() : notFound());
  const r = await callRail("tempo", "mudwtr.com", chal, shopifyOk);
  ok(r.res.statusCode === 200 && r.settled && r.res.body.agentic_health.status === "unavailable" && r.res.body.partial === true, "Shopify answers with challenge homepage: charged, checklist unavailable, partial true");
}
ok(classifyHomepage({ ok: true, http_status: 200, html: HOME }).real === true, "classifier accepts a real store homepage");
ok(storeReached(wooErrors, { reachable: false }) === false, "shared predicate: errors + unreachable homepage is not real");

// ---- P2-1 partial flag ----
{
  const site = (u, init) => {
    if (new URL(u).pathname === "/") return html(HOME);
    return new Promise((_, rej) => init.signal && init.signal.addEventListener("abort", () => rej(Object.assign(new Error("timeout"), { name: "TimeoutError" }))));
  };
  const { res, settled } = await callRail("eip155:8453", "shop.example", site, wooErrors);
  const h = res.body && res.body.agentic_health;
  ok(res.statusCode === 200 && settled && h && h.partial === true && res.body.partial === true, "partial report is flagged partial:true (status " + res.statusCode + ")");
}

// ---- P2-3 cross-domain redirects ----
{
  const site = (u) => {
    const url = new URL(u);
    if (url.hostname === "shop.example" && url.pathname === "/") return new Response("", { status: 301, headers: { location: "https://other.example/" } });
    if (url.hostname === "other.example") return html(HOME);
    return notFound();
  };
  for (const rail of ["eip155:8453", "tempo"]) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors);
    ok(res.statusCode === 424 && !settled, "P2-3 homepage redirect to another domain is not audited on " + rail + " (got " + res.statusCode + ")");
  }
  const www = (u) => {
    const url = new URL(u);
    if (url.hostname === "shop.example" && url.pathname === "/") return new Response("", { status: 301, headers: { location: "https://www.shop.example/" } });
    if (url.pathname === "/") return html(HOME);
    return notFound();
  };
  const r = await callRail("eip155:8453", "shop.example", www, wooErrors);
  ok(r.res.statusCode === 200 && r.settled, "apex -> www redirect still counts as the same store (got " + r.res.statusCode + ")");
  const down = (u) => {
    const url = new URL(u);
    if (url.pathname === "/" && url.protocol === "https:" && !u.includes("downgraded")) return new Response("", { status: 301, headers: { location: "http://shop.example/downgraded" } });
    return html(HOME);
  };
  const rd = await callRail("eip155:8453", "shop.example", down, wooErrors);
  ok(rd.res.statusCode === 424 && !rd.settled, "https -> http homepage redirect is refused (got " + rd.res.statusCode + ")");
}

// ---- P2-6 store API permalink on another domain ----
{
  const noLinks = '<!doctype html><html><head><meta name="generator" content="WooCommerce 11.4.1"></head><body><h1>Oak Shop handmade stools</h1></body></html>';
  const site = (u) => {
    const url = new URL(u);
    if (url.pathname === "/") return html(noLinks);
    if (url.pathname.startsWith("/wp-json/wc/store/v1/products")) return new Response(JSON.stringify([{ permalink: "https://unrelated.example/product/x/" }]), { status: 200, headers: { "content-type": "application/json" } });
    return notFound();
  };
  const { calls, f } = makeFetch(site, wooErrors);
  const h = await runAgenticHealth("shop.example", { fetch: f, lookup: publicLookup });
  ok(h.reachable && h.report.woocommerce_detected !== true || h.reachable, "store api run completed");
  ok(!calls.some((u) => u.includes("unrelated.example")), "Store API permalink on another domain is not fetched");
  ok(h.report && h.report.sampled_product_url !== "https://unrelated.example/product/x/", "foreign Store API permalink is not used as the sampled product");
}
{
  const site = (u) => (new URL(u).pathname === "/" ? html(HOME) : notFound());
  const { res } = await callRail("eip155:8453", "shop.example", site, "down");
  ok(res.statusCode === 200 && res.body.shopify_agent_endpoint === "unavailable", "backend outage is reported as shopify_agent_endpoint unavailable (got " + (res.body && res.body.shopify_agent_endpoint) + ")");
  const r2 = await callRail("eip155:8453", "shop.example", site, wooErrors);
  ok(r2.res.body.shopify_agent_endpoint === "not_available", "backend answered with errors: shopify_agent_endpoint not_available");
}
ok(!isValidStoreDomain("shop..example") && !isValidStoreDomain("a".repeat(250) + ".com") && !isValidStoreDomain("-shop.example") && isValidStoreDomain("shop.example") && isValidStoreDomain("mudwtr.com"), "domain validation rejects empty labels, >253 chars, leading hyphen");
{
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=shop..example", headers: {}, query: { domain: "shop..example" } }, res, { fetch: async () => { throw new Error("no"); }, env: { ...process.env } });
  ok(res.statusCode === 400, "paid route rejects shop..example with 400 (got " + res.statusCode + ")");
  const pv = mkRes();
  await preview({ method: "GET", url: "/x?domain=shop..example", headers: { "x-forwarded-for": "bad" + Math.random() }, query: { domain: "shop..example" } }, pv, { fetch: async () => { throw new Error("no"); } });
  ok(pv.statusCode === 400, "preview rejects shop..example with 400 (got " + pv.statusCode + ")");
}

// ---- P1-2 DNS pinning ----
{
  const r = await new Promise((resolve) => pinnedLookup("8.8.8.8")("rebind.example", {}, (e, address, family) => resolve({ address, family })));
  ok(r.address === "8.8.8.8" && r.family === 4, "pinned lookup always answers with the validated address");
  const all = await new Promise((resolve) => pinnedLookup("8.8.8.8")("rebind.example", { all: true }, (e, addrs) => resolve(addrs)));
  ok(Array.isArray(all) && all.length === 1 && all[0].address === "8.8.8.8", "pinned lookup supports { all: true }");

  let n = 0;
  const rebindLookup = async () => { n += 1; return n === 1 ? [{ address: "8.8.8.8", family: 4 }] : [{ address: "127.0.0.1", family: 4 }]; };
  const seen = [];
  const fakeReq = (proto) => function (options, cb) {
    const req = new EventEmitter();
    req.end = () => {
      const done = (addr) => { seen.push({ proto, host: options.hostname, servername: options.servername, addr }); req.emit("error", Object.assign(new Error("stop-test"), { code: "ESTOP" })); };
      if (typeof options.lookup === "function") options.lookup(options.hostname, {}, (e, addr) => done(addr));
      else done("NO_PINNED_LOOKUP");
    };
    req.destroy = () => {};
    return req;
  };
  const origHttps = https.request, origHttp = http.request;
  https.request = fakeReq("https");
  http.request = fakeReq("http");
  try {
    const home = await fetchPublicHtml("https://rebind.example/", { lookup: rebindLookup, sameSiteOnly: true });
    ok(seen.length === 1 && seen[0].addr === "8.8.8.8" && seen[0].host === "rebind.example" && seen[0].servername === "rebind.example",
      "rebinding: homepage connection uses the validated public IP, keeps hostname for SNI (seen " + JSON.stringify(seen) + ", result " + (home && home.error) + ")");
    ok(n === 1, "rebinding: DNS was resolved once for the homepage (lookups " + n + ")");
    seen.length = 0; n = 0;
    const doc = await fetchStoreDoc("https://rebind.example", "/llms.txt", { lookup: rebindLookup });
    ok(seen.length === 1 && seen[0].addr === "8.8.8.8" && n === 1, "rebinding: document connection uses the validated public IP (seen " + JSON.stringify(seen) + ", lookups " + n + ", doc " + (doc && doc.error) + ")");
  } finally {
    https.request = origHttps;
    http.request = origHttp;
  }

  // private IP from DNS
  const priv = async () => [{ address: "10.0.0.5", family: 4 }];
  for (const rail of ["eip155:8453", "tempo"]) {
    globalThis.__pr138Tempo = [];
    const { calls, f } = makeFetch((u) => html(HOME), wooErrors);
    const res = mkRes();
    const headers = rail === "tempo" ? { authorization: "Payment mock-credential" } : { "payment-signature": payHeader(rail) };
    await storeCheck({ method: "GET", url: "/x?domain=shop.example", headers, query: { domain: "shop.example" } }, res, { fetch: f, env: { ...process.env }, lookup: priv });
    const settled = rail === "tempo" ? globalThis.__pr138Tempo.length > 0 : calls.some((u) => u.endsWith("/settle"));
    ok(res.statusCode === 424 && !settled && !calls.some((u) => u.startsWith("https://shop.example") || u.startsWith("https://www.shop.example")), "private DNS answer blocked on " + rail + " (got " + res.statusCode + ")");
  }
  // redirect to a host that resolves to a private IP, and to a literal metadata IP
  for (const target of ["https://internal.example/", "http://169.254.169.254/", "https://127.0.0.1/"]) {
    const lk = async (h) => [{ address: h === "internal.example" ? "192.168.1.10" : "8.8.8.8", family: 4 }];
    const site = (u) => {
      const url = new URL(u);
      if (url.hostname === "shop.example" && url.pathname === "/") return new Response("", { status: 302, headers: { location: target } });
      return html(HOME);
    };
    const { calls, f } = makeFetch(site, wooErrors);
    const res = mkRes();
    await storeCheck({ method: "GET", url: "/x?domain=shop.example", headers: { "payment-signature": payHeader() }, query: { domain: "shop.example" } }, res, { fetch: f, env: { ...process.env }, lookup: lk });
    const fetchedTarget = calls.some((u) => u.startsWith(target.replace(/\/$/, "")));
    ok(res.statusCode === 424 && !calls.some((u) => u.endsWith("/settle")) && !fetchedTarget, "redirect to private target " + target + " blocked (got " + res.statusCode + ")");
  }
  const meta = await resolvePublicAddress("169.254.169.254");
  ok(meta.ok === false, "metadata IP literal is not public");
}

// ---- P2-4 deadline ----
{
  const never = () => new Promise(() => {});
  const site = (u, init) => new Promise((_, rej) => init.signal && init.signal.addEventListener("abort", () => rej(Object.assign(new Error("timeout"), { name: "TimeoutError" }))));
  const t0 = Date.now();
  const { res, settled } = await callRail("eip155:8453", "shop.example", site, "hang", { lookup: never, auditDeadlineMs: 300 });
  const dt = Date.now() - t0;
  ok(dt < 3000 && res.statusCode >= 424 && !settled, "deadline: hanging DNS and backend end within the overall deadline (" + dt + " ms, status " + res.statusCode + ")");
  const t1 = Date.now();
  const slow = (u, init) => new Promise((resolve, rej) => { const t = setTimeout(() => resolve(new URL(u).pathname === "/" ? html(HOME) : notFound()), 250); init.signal && init.signal.addEventListener("abort", () => { clearTimeout(t); rej(Object.assign(new Error("timeout"), { name: "TimeoutError" })); }); });
  const r2 = await callRail("tempo", "shop.example", slow, wooErrors, { auditDeadlineMs: 400 });
  const dt2 = Date.now() - t1;
  ok(dt2 < 2500, "deadline: slow multi-stage audit ends within the overall deadline (" + dt2 + " ms, status " + r2.res.statusCode + ")");
  const t2 = Date.now();
  const pv = await callPreview("shop.example", site, "hang", { lookup: never, auditDeadlineMs: 300 });
  ok(Date.now() - t2 < 3000 && pv.body.would_charge === false, "deadline: preview ends within the overall deadline and would_charge false");
}

// ---- P2-5 bounded streaming ----
{
  let pulled = 0;
  const big = () => new Response(new ReadableStream({
    pull(c) { pulled += 1; if (pulled > 200) { c.close(); return; } c.enqueue(new Uint8Array(64 * 1024).fill(120)); },
  }), { status: 200, headers: { "content-type": "text/plain" } });
  const doc = await fetchStoreDoc("https://shop.example", "/llms.txt", { fetch: async () => big(), lookup: publicLookup });
  ok(doc.text.length <= 1024 * 1024 && pulled < 40, "document body stops streaming at 1 MiB (pulled " + pulled + " chunks, kept " + doc.text.length + ")");
}

// ---- QA round 3: ALLOW rule (positive store evidence), default-deny ----
// Every row: homepage readable but with NO positive store evidence -> 424,
// charged:false, no settle on Base, BSC, Celo and Tempo, and preview would_charge:false.
const QA_RAILS = ["eip155:8453", "eip155:56", "eip155:42220", "tempo"];
const QA_ENV = { X402_CELO_API_KEY: "mock-celo-key" };
const lorem = "lorem ipsum dolor sit amet consectetur adipiscing elit ".repeat(70);
const page = (title, body) => `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;
const BLOG = page("Jane's Blog", [
  "<h1>Jane's personal blog</h1><p>Notes about gardening and hiking.</p>",
  '<img src="/me.jpg" alt="Jane">',
  '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Jane\'s Blog"}</script>',
  '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Jane\'s Blog"}</script>',
  '<a href="/privacy/">Privacy</a> <a href="/terms/">Terms</a> <a href="/about/">About</a>',
  "<p>We accept PayPal and Visa for the yearly meetup donation.</p>",
].join("\n"));
const NON_STORE_HOMES = {
  parked_registrar: () => html(page("Domain", "<p>This domain is currently parked by the registrar.</p>")),
  coming_soon: () => html(page("Domain", "<p>This domain has been registered. Website coming soon.</p>")),
  parked_de: () => html(page("Domain", "<p>Diese Domain ist geparkt.</p>")),
  parked_es: () => html(page("Domain", "<p>Este dominio está aparcado.</p>")),
  parked_fr: () => html(page("Domain", "<p>Ce domaine est parqué.</p>")),
  parked_ru: () => html(page("Domain", "<p>Этот домен припаркован.</p>")),
  maintenance_de: () => html(page("Domain", "<p>Wir sind bald zurück. Die Seite wird gewartet.</p>")),
  maintenance_es: () => html(page("Domain", "<p>Estamos en mantenimiento.</p>")),
  parked_lorem: () => html(page("Domain", "<p>This domain is parked.</p><p>" + lorem + "</p>")),
  js_shell: () => html('<div id="root"></div><img src="/logo.png" alt=""><script src="/app.js"></script>'),
  nginx_default: () => html(page("Welcome to nginx!", "<p>Welcome to nginx! If you see this page, the nginx web server is successfully installed and working.</p>")),
  apache_default: () => html(page("Apache2 Default Page", "<p>It works! This is the default web page for this server. The web server software is running but no content has been added, yet.</p>")),
  account_suspended: () => html(page("Account Suspended", "<p>This Account has been suspended. Contact your hosting provider.</p>")),
  personal_blog: () => html(BLOG),
};
for (const [name, home] of Object.entries(NON_STORE_HOMES)) {
  // These readable pages are not stopped by the earlier homepage phrase checks:
  // only the absence of positive store evidence prevents the charge.
  const body = await home().text();
  ok(classifyHomepage({ ok: true, http_status: 200, html: body }).real === true, "QA3 " + name + ": readable page reaches the allow rule");
  const site = (u) => (new URL(u).pathname === "/" ? home() : notFound());
  for (const rail of QA_RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors, { env: { ...process.env, ...QA_ENV } });
    ok(res.statusCode === 424 && res.body && res.body.charged === false && !settled, "QA3 " + name + " on " + rail + ": 424, no settle (got " + res.statusCode + ", settled " + settled + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.body.would_charge === false, "QA3 " + name + " preview: would_charge false");
}
// soft-404: every URL returns the same non-store page (the personal blog)
{
  const site = () => html(BLOG);
  for (const rail of QA_RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors, { env: { ...process.env, ...QA_ENV } });
    ok(res.statusCode === 424 && !settled, "QA3 soft-404 blog on every URL, " + rail + ": 424, no settle (got " + res.statusCode + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.body.would_charge === false, "QA3 soft-404 preview: would_charge false");
}
// Generic JSON documents and unrelated mentions do not count as store evidence.
{
  const home = page("Jane's Blog", '<h1>Jane writes about her travels</h1><p>I once read about a shop at friend.myshopify.com.</p><a href="/product/travel-notes/">Travel notes</a>');
  const site = (u) => {
    const path = new URL(u).pathname;
    if (path === "/" || path === "/product/travel-notes/") return html(home);
    return new Response(JSON.stringify({ version: "1.0", services: { status: "ok" } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  for (const rail of QA_RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors, { env: { ...process.env, ...QA_ENV } });
    ok(res.statusCode === 424 && res.body?.charged === false && !settled, "QA3 generic JSON and blog on " + rail + ": 424, no settle (got " + res.statusCode + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.body?.would_charge === false, "QA3 generic JSON and blog preview: would_charge false");
}

// Positive rows: charge stays on for stores with real evidence (all rails incl. Celo)
const POSITIVE_HOMES = {
  real_woo_homepage: () => html(HOME),
  shopify_homepage: () => html('<!doctype html><html><head><link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/0123/theme.css"><script>window.Shopify = { theme: "Dawn" };</script><title>Leaf Tea</title></head><body><h1>Leaf Tea shop</h1></body></html>'),
  custom_product_jsonld: () => html('<!doctype html><html><head><title>Oak Shop</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Oak stool","offers":{"@type":"Offer","price":"160.00","priceCurrency":"USD"}}</script></head><body><h1>Oak Shop handmade stools</h1></body></html>'),
  custom_onlinestore_jsonld: () => html('<!doctype html><html><head><title>Oak Shop</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"OnlineStore","name":"Oak Shop"}</script></head><body><h1>Oak Shop</h1><p>Handmade oak furniture, shipped worldwide.</p><a href="/shop/">Shop all stools</a> <a href="/privacy/">Privacy</a> <a href="/terms/">Terms</a></body></html>'),
  custom_plain_home_product_page: () => html('<!doctype html><html><head><title>Oak Shop</title></head><body><h1>Oak Shop handmade stools</h1><a href="/cart/">Cart</a><a href="/product/oak-stool/">Oak stool</a></body></html>'),
};
for (const [name, home] of Object.entries(POSITIVE_HOMES)) {
  const site = (u) => {
    const path = new URL(u).pathname;
    if (path === "/") return home();
    if (path.startsWith("/product/oak-stool")) return html('<!doctype html><html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Oak stool","offers":{"@type":"Offer","price":"160.00","priceCurrency":"USD"}}</script></head><body class="single-product"><h1>Oak stool</h1></body></html>');
    return notFound();
  };
  for (const rail of QA_RAILS) {
    const { res, settled } = await callRail(rail, "shop.example", site, wooErrors, { env: { ...process.env, ...QA_ENV } });
    ok(res.statusCode === 200 && settled, "QA3 positive " + name + " on " + rail + ": 200, one settle (got " + res.statusCode + ", settled " + settled + ")");
  }
  const pv = await callPreview("shop.example", site, wooErrors);
  ok(pv.body.would_charge === true, "QA3 positive " + name + " preview: would_charge true");
}
// Shopify backend answers still charge when the homepage is unreachable (all rails)
{
  const site = (u) => (new URL(u).pathname === "/" ? badHomes.cloudflareChallenge() : notFound());
  for (const rail of QA_RAILS) {
    const { res, settled } = await callRail(rail, "mudwtr.com", site, shopifyOk, { env: { ...process.env, ...QA_ENV } });
    ok(res.statusCode === 200 && settled, "QA3 Shopify backend answers with challenge homepage on " + rail + ": charged (got " + res.statusCode + ")");
  }
}

console.log("\n" + passes + " passed, " + fails + " failed");
clearInterval(keepAlive);
process.exit(fails ? 1 : 0);
