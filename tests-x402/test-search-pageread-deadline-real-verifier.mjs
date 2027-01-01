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

async function run(tool, { ago = 0, settleDelay = 0, settleHangs = false } = {}) {
  const events = [];
  let receiptCalls = 0;
  const fetchMock = async (url, opts = {}) => {
    const u = String(url);
    if (RPCS.includes(u.replace(/\/$/, "")) && opts.body) {
      const { method } = JSON.parse(opts.body);
      if (method === "eth_chainId") return json({ result: "0x2105" });
      if (method === "eth_getTransactionReceipt") {
        receiptCalls++;
        return json({ result: { status: "0x1", transactionHash: TX, blockNumber: "0x10", from: RELAYER, logs: [{ address: USDC, topics: [TOPIC, topic(PAYER), topic(PAYTO)], data: "0x" + BigInt(tool.priceAtomic).toString(16).padStart(64, "0") }] } });
      }
      if (method === "eth_getBlockByNumber") return json({ result: { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) } });
    }
    if (u.endsWith("/verify")) { events.push("verify"); return json({ isValid: true, payer: PAYER }); }
    if (u.endsWith("/settle")) {
      events.push("settle");
      if (settleHangs) {
        await new Promise((_, reject) => { const guard = setTimeout(() => reject(new Error("test guard: settle not aborted")), 15000); const s = opts.signal; if (s) s.addEventListener("abort", () => { clearTimeout(guard); const e = new Error("aborted"); e.name = "TimeoutError"; reject(e); }); });
      }
      if (settleDelay) await sleep(settleDelay);
      return json({ success: true, transaction: TX, network: "eip155:8453", payer: PAYER });
    }
    if (u.includes("posthog")) return json({});
    if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
    if (u.includes("html.duckduckgo.com")) { events.push("upstream"); return html(ddg); }
    events.push("upstream");
    return html(goodPage);
  };
  const res = mkRes();
  const query = tool.exampleQuery;
  const t0 = Date.now();
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), headers: { "payment-signature": header(tool) }, query }, res, { fetch: fetchMock, lookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, requestStartedAt: Date.now() - ago });
  return { code: res.code, body: res.body || {}, settles: events.filter((e) => e === "settle").length, receiptCalls, ms: Date.now() - t0 };
}

let pass = 0, fail = 0;
function report(ok, name, r) {
  if (ok) pass++; else fail++;
  console.log((ok ? "PASS" : "FAIL") + " | " + name + " | HTTP " + r.code + " | settle=" + r.settles + " | receipts=" + r.receiptCalls + " | charged=" + JSON.stringify(r.body.charged ?? null) + " | " + (r.body.error || "") + " | " + r.ms + "ms");
}

for (const T of [pageReadTool, webPageMarkdownTool, webSearchTool]) {
  // Control: fresh request settles, the real verifier checks the receipt, 200.
  let r = await run(T, { ago: 0 });
  report(r.code === 200 && r.settles === 1 && r.receiptCalls >= 1, T.slug + " real verifier: fresh request delivered", r);

  // QA P1-2: 3.1 s left before the 28 s deadline (24.9 s elapsed), settle takes 2.2 s.
  r = await run(T, { ago: 24900, settleDelay: 2200 });
  report(r.code === 504 && r.settles === 0 && r.body.charged === false, T.slug + " real verifier: 24.9 s elapsed, slow settle refused before settle", r);

  // 2.9 s left.
  r = await run(T, { ago: 25100 });
  report(r.code === 504 && r.settles === 0 && r.body.charged === false, T.slug + " real verifier: 25.1 s elapsed refused", r);

  // Just past the 17 s cutoff.
  r = await run(T, { ago: 17500, settleDelay: 2200 });
  report(r.code === 504 && r.settles === 0 && r.body.charged === false, T.slug + " real verifier: 17.5 s elapsed refused", r);

  // Before the cutoff with a 2.2 s settle: receipt verification still fits, 200.
  r = await run(T, { ago: 14000, settleDelay: 2200 });
  report(r.code === 200 && r.settles === 1 && r.receiptCalls >= 1, T.slug + " real verifier: 14 s elapsed, 2.2 s settle delivered", r);

}
// Settle hangs: abort at 25 s from request start, report unknown and do not
// submit a fallback settlement. Run the three tools together.
await Promise.all([pageReadTool, webPageMarkdownTool, webSearchTool].map(async (T) => {
  const started = Date.now() - 16600;
  const r = await run(T, { ago: 16600, settleHangs: true });
  const elapsed = Date.now() - started;
  report(r.settles === 1 && elapsed >= 24700 && elapsed < 27000 && r.code === 503 && r.body.charged === "unknown",
    T.slug + " real verifier: hanging settle aborted at 25 s, charged unknown", r);
}));
console.log("Total " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
