// Deadline tests for web-search, page-read and web-page-markdown using the REAL
// Base settlement verifier and receipt path (no legacy settlement fixture).
// Offline: facilitator, Base RPC and upstream are mocked.
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
for (const k of ["SOS_SUPABASE_URL", "SOS_SUPABASE_KEY", "SOS_DB_KEY", "KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) delete process.env[k];
delete process.env.VERCEL_ENV;
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAYER = "0x" + "3".repeat(40);
const RELAYER = "0x" + "9".repeat(40);
const TX = "0x" + "a".repeat(64);
const TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.BRAVE_SEARCH_API_KEY;
globalThis.fetch = async (url) => { throw new Error("unexpected real network call: " + url); };

const { webSearchTool } = await load("api/_lib/x402tools/web-search.mjs");
const { pageReadTool } = await load("api/_lib/x402tools/page-read.mjs");
const { webPageMarkdownTool } = await load("api/_lib/x402tools/web-page-markdown.mjs");
const { servePaid } = await load("api/_lib/x402-paid.mjs");

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const html = (body) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const mkRes = () => ({ code: 0, h: {}, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[String(k).toLowerCase()] = v; } });
let nonce = 1;
function header(tool) {
  const accepted = { scheme: "exact", network: "eip155:8453", amount: String(tool.priceAtomic), asset: USDC, payTo: PAYTO };
  const authorization = { from: PAYER, to: PAYTO, value: accepted.amount, nonce: "0x" + (nonce++).toString(16).padStart(64, "0") };
  return Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization } })).toString("base64");
}
const topic = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const goodPage = "<html><head><title>Article</title></head><body><article><h1>Article</h1><p>" + "Useful content about payment protocols. ".repeat(15) + "</p></article></body></html>";
const ddg = '<div class="result__body"><a class="result__a" href="https://example.org/a">Example result</a><a class="result__snippet">A useful snippet</a></div>';


const realNow = Date.now;
const realSetTimeout = globalThis.setTimeout;
let offset = 0;
Date.now = () => realNow() + offset;
let fastPolling = false;
globalThis.setTimeout = (fn, ms, ...args) => {
  if (fastPolling && fn && fn.name === "finishSettlementReceiptWait") {
    offset += Number(ms) || 0;
    return realSetTimeout(fn, 0, ...args);
  }
  return realSetTimeout(fn, ms, ...args);
};

let pass = 0, fail = 0;
function check(ok, name, r) {
  if (ok) pass++; else fail++;
  console.log((ok ? "PASS" : "FAIL") + " | " + name + " | HTTP " + r.code + " | settle=" + r.settles + " | receipts=" + r.receiptCalls + " | charged=" + JSON.stringify(r.body.charged ?? null) + " | elapsed=" + r.elapsed + "ms" + (ok ? "" : " | " + JSON.stringify(r.body).slice(0, 700)));
}

async function call(tool, o = {}) {
  const started = Date.now() - (o.ago || 0);
  let settles = 0, receiptCalls = 0, lastReceipt = 0;
  const timeouts = [];
  const realTimeout = AbortSignal.timeout;
  let settleTimeout = null;
  const fetchMock = async (url, opts = {}) => {
    const u = String(url);
    if (RPCS.includes(u.replace(/\/$/, "")) && opts.body) {
      const { method } = JSON.parse(opts.body);
      if (method === "eth_chainId") return json({ result: "0x2105" });
      if (method === "eth_getTransactionReceipt") {
        receiptCalls++;
        lastReceipt = Date.now() - started;
        if (o.receipt === "never" || (o.receiptAfter && Date.now() - started < o.receiptAfter)) return json({ result: null });
        const status = o.receipt === "reverted" ? "0x0" : "0x1";
        return json({ result: { status, transactionHash: TX, blockNumber: "0x10", from: RELAYER, logs: [{ address: USDC, topics: [TOPIC, topic(PAYER), topic(PAYTO)], data: "0x" + BigInt(tool.priceAtomic).toString(16).padStart(64, "0") }] } });
      }
      if (method === "eth_getBlockByNumber") return json({ result: { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) } });
    }
    if (u.endsWith("/verify")) return json({ isValid: true, payer: PAYER });
    if (u.endsWith("/settle")) {
      settles++;
      settleTimeout = lastTimeout;
      if (o.delay) {
        await new Promise((resolve, reject) => {
          const timer = realSetTimeout(resolve, o.delay);
          if (opts.signal) opts.signal.addEventListener("abort", () => { clearTimeout(timer); reject(opts.signal.reason); }, { once: true });
        });
      }
      if (o.receipt || o.receiptAfter) fastPolling = true;
      if (o.settle === "transport") throw new Error("connection reset");
      if (o.settle) return json(o.settle);
      return json({ success: true, transaction: TX, network: "eip155:8453", payer: PAYER });
    }
    if (u.includes("posthog")) return json({});
    if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
    if (u.includes("html.duckduckgo.com")) return html(ddg);
    return html(o.page || goodPage);
  };
  let lastTimeout = null;
  if (o.measure) AbortSignal.timeout = (ms) => { lastTimeout = ms; timeouts.push(ms); return realTimeout.call(AbortSignal, ms); };
  const res = mkRes();
  const query = tool.exampleQuery;
  try {
    await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), headers: { "payment-signature": header(tool) }, query }, res, { fetch: fetchMock, lookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, requestStartedAt: started });
  } finally {
    fastPolling = false;
    if (o.measure) AbortSignal.timeout = realTimeout;
  }
  return { code: res.code, body: res.body || {}, settles, receiptCalls, lastReceipt, elapsed: Date.now() - started, settleTimeout };
}

const tools = [pageReadTool, webPageMarkdownTool, webSearchTool];
// Real wall-clock delays: normal Base settlements may take longer than 3 s.
const delayed = [];
for (const T of tools) for (const delay of [3200, 4500]) {
  delayed.push(call(T, { delay }).then((r) => ({ T, delay, r })));
}
for (const { T, delay, r } of await Promise.all(delayed)) {
  const content = T === webSearchTool ? "Example result" : "Useful content about payment protocols";
  check(r.code === 200 && r.settles === 1 && r.receiptCalls >= 1 && JSON.stringify(r.body).includes(content),
    T.slug + ": successful settle after " + delay + " ms delivers content", r);
}

for (const T of tools) {
  let r = await call(T, { measure: true });
  check(r.code === 200 && r.settleTimeout > 24000 && r.settleTimeout <= 25000, T.slug + ": fresh settle budget ends at 25 s", r);
  r = await call(T, { measure: true, ago: 16000 });
  check(r.code === 200 && r.settleTimeout > 8000 && r.settleTimeout <= 9000, T.slug + ": settle at 16 s gets remaining time until 25 s", r);

  r = await call(T, { receiptAfter: 10000 });
  check(r.code === 200 && r.settles === 1 && r.lastReceipt >= 10000, T.slug + ": receipt appearing after 10 s is delivered", r);

  const pending = { success: false, errorReason: "settlement_pending", transaction: TX, network: "eip155:8453", payer: PAYER };
  r = await call(T, { settle: pending, receiptAfter: 9000 });
  check(r.code === 200 && r.settles === 1 && r.lastReceipt >= 9000, T.slug + ": pending settle with known hash waits for receipt", r);

  r = await call(T, { settle: pending, receipt: "never" });
  check(r.code === 503 && r.body.charged === "unknown" && r.settles === 1 && r.lastReceipt >= 26000 && r.elapsed <= 28000 && !JSON.stringify(r.body).includes("Useful content about payment protocols") && !JSON.stringify(r.body).includes("Example result"),
    T.slug + ": missing receipt polls until 27 s, then 503 unknown", r);
  check(r.elapsed >= 26900, T.slug + ": receipt polling reaches 27 s", r);

  r = await call(T, { settle: pending, receipt: "reverted" });
  check(r.code === 503 && r.body.charged === "unknown" && r.settles === 1, T.slug + ": reverted transaction delivers no content", r);

  r = await call(T, { settle: "transport" });
  check(r.code === 503 && r.body.charged === "unknown", T.slug + ": lost settlement response is 503 unknown", r);

  r = await call(T, { settle: { success: false, errorReason: "insufficient_funds", transaction: "", network: "eip155:8453", payer: PAYER } });
  check(r.code === 402 && r.settles === 1 && r.receiptCalls === 0, T.slug + ": definite buyer-side failure remains 402", r);
}

const doc = (title, body) => "<html><head><title>" + title + "</title></head><body>" + body + "</body></html>";
const long = "This documentation explains how websites store browser preferences and how visitors can manage their privacy settings. ".repeat(4);
const walls = [
  ["de", "Cookies", "Sie müssen Cookies akzeptieren, um fortzufahren."],
  ["de", "Hinweis", "Bitte akzeptieren Sie die Cookies, um diese Seite zu lesen."],
  ["es", "Cookies", "Debes aceptar las cookies para continuar."],
  ["es", "Aviso", "Acepte las cookies para continuar."],
  ["fr", "Cookies", "Vous devez accepter les cookies pour continuer."],
  ["fr", "Avis", "Activez les cookies pour continuer."],
  ["uk", "Кукі", "Вам потрібно прийняти файли cookie, щоб продовжити."],
  ["uk", "Повідомлення", "Будь ласка, прийміть кукі, щоб продовжити."],
];
// Distinguish delivery outcomes without depending on a particular rejection category.
for (const T of [pageReadTool, webPageMarkdownTool]) {
  for (const [lang, title, phrase] of walls) {
    const r = await call(T, { page: doc(title, "<h1>" + title + "</h1><p>" + phrase + "</p>") });
    check(r.code === 424 && r.settles === 0 && r.body.charged === false, T.slug + ": " + lang + " cookie wall rejected: " + phrase, r);
  }
  for (const body of [
    "<h1>Cookie consent</h1><p>Cookies store visitor preferences. This page describes the available settings.</p>",
    "<article><h1>Cookie consent</h1><p>" + long + "</p></article>",
  ]) {
    const r = await call(T, { page: doc("Cookie consent | Docs", body) });
    check(r.code === 200 && r.settles === 1, T.slug + ": informational cookie consent documentation delivered", r);
  }
  let r = await call(T, { page: doc("Cookie consent | Docs", "<h1>Cookie consent</h1><p>You must accept cookies to continue.</p>") });
  check(r.code === 424 && r.settles === 0, T.slug + ": cookie title with blocking body rejected", r);

  // A title alone must not reject a page.
  r = await call(T, { page: doc("Cookies required", "<h1>Cookies required</h1><p>This page describes how a website can remember visitor preferences between visits.</p>") });
  check(r.code === 200 && r.settles === 1, T.slug + ": cookie wording only in title and heading does not reject", r);

  r = await call(T, { page: doc("Article", "<form><h1>Article</h1><p>Visible form explanation. " + long + "</p><div hidden>HIDDEN_FORM_ONE</div><p style=\"display:none\">HIDDEN_FORM_TWO</p><span aria-hidden=\"true\">HIDDEN_FORM_THREE</span></form>") });
  check(r.code === 200 && JSON.stringify(r.body).includes("Visible form explanation") && !JSON.stringify(r.body).includes("HIDDEN_FORM_"), T.slug + ": hidden form content removed", r);

  r = await call(T, { page: doc("Article", "<form><h1>Article</h1><div hidden>" + long + "</div></form>") });
  check((r.code === 424 ? r.settles === 0 : r.code === 200) && !JSON.stringify(r.body).includes("This documentation explains"), T.slug + ": hidden-only form content is never delivered", r);

  r = await call(T, { page: doc("Embedded video", "<h1>" + "A long heading about the embedded video player ".repeat(5) + "</h1><p>Watch the video.</p><iframe width=\"800\" height=\"600\" src=\"https://video.example/embed\">Fallback text inside the embedded frame.</iframe>") });
  check(r.code === 424 && r.settles === 0 && r.body.charged === false, T.slug + ": iframe-dominated page is not charged", r);

  r = await call(T, { page: doc("Article", "<article><h1>Article</h1><p>" + long + "</p><iframe src=\"https://video.example/embed\"></iframe></article>") });
  check(r.code === 200 && r.settles === 1, T.slug + ": article with an iframe is delivered", r);

  r = await call(T, { page: doc("Hours", "<h1>Opening hours</h1><p>We are open from Monday to Friday, between nine and five.</p><iframe width=\"0\" height=\"0\" src=\"https://tracking.example/x\"></iframe>") });
  check(r.code === 200 && r.settles === 1, T.slug + ": short page with only a tracking iframe is delivered", r);
}
console.log("Total " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
