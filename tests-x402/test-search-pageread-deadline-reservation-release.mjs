// Merge test: #168 merged with qa/release-20270101, which reserves
// the replay key before verify. A deadline 504 must release the reservation so
// a retry with the same payment succeeds. Uses the real Base verifier.
import { pathToFileURL } from "node:url";
const root = process.cwd();
const load = (p) => import(pathToFileURL(root + "/" + p).href);
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
import { createRequire } from "node:module";
const { privateKeyToAccount } = createRequire(pathToFileURL(root + "/package.json"))("viem/accounts");
// Throwaway test account; some release branches verify the signature locally.
const account = privateKeyToAccount("0x" + "11".repeat(32));
const PAYER = account.address.toLowerCase();
const RELAYER = "0x" + "9".repeat(40);
const TX = "0x" + "a".repeat(64);
const TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];
const { pageReadTool } = await load("api/_lib/x402tools/page-read.mjs");
const { webPageMarkdownTool } = await load("api/_lib/x402tools/web-page-markdown.mjs");
const { webSearchTool } = await load("api/_lib/x402tools/web-search.mjs");
const { servePaid } = await load("api/_lib/x402-paid.mjs");
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
const html = (b) => new Response(b, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const mkRes = () => ({ code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader() {} });
const topic = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
const goodPage = "<html><head><title>Article</title></head><body><article><h1>Article</h1><p>" + "Useful content about payment protocols. ".repeat(15) + "</p></article></body></html>";
const ddg = '<div class="result__body"><a class="result__a" href="https://example.org/a">Example result</a><a class="result__snippet">A useful snippet</a></div>';
const kv = new Set();
const log = [];
let settles = 0;
const fetchMock = async (url, opts = {}) => {
  const u = String(url);
  if (u === "https://kv.test") {
    const cmd = JSON.parse(opts.body);
    log.push(cmd[0]);
    if (cmd[0] === "SET") {
      if (cmd.includes("XX")) return json({ result: kv.has(cmd[1]) ? "OK" : null });
      if (kv.has(cmd[1])) return json({ result: null }); kv.add(cmd[1]); return json({ result: "OK" }); }
    if (cmd[0] === "DEL") { const had = kv.delete(cmd[1]); return json({ result: had ? 1 : 0 }); }
    if (cmd[0] === "PING") return json({ result: "PONG" });
    return json({ result: null });
  }
  if (RPCS.includes(u.replace(/\/$/, "")) && opts.body) {
    const { method } = JSON.parse(opts.body);
    if (method === "eth_chainId") return json({ result: "0x2105" });
    if (method === "eth_getTransactionReceipt") return json({ result: { status: "0x1", transactionHash: TX, blockNumber: "0x10", from: RELAYER, logs: [{ address: USDC, topics: [TOPIC, topic(PAYER), topic(PAYTO)], data: "0x" + BigInt(current.priceAtomic).toString(16).padStart(64, "0") }] } });
    if (method === "eth_getBlockByNumber") return json({ result: { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) } });
  }
  if (u.endsWith("/verify")) return json({ isValid: true, payer: PAYER });
  if (u.endsWith("/settle")) { settles++; return json({ success: true, transaction: TX, network: "eip155:8453", payer: PAYER }); }
  if (u.includes("posthog")) return json({});
  if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
  if (u.includes("html.duckduckgo.com")) return html(ddg);
  return html(goodPage);
};

const proofMod = await load("api/_lib/settlement-transfer-proof.mjs");
if (typeof proofMod.reserveReplaySlot !== "function") {
  console.log("SKIP | this branch does not reserve the replay key before verify (main); the check applies to the merge with qa/release-20270101");
  process.exit(0);
}
let current = pageReadTool;
let n = 7;
const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, KV_REST_API_URL: "https://kv.test", KV_REST_API_TOKEN: "test-token", VERCEL_ENV: "production" };
async function callSigned(hdr) {
  const p = JSON.parse(Buffer.from(hdr, "base64").toString("utf8"));
  const a = p.payload.authorization;
  a.validAfter = "0";
  a.validBefore = String(Math.floor(Date.now() / 1000) + 3600);
  p.payload.signature = await account.signTypedData({
    domain: { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC },
    types: { TransferWithAuthorization: [
      { name: "from", type: "address" }, { name: "to", type: "address" },
      { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
    ] },
    primaryType: "TransferWithAuthorization",
    message: { from: a.from, to: a.to, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce },
  });
  return Buffer.from(JSON.stringify(p)).toString("base64");
}
const signedHeaders = new Map();

async function call(tool, ago, hdr) {
  if (!signedHeaders.has(hdr)) signedHeaders.set(hdr, await callSigned(hdr));
  hdr = signedHeaders.get(hdr);
  current = tool;
  const res = mkRes();
  const query = tool.exampleQuery;
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), headers: { "payment-signature": hdr }, query }, res, { fetch: fetchMock, lookup, env, requestStartedAt: Date.now() - ago });
  return res;
}
let pass = 0, fail = 0;
for (const tool of [pageReadTool, webPageMarkdownTool, webSearchTool]) {
  kv.clear();
  const accepted = { scheme: "exact", network: "eip155:8453", amount: String(tool.priceAtomic), asset: USDC, payTo: PAYTO };
  const hdr = Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization: { from: PAYER, to: PAYTO, value: accepted.amount, nonce: "0x" + (n++).toString(16).padStart(64, "0") } } })).toString("base64");
  settles = 0; log.length = 0;
  const a = await call(tool, 24900, hdr);
  const heldAfter504 = kv.size;
  const released = log.includes("DEL");
  const b = await call(tool, 0, hdr);
  const c = await call(tool, 0, hdr);
  const ok = a.code === 504 && a.body.charged === false && heldAfter504 === 0 && released && b.code === 200 && settles === 1;
  if (ok) pass++; else fail++;
  console.log((ok ? "PASS" : "FAIL") + " | " + tool.slug + " | merged release: deadline 504 -> HTTP " + a.code + " charged=" + a.body.charged + " held=" + heldAfter504 + " DEL=" + released + " | retry same payment -> HTTP " + b.code + " settle=" + settles + " | third use -> HTTP " + c.code + " " + (c.body && (c.body.code || c.body.error) || ""));
}
console.log("Total " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
