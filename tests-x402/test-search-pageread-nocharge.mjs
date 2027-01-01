// Offline regression tests: every upstream and facilitator request is mocked.
import "./fixtures/legacy-settlement-proof.mjs";
import { writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.BRAVE_SEARCH_API_KEY;
globalThis.fetch = async (url) => { throw new Error("unexpected real network call: " + url); };

const { webSearchTool } = await load("api/_lib/x402tools/web-search.mjs");
const { pageReadTool } = await load("api/_lib/x402tools/page-read.mjs");
const { webPageMarkdownTool } = await load("api/_lib/x402tools/web-page-markdown.mjs");
const { servePaid } = await load("api/_lib/x402-paid.mjs");

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const lookup = async (h) => {
  if (h === "private.example") return [{ address: "10.0.0.1", family: 4 }];
  if (h === "missing.example") throw new Error("ENOTFOUND");
  if (h === "slowdns.example") return new Promise(() => {});
  return [{ address: "93.184.216.34", family: 4 }];
};
const mkRes = () => ({
  code: 0, h: {}, body: null,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
  end() { return this; },
  setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
});
let nonce = 1;
function header(tool) {
  const accepted = { scheme: "exact", network: "eip155:8453", amount: String(tool.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO };
  const authorization = { from: "0xabc", to: PAYTO, value: accepted.amount, nonce: "0x" + (nonce++).toString(16).padStart(64, "0") };
  return Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization } })).toString("base64");
}
const timeout = () => { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; };
const broken = () => new Response(new ReadableStream({ start(c) { const e = new Error("body timeout"); e.name = "TimeoutError"; c.error(e); } }), { status: 200, headers: { "content-type": "text/html" } });
const goodPage = "<html lang='en'><head><title>Article</title></head><body><article><h1>Article</h1><p>" + "Useful content about payment protocols. ".repeat(15) + "</p></article></body></html>".replaceAll("'", '"');
const cf = "<html><head><title>Just a moment...</title></head><body><h1>Just a moment...</h1><p>Checking your browser before accessing the site.</p></body></html>";
const ddg = '<div class="result__body"><a class="result__a" href="https://example.org/a">Example result</a><a class="result__snippet">A useful snippet</a></div>';
const brave = { web: { results: [{ title: "Example result", url: "https://example.org/a", description: "A useful snippet" }] } };

const rows = [];
async function check(tool, name, upstream, opts = {}) {
  const expectCharge = !!opts.charge;
  if (opts.brave !== undefined) process.env.BRAVE_SEARCH_API_KEY = "mock-brave-key";
  else delete process.env.BRAVE_SEARCH_API_KEY;
  const res = mkRes();
  const events = [];
  const unknown = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/verify")) { events.push("verify"); return json({ isValid: true, payer: "0xpayer" }); }
    if (u.endsWith("/settle")) { events.push("settle"); return json({ success: true, transaction: "0x" + "1".repeat(64), network: "eip155:8453", payer: "0xpayer" }); }
    if (u.includes("posthog")) return json({});
    if (u.includes("api.search.brave.com")) {
      events.push("brave");
      if (typeof opts.brave === "function") return opts.brave();
      return json(opts.brave);
    }
    if (u.endsWith("/robots.txt")) {
      events.push("robots");
      return opts.robots ? opts.robots() : new Response("", { status: 404 });
    }
    if (u.includes("html.duckduckgo.com") || new URL(u).hostname.endsWith("example") || u.includes("127.0.0.1") || u.includes("localhost")) {
      events.push("upstream");
      if (opts.redirect && u === query.url) return new Response(null, { status: 302, headers: { location: opts.redirect } });
      return upstream(u, init);
    }
    unknown.push(new URL(u).origin + new URL(u).pathname);
    throw new Error("unexpected mocked request");
  };
  const query = opts.query ?? tool.exampleQuery;
  let error = null;
  try {
    await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), headers: { "payment-signature": header(tool) }, query }, res, { fetch: fetchMock, lookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  } catch (e) { error = String(e && e.message || e); }
  delete process.env.BRAVE_SEARCH_API_KEY;
  const settlements = events.filter(e => e === "settle").length;
  const b = res.body || {};
  const content = tool.slug === "web-search" ? b.results : tool.slug === "page-read" ? b.text : b.markdown;
  const row = {
    route: tool.slug, name, expected: expectCharge ? "charge" : "no charge",
    status: res.code, settlements, charged: b.charged ?? null,
    error: b.error ?? error,
    delivered: res.code === 200,
    contentLength: content === undefined ? null : content.length,
    flags: b.flags ? { bot_wall: b.flags.bot_wall, paywall: b.flags.paywall, js: b.flags.js_required_suspected, robots: b.flags.robots_txt } : undefined,
    backend: b.backend,
    events: events.join(">"),
    unknown: unknown.length ? unknown : undefined,
  };
  row.pass = !error && (expectCharge
    ? res.code === 200 && settlements === 1 && events.lastIndexOf("upstream") < events.indexOf("settle")
    : settlements === 0 && ((res.code >= 400 && b.charged === false) || (res.code === 402 && b.param_check && !events.includes("settle"))));
  rows.push(row);
  console.log((row.pass ? "PASS" : "FAIL") + " | " + tool.slug + " | " + name + " | HTTP " + res.code + " | settle=" + settlements + " | " + (row.error || (row.contentLength !== null ? "content length=" + row.contentLength : "")) + (row.unknown ? " | unknown=" + row.unknown : ""));
}

const S = webSearchTool;
await check(S, "Brave success", async () => html(ddg), {brave, charge:true});
await check(S, "DuckDuckGo success", async () => html(ddg), {charge:true});
await check(S, "Brave error then DuckDuckGo success", async () => html(ddg), {brave: async()=>json({},429), charge:true});
await check(S, "missing query", async () => html(ddg), {query:{}});
await check(S, "blank query", async () => html(ddg), {query:{q:"   "}});
await check(S, "Brave and DuckDuckGo HTTP 500", async()=>html("error",500), {brave:async()=>json({},500)});
await check(S, "timeouts", async()=>timeout(), {brave:async()=>timeout()});
await check(S, "network errors", async()=>{throw new Error("connect ECONNREFUSED");});
await check(S, "DuckDuckGo empty body", async()=>html(""));
await check(S, "invalid JSON and failed fallback", async()=>html("error",503), {brave:async()=>new Response("not json",{status:200})});
await check(S, "DuckDuckGo redirect to /blocked", async()=>{const r=html(ddg);Object.defineProperty(r,"url",{value:"https://html.duckduckgo.com/blocked"});return r;});
await check(S, "Brave zero results with successful fallback", async()=>html(ddg), {brave:{web:{results:[]}},charge:true});
await check(S, "Brave zero results and empty fallback", async()=>html("<html><body>No results found.</body></html>"), {brave:{web:{results:[]}}});
await check(S, "Brave HTTP 200 error object with successful fallback", async()=>html(ddg), {brave:{error:"unexpected"},charge:true});
await check(S, "Brave HTTP 200 error object and empty fallback", async()=>html("<html><body>No results found.</body></html>"), {brave:{error:"unexpected"}});
await check(S, "Brave results without usable URLs with successful fallback", async()=>html(ddg), {brave:{web:{results:[{title:"x",url:"invalid"}]}},charge:true});
await check(S, "Brave results without usable URLs and empty fallback", async()=>html("<html><body>No results found.</body></html>"), {brave:{web:{results:[{title:"x",url:"invalid"}]}}});
await check(S, "DuckDuckGo no results", async()=>html("<html><body>No results found.</body></html>"));
await check(S, "DuckDuckGo HTTP 200 challenge", async()=>html('<html><body><div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too. Please complete the following challenge.</div></body></html>'));
await check(S, "DuckDuckGo HTTP 202 challenge", async()=>html('<html><body>Please complete the following challenge.</body></html>',202));

for (const T of [pageReadTool, webPageMarkdownTool]) {
 const q = (url= "https://site.example/article") => ({url});
 const c = (name, upstream, opts={}) => check(T,name,upstream,{query:q(),...opts});
 await c("successful page",async()=>html(goodPage),{charge:true});
 await c("successful plain text",async()=>new Response("A plain text document with useful content.",{headers:{"content-type":"text/plain"}}),{charge:true});
 await c("missing URL",async()=>html(goodPage),{query:{}});
 for (const url of ["not-a-url","file:///etc/passwd","http://127.0.0.1/","http://localhost/","http://[::1]/","https://user:pass@site.example/","https://site.example:8443/"]) {
   await c("invalid or blocked URL "+url.replace("user:pass@","credentials@"),async()=>html(goodPage),{query:q(url)});
 }
 await c("DNS resolves to private IP",async()=>html(goodPage),{query:q("https://private.example/article")});
 await c("DNS failure",async()=>html(goodPage),{query:q("https://missing.example/article")});
 await c("redirect to private IP",async()=>html(goodPage),{redirect:"http://127.0.0.1/private"});
 await c("redirect loop",async()=>new Response(null,{status:302,headers:{location:"https://site.example/article"}}));
 await c("robots.txt disallows",async()=>html(goodPage),{robots:async()=>new Response("User-agent: *\nDisallow: /",{status:200}),charge:T.slug==="web-page-markdown"});
 for (const status of [403,404,429,500,503]) await c("upstream HTTP "+status,async()=>html("upstream error",status));
 await c("timeout",async()=>timeout());
 await c("network error",async()=>{throw new Error("connect ECONNREFUSED");});
 await c("body read timeout",async()=>broken());
 await c("unsupported PDF",async()=>new Response("%PDF",{status:200,headers:{"content-type":"application/pdf"}}));
 await c("HTTP 200 Cloudflare challenge",async()=>html(cf));
 await c("HTTP 200 CAPTCHA",async()=>html("<html><body><p>Please verify you are human.</p></body></html>"));
 await c("HTTP 200 generic access denied",async()=>html("<html><body><h1>Access denied</h1><p>Request blocked.</p></body></html>"));
 await c("empty body",async()=>html(""));
await c("whitespace plain text",async()=>new Response([" ","\n"," "].join(""),{headers:{"content-type":"text/plain"}}));
 await c("empty HTTP 204",async()=>new Response(null,{status:204}));
 await c("small JS shell",async()=>html('<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>'));
 await c("large JS shell flagged by page-read",async()=>html('<html><body><div id="root"></div><script>'+ "x".repeat(4000) +'</script></body></html>'));
 await c("non-redirect 304",async()=>new Response(null,{status:304}));
 await c("oversized content-length",async()=>html(goodPage,200,{"content-length":"9000000"}),{charge:T.slug==="web-page-markdown"});
 await c("robots timeout then successful page",async()=>html(goodPage),{robots:async()=>timeout(),charge:true});
}
await check(webPageMarkdownTool,"invalid max_chars",async()=>html(goodPage),{query:{url:"https://site.example/article",max_chars:"1"}});

await check(pageReadTool,"DNS timeout",async()=>html(goodPage),{query:{url:"https://slowdns.example/article"}});
await check(webSearchTool,"Brave empty and DuckDuckGo empty",async()=>html("<html><body>No results found.</body></html>"),{brave:{web:{results:[]}}});
for (const T of [pageReadTool, webPageMarkdownTool]) {
 await check(T,"short legitimate page",async()=>html("<html><head><title>Hi</title></head><body><p>Hello world</p></body></html>"),{query:{url:"https://site.example/article"},charge:true});
 await check(T,"legitimate article about access denied",async()=>html("<html><body><p>This guide explains why a website may display an access denied message and how to resolve it.</p></body></html>"),{query:{url:"https://site.example/article"},charge:true});
 await check(T,"JSON result",async()=>json({message:"ok"}),{query:{url:"https://site.example/article"},charge:true});
}

// ---- QA #168 vectors (1 Jan 2027): HTTP 200 pages that are not a real result ----
const plain = (t) => new Response(t, { status: 200, headers: { "content-type": "text/plain" } });
const jsonCt = (t) => new Response(t, { status: 200, headers: { "content-type": "application/json" } });
const pad = "<nav>Home About Contact</nav><footer>Copyright 2026 Example Ltd. Privacy Terms</footer>";
const vectors = [
  ["QA access denied served as 200 (Akamai style)", async () => html("<html><head><title>Access Denied</title></head><body><h1>Access Denied</h1><p>You don't have permission to access /article on this server.</p><p>Reference #18.abcd.1234.5678.9abc</p>" + pad + "</body></html>")],
  ["QA longer access denied served as 200", async () => html("<html><head><title>Access Denied</title></head><body><h1>Access Denied</h1><p>You don't have permission to access /article on this server.</p><p>" + "Reference details and support instructions for this request. ".repeat(30) + "</p></body></html>")],
  ["QA Cloudflare challenge with Unicode ellipsis", async () => html("<html><head><title>Just a moment\u2026</title></head><body><h1>Just a moment\u2026</h1><p>Checking your browser before accessing the site.</p></body></html>")],
  ["QA login wall", async () => html("<html><head><title>Sign in</title></head><body><h1>Sign in</h1><p>Please log in to view this page.</p></body></html>")],
  ["QA cookie wall", async () => html("<html><body><h1>Cookies</h1><p>You must accept cookies to continue reading this page.</p></body></html>")],
  ["QA soft 404", async () => html("<html><head><title>404 - Page not found</title></head><body><h1>404 - Page not found</h1><p>Sorry, the page you are looking for does not exist.</p></body></html>")],
  ["QA parked domain", async () => html("<html><head><title>example.com</title></head><body><h1>This domain is for sale.</h1></body></html>")],
  ["QA JS shell: enable JavaScript (noscript)", async () => html('<html><body><noscript>Please enable JavaScript to continue.</noscript><div id="root"></div><script src="/a.js"><\/script></body></html>')],
  ["QA JS shell: enable JavaScript (visible)", async () => html('<html><body><p>Please enable JavaScript to continue.</p><div id="root"></div><script src="/a.js"><\/script></body></html>')],
  ["QA JS shell: Loading... with scripts", async () => html('<html><body><div id="root">Loading...</div><script src="/a.js"><\/script></body></html>')],
  ["QA zero-width characters only", async () => html("<html><body><p>\u200b\u200c\u200d\ufeff</p></body></html>")],
  ["QA punctuation only", async () => html("<html><body><p>... --- !!!</p></body></html>")],
  ["QA JSON error object", async () => jsonCt('{"error":"Forbidden"}')],
  ["QA JSON empty object", async () => jsonCt("{}")],
  ["QA JSON null", async () => jsonCt("null")],
  ["QA JSON empty array", async () => jsonCt("[]")],
  ["QA plain text Internal Server Error", async () => plain("Internal Server Error")],
  ["QA plain text Cloudflare challenge", async () => plain("Just a moment... Checking your browser.")],
  ["QA plain text Cloudflare challenge with Unicode ellipsis", async () => plain("Just a moment\u2026 Checking your browser before accessing the site.")],
];
const controls = [
  ["control: long article titled CAPTCHA explained", async () => html("<html><head><title>CAPTCHA explained</title></head><body><article><h1>CAPTCHA explained</h1><p>" + "A CAPTCHA is a challenge used to tell humans and bots apart. ".repeat(20) + "</p></article></body></html>")],
  ["control: short article titled CAPTCHA explained", async () => html("<html><head><title>CAPTCHA explained</title></head><body><article><h1>CAPTCHA explained</h1><p>A CAPTCHA is a challenge used to tell humans and bots apart.</p></article></body></html>")],
  ["control: furniture page with reCAPTCHA contact script", async () => html('<html><head><title>Oak tables</title></head><body><h1>Oak tables</h1><p>Handmade oak tables from our workshop.</p><form><script src="https://www.google.com/recaptcha/api.js"><\/script><div class="g-recaptcha"></div></form></body></html>')],
  ["control: article with cookie consent banner", async () => html('<html><head><title>Article</title></head><body><div id="cookie-banner"><p>We use cookies. Accept cookies to continue.</p></div><article><h1>Article</h1><p>' + "Useful content about payment protocols. ".repeat(15) + "</p></article></body></html>")],
  ["control: long article about login walls", async () => html("<html><head><title>How to sign in</title></head><body><article><h1>How to sign in</h1><p>" + "Please log in to view this page is a message some sites show. ".repeat(25) + "</p></article></body></html>")],
  ["control: example.com", async () => html('<html><head><title>Example Domain</title></head><body><h1>Example Domain</h1><p>This domain is for use in illustrative examples in documents. You may use this domain in literature without prior coordination or asking for permission.</p><p><a href="https://www.iana.org/domains/example">More information...</a></p></body></html>')],
];
for (const T of [pageReadTool, webPageMarkdownTool]) {
  for (const [name, up] of vectors) await check(T, name, up, { query: { url: "https://site.example/article" } });
  for (const [name, up] of controls) await check(T, name, up, { query: { url: "https://site.example/article" }, charge: true });
}


// ---- Overall request deadline (QA P2-2): refuse to settle when too little time remains ----
for (const [T, up] of [[pageReadTool, async () => html(goodPage)], [webPageMarkdownTool, async () => html(goodPage)], [webSearchTool, async () => html(ddg)]]) {
  for (const [label, ago, expectCharge] of [["deadline nearly spent before settle", 26000, false], ["deadline has room", 1000, true]]) {
    const res = mkRes(); const events = [];
    const fetchMock = async (url) => {
      const u = String(url);
      if (u.endsWith("/verify")) { events.push("verify"); return json({ isValid: true, payer: "0xpayer" }); }
      if (u.endsWith("/settle")) { events.push("settle"); return json({ success: true, transaction: "0x" + "1".repeat(64), network: "eip155:8453", payer: "0xpayer" }); }
      if (u.includes("posthog")) return json({});
      if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
      events.push("upstream"); return up();
    };
    const query = T.exampleQuery;
    await servePaid(T, { method: "GET", url: T.path + "?" + new URLSearchParams(query), headers: { "payment-signature": header(T) }, query }, res, { fetch: fetchMock, lookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, requestStartedAt: Date.now() - ago });
    const settlements = events.filter((e) => e === "settle").length;
    const b = res.body || {};
    const pass = expectCharge ? res.code === 200 && settlements === 1 : res.code === 504 && settlements === 0 && b.charged === false;
    rows.push({ route: T.slug, name: label, pass });
    console.log((pass ? "PASS" : "FAIL") + " | " + T.slug + " | " + label + " | HTTP " + res.code + " | settle=" + settlements + " | " + (b.error || ""));
  }
}

if (process.env.RESULT_JSON) writeFileSync(process.env.RESULT_JSON,JSON.stringify(rows,null,2));
const failed=rows.filter(r=>!r.pass).length;
console.log("Total "+rows.length+", pass "+(rows.length-failed)+", fail "+failed);
process.exit(failed ? 1 : 0);
