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


// ---- QA #168 round 2 vectors (2 Jan 2027): padded walls, localized errors, false rejects ----
const wrap=(title,body)=>'<html><head><title>'+title+'</title></head><body>'+body+'</body></html>';

const lorem="Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ".repeat(12);
const links=Array.from({length:45},(_,i)=>'<div><a href="/topic'+i+'">Popular topic number '+i+' and related reading</a></div>').join("");
const nav='<nav>'+Array.from({length:45},(_,i)=>'<a href="/topic'+i+'">Popular topic number '+i+'</a>').join("")+'</nav>';
const patches={
 hidden:x=>x+'<div style="display:none">'+lorem+'</div>',
 hiddenAttr:x=>x+'<div hidden>'+lorem+'</div>',
 nav:x=>nav+x,
 divlinks:x=>links+x,
 lorem:x=>x+'<p>'+lorem+'</p>'
};
const bases={
 cf:["Just a moment...","<h1>Just a moment...</h1><p>Checking your browser before accessing the site.</p>"],
 cfBody:["site.example","<p>Checking your browser before accessing the site. Verify you are human.</p>"],
 login:["Sign in","<h1>Sign in</h1><p>Please log in to view this page.</p><form><input name=u><input type=password></form>"],
 loginBody:["Members area | Brand","<div>Please log in to view this page.</div><form><input type=password></form>"],
 access:["Access Denied","<h1>Access Denied</h1><p>You don't have permission to access /article on this server.</p><p>Reference #18.abcd</p>"],
 soft:["Page not found | Brand","<h2>Page not found</h2><p>Sorry, the page you are looking for does not exist.</p>"]
};
let r3cases=[];
const add=(group,name,page)=>r3cases.push({group,name,page});
for(const [bn,[t,b]] of Object.entries(bases)){
 add("bad",bn+" base",wrap(t,b));
 for(const [pn,f] of Object.entries(patches))add("bad",bn+" +"+pn,wrap(t,f(b)));
}

add("bad","404 title",wrap("Page not found | Brand","<p>We're sorry.</p>"));
add("bad","404 oops",wrap("Oops","<h1>Oops!</h1><p>We couldn't find what you were looking for.</p><a href='/'>Go home</a>"));
add("bad","404 oops padded",wrap("Oops","<h1>Oops!</h1><p>We couldn't find what you were looking for.</p>"+links));
add("bad","404 german",wrap("Seite nicht gefunden","<h1>Seite nicht gefunden</h1><p>Die angeforderte Seite existiert leider nicht.</p>"));
add("bad","404 spanish",wrap("Página no encontrada","<h1>Página no encontrada</h1><p>Lo sentimos, la página que buscas no existe.</p>"));
add("bad","404 french",wrap("Page introuvable","<h1>Page introuvable</h1><p>La page demandée n'existe pas.</p>"));
add("bad","parked german",wrap("site.example","<h1>Diese Domain steht zum Verkauf</h1><p>Kaufen Sie diese Domain noch heute.</p>"));
add("bad","parked spanish",wrap("site.example","<h1>Este dominio está en venta</h1><p>Compra este dominio hoy.</p>"));
add("bad","parked french",wrap("site.example","<h1>Ce nom de domaine est à vendre</h1><p>Contactez le propriétaire.</p>"));
add("bad","parked ukrainian",wrap("site.example","<h1>Цей домен продається</h1><p>Купіть цей домен сьогодні.</p>"));
add("bad","cf german",wrap("Nur einen Moment...","<h1>Nur einen Moment…</h1><p>site.example wird überprüft.</p>"));
add("bad","cf lowercase dots",wrap("","<h2>Checking the site connection is secure</h2><p>Please wait while we verify your browser.</p>"));
add("bad","cf turnstile no header",wrap("site.example","<p>Complete the verification below to continue.</p><div class='cf-turnstile'></div><script src='https://challenges.cloudflare.com/turnstile/v0/api.js'><\/script>"));
add("bad","cf verify hyphen",wrap("site.example","<h2>Verify you're a human</h2><p>Review the security of your connection before proceeding.</p>"+lorem+"<script>window._cf_chl_opt={};<\/script>"));
add("bad","captcha html",wrap("site.example","<p>Solve this task to continue reading the document.</p><iframe src='https://www.google.com/recaptcha/api2/anchor'></iframe>"));
add("bad","access long no marker",wrap("Access Denied | Brand","<h1>Access Denied</h1><p>You are not authorized to view this resource.</p><footer>"+lorem+"</footer>"));
add("bad","access long visible",wrap("Access Denied | Brand","<h1>Access Denied</h1><p>You are not authorized to view this resource.</p>"+links));
add("bad","cookie wall long",wrap("Before you continue","<h1>We value your privacy</h1><p>You must accept cookies to continue reading this page.</p>"+lorem));
add("bad","js long noscript",wrap("Brand app","<div id='root'></div><noscript>Please enable JavaScript to run this app.</noscript><script>var a=1;<\/script>"));
add("bad","error json",{type:"application/json",body:JSON.stringify({error:"Forbidden"})});
add("bad","error json timestamp",{type:"application/json",body:JSON.stringify({timestamp:"2027-01-02T00:00:00Z",status:404,error:"Not Found",path:"/article"})});
add("bad","form only contact",wrap("Contact us","<form><h1>Contact us</h1><p>Call our office at 123 456 789.</p><input></form>"));
add("bad","nav only",wrap("Brand",nav));
add("bad","aside only",wrap("Brand","<aside><p>Some sidebar text that is not delivered.</p></aside>"));

const article="This guide explains the underlying concepts and gives practical steps for developers. ".repeat(16);
add("good","product short",wrap("Blue Ceramic Mug | Shop","<h1>Blue Ceramic Mug</h1><p>A handmade ceramic mug holding 350 ml. Made in Athens from locally sourced clay.</p><p>Price: 18 EUR. Dishwasher and microwave safe. Free shipping on orders over 50 EUR.</p><form><button>Add to cart</button></form>"));
add("good","docs short",wrap("Installation | Docs","<h1>Installation</h1><p>Install the package with npm install example-sdk. Import the client and call connect to open a connection.</p><pre>npm install example-sdk</pre>"));
add("good","docs js",wrap("Installation | Docs","<h1>Installation</h1><p>The dashboard requires JavaScript to render charts. Install the package and open the local server to see the charts.</p>"));
add("good","docs login",wrap("Authentication | Docs","<h1>Authentication</h1><p>Create an API key in the dashboard. Users must sign in first, then generate a token and send it as a bearer header.</p>"));
add("good","login best practices short",wrap("Login best practices","<h1>Login best practices</h1><p>Use unique passwords, enable multifactor authentication and rate-limit repeated attempts. Store only salted password hashes.</p>"));
add("good","login best practices long",wrap("Login best practices","<h1>Login best practices</h1><p>"+article+"</p>"));
add("good","404 article short",wrap("How to fix 404 errors","<h1>How to fix 404 errors</h1><p>Check your web server logs, verify the requested URL and add redirects for moved content.</p>"));
add("good","404 article long",wrap("Understanding HTTP 404","<h1>Understanding HTTP 404</h1><p>"+article+"</p>"));
add("good","troubleshooting long",wrap("Troubleshooting | Docs","<h1>Common problems</h1><p>"+article.slice(0,10)+"</p><h1>File not found</h1><p>"+article+"</p>"));
add("good","access control short",wrap("Access control","<h1>Access control</h1><p>Role-based access control grants each user a set of permissions. Review roles regularly and remove unused accounts.</p>"));
add("good","access denied article long",wrap("Access denied errors: causes and fixes","<h1>Access denied errors: causes and fixes</h1><p>"+article+" If you see Reference # in the message, send it to support.</p>"));
add("good","parking short",wrap("Parking in Athens","<h1>Parking in Athens</h1><p>Public parking near Syntagma costs three euros per hour on weekdays. Several underground garages are open overnight.</p>"));
add("good","domain parking article long",wrap("Domain parking explained","<h1>Domain parking explained</h1><p>"+article+"</p>"));
add("good","cookie article short",wrap("Cookie policy basics","<h1>Cookie policy basics</h1><p>Browsers store small pieces of data sent by websites. First-party data remembers preferences, while third-party trackers follow visitors across sites. Most browsers let people clear this data.</p>"));
add("good","before you continue docs",wrap("Before you continue | Docs","<h1>Prerequisites</h1><p>Install Node.js 22 and create a project directory. Initialise the package manager before adding dependencies.</p>"));
add("good","security check docs long",wrap("Security checks for dependencies","<h1>Security checks for dependencies</h1><p>"+article+"</p>"));
add("good","one more step",wrap("One more step to faster builds","<h1>One more step to faster builds</h1><p>"+article+"</p>"));
add("good","403 long article",wrap("403 versus 401 status codes","<h1>403 versus 401 status codes</h1><p>"+article+"</p>"));
add("good","captcha article",wrap("CAPTCHA explained","<h1>CAPTCHA explained</h1><p>"+article+"</p>"));
add("good","cloudflare normal page",wrap("Furniture studio","<article><h1>Our studio</h1><p>"+article+"</p></article><script src='/cdn-cgi/challenge-platform/scripts/jsd/api.js'><\/script>"));
add("good","json success",{type:"application/json",body:JSON.stringify({temperature:21,city:"Athens"})});
add("good","json definition",{type:"application/json",body:JSON.stringify({title:"HTTP 403",message:"Forbidden indicates that the server understood the request but refuses to fulfill it."})});
add("good","product short with signup",wrap("Handmade notebook","<h1>Handmade notebook</h1><p>A recycled paper notebook with 120 dotted pages, linen cover and sewn binding. It measures 15 by 21 centimetres and weighs 180 grams.</p><p>Create an account to continue shopping and save your orders.</p>"));

for (const T of [pageReadTool, webPageMarkdownTool]) {
  for (const c of r3cases) {
    const formOnly = c.name === "form only contact";
    const charge = c.group === "good" || formOnly;
    const before = rows.length;
    const up = typeof c.page === "string" ? async () => html(c.page) : async () => new Response(c.page.body, { status: 200, headers: { "content-type": c.page.type } });
    await check(T, "QA r2 " + c.group + ": " + c.name, up, { query: { url: "https://site.example/article" }, charge });
    if (formOnly) {
      const row = rows[before];
      // The delivered text must contain the contact details, not be empty.
      row.pass = row.pass && row.status === 200 && row.contentLength > 0;
    }
  }
  // Only form controls: nothing readable is delivered, so 424 before settle.
  await check(T, "QA r2: form controls only, no readable text", async () => html('<html><head><title>Form</title></head><body><form><input name="a"><select><option></option></select><button></button></form></body></html>'), { query: { url: "https://site.example/article" } });
}


// ---- QA round 2 P2-3: DNS is bounded; MCP batches always return settled items ----
{
  const { assertPublicHttpUrl } = await load("api/_lib/ssrf-guard.mjs");
  const t0 = Date.now();
  let err = null;
  try { await assertPublicHttpUrl("https://slowdns.example/article", () => new Promise(() => {})); } catch (e) { err = String(e && e.message); }
  const ms = Date.now() - t0;
  const pass = (err === "dns_timeout" || err === "dns_failure") && ms >= 2500 && ms < 4500;
  rows.push({ route: "ssrf-guard", name: "hanging DNS bounded", pass });
  console.log((pass ? "PASS" : "FAIL") + " | ssrf-guard | hanging DNS bounded | " + err + " | " + ms + "ms");
  let ok = false;
  try { ok = (await assertPublicHttpUrl("https://site.example/article", lookup)) === "https://site.example/article"; } catch { ok = false; }
  rows.push({ route: "ssrf-guard", name: "normal DNS still resolves", pass: ok });
  console.log((ok ? "PASS" : "FAIL") + " | ssrf-guard | normal DNS still resolves");
}
{
  const { default: mcpHandler } = await load("api/mcp-x402.mjs");
  const { default: liteHandler } = await load("api/mcp-lite.mjs");
  const pay = (tool) => JSON.parse(Buffer.from(header(tool), "base64").toString());
  for (const [label, handler] of [["mcp", mcpHandler], ["mcp-lite", liteHandler]]) {
    for (const scenario of ["second item hangs on DNS", "started late in the request", "batch over the size cap"]) {
      const events = [];
      const fetchMock = async (url) => {
        const u = String(url);
        if (u.endsWith("/verify")) { events.push("verify"); return json({ isValid: true, payer: "0xpayer" }); }
        if (u.endsWith("/settle")) { events.push("settle"); return json({ success: true, transaction: "0x" + "1".repeat(64), network: "eip155:8453", payer: "0xpayer" }); }
        if (u.includes("posthog")) return json({});
        if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
        events.push("upstream");
        return html(goodPage);
      };
      const dnsLookup = async (h) => (h === "slowdns.example" ? new Promise(() => {}) : [{ address: "93.184.216.34", family: 4 }]);
      const call = (id, name, url, tool) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: { url }, _meta: { "x402/payment": pay(tool) } } });
      let body;
      if (scenario === "batch over the size cap") {
        body = Array.from({ length: 12 }, (_, i) => call(i + 1, "page_read", "https://site.example/article", pageReadTool));
      } else {
        body = [call(1, "page_read", "https://site.example/article", pageReadTool), call(2, label === "mcp-lite" ? "page_read" : "web_page_markdown", scenario === "second item hangs on DNS" ? "https://slowdns.example/article" : "https://site.example/article", webPageMarkdownTool)];
      }
      const res = mkRes();
      const started = scenario === "started late in the request" ? Date.now() - 13000 : Date.now();
      const t0 = Date.now();
      let error = null;
      try {
        await Promise.race([
          handler({ method: "POST", url: "/mcp", headers: { "content-type": "application/json" }, body }, res, { fetch: fetchMock, lookup: dnsLookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, requestStartedAt: started }),
          new Promise((_, rej) => setTimeout(() => rej(new Error("no response within 8 s")), 8000)),
        ]);
      } catch (e) { error = String(e && e.message || e); }
      const ms = Date.now() - t0;
      const out = Array.isArray(res.body) ? res.body : [];
      const first = out.find((x) => x && x.id === 1);
      const firstText = JSON.stringify(first || {});
      const settles = events.filter((e) => e === "settle").length;
      let pass = !error && out.length === body.length && first && !first.error && /Article/.test(firstText);
      if (scenario === "batch over the size cap") pass = pass && settles === 10 && out.filter((x) => x.error && /limited to/.test(x.error.message)).length === 2;
      if (scenario === "started late in the request") pass = pass && settles === 1 && out.some((x) => x.id === 2 && x.error && /too little time/.test(x.error.message));
      if (scenario === "second item hangs on DNS") pass = pass && settles === 1 && ms < 7500;
      rows.push({ route: label, name: "batch: " + scenario, pass });
      console.log((pass ? "PASS" : "FAIL") + " | " + label + " | batch: " + scenario + " | items=" + out.length + " | settle=" + settles + " | " + ms + "ms" + (error ? " | " + error : "") + (pass ? "" : " | " + JSON.stringify(out).slice(0, 600)));
    }
  }
}

if (process.env.RESULT_JSON) writeFileSync(process.env.RESULT_JSON,JSON.stringify(rows,null,2));
const failed=rows.filter(r=>!r.pass).length;
console.log("Total "+rows.length+", pass "+(rows.length-failed)+", fail "+failed);
process.exit(failed ? 1 : 0);
