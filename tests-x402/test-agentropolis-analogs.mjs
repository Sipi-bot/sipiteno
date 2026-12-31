import assert from "node:assert/strict";
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { baseTokenVerdictTool } from "../api/_lib/x402tools/base-token-verdict.mjs";
import { webPageMarkdownTool } from "../api/_lib/x402tools/web-page-markdown.mjs";
import { defiMarketIntelTool } from "../api/_lib/x402tools/defi-market-intel.mjs";
import { domainIntelFullTool } from "../api/_lib/x402tools/domain-intel-full.mjs";

const NEW_PAY_TO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const OLD_PAY_TO_PREFIX = "0xe30f9";
const publicLookup = async () => [{ address: "93.184.215.14", family: 4 }];

function mockReq(slug, query = {}, method = "GET", extraHeaders = {}) {
  const qs = new URLSearchParams(query).toString();
  return {
    method,
    url: `/api/x402/${slug}${qs ? "?" + qs : ""}`,
    query: { tool: slug, ...query },
    headers: { host: "sipiteno.com", ...extraHeaders },
  };
}

function mockRes() {
  const headers = {};
  let statusCode = 200;
  let body = "";
  return {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(c) { statusCode = c; return this; },
    json(obj) { body = JSON.stringify(obj); this._json = obj; return this; },
    send(s) { body = typeof s === "string" ? s : JSON.stringify(s); return this; },
    end(s) { if (s) body += s; return this; },
    get statusCode() { return statusCode; },
    get headers() { return headers; },
    get body() { return body; },
    get parsed() { try { return this._json || JSON.parse(body); } catch { return null; } },
  };
}

function jsonResp(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function encodeAbiString(str) {
  const hex = Buffer.from(str, "utf8").toString("hex");
  const offset = "0000000000000000000000000000000000000000000000000000000000000020";
  const len = (hex.length / 2).toString(16).padStart(64, "0");
  const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64 || 64, "0");
  return "0x" + offset + len + padded;
}

async function runTests() {
  process.env.SIPI_X402_PAY_TO_WALLET = NEW_PAY_TO;
  process.env.X402_CELO_API_KEY = "test-celo-key";
  let passed = 0;

  const slugs = [
    ["base-token-verdict", { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }, { address: "not-an-address" }],
    ["web-page-markdown", { url: "https://example.com" }, { url: "http://127.0.0.1/admin" }],
    ["defi-market-intel", { mode: "chain", query: "Base" }, { mode: "bogus", query: "" }],
    ["domain-intel-full", { domain: "stripe.com" }, { domain: "localhost" }],
  ];

  // Ensure evm-chain-rpc is NOT registered (dropped due to public RPC resale ToS)
  assert.equal(TOOLS["evm-chain-rpc"], undefined, "evm-chain-rpc must not be registered");
  passed++;

  // 1. Registry + bad input fail-closed + 402 x402 v2 challenge (Base, BSC, Celo + new payTo)
  for (const [slug, validQ, badQ] of slugs) {
    assert.ok(TOOLS[slug], `Tool ${slug} must be registered in TOOLS`);
    passed++;

    const badRes = TOOLS[slug].validate(badQ);
    assert.equal(badRes.ok, false, `${slug} validate(badQ) must fail`);
    assert.ok(badRes.error && badRes.hint, `${slug} validate(badQ) must include error and hint`);
    passed++;

    const resProbeBad = mockRes();
    await handler(mockReq(slug, badQ), resProbeBad);
    assert.equal(resProbeBad.statusCode, 402, `${slug} unpaid bad probe should return 402 with param_check`);
    assert.ok(resProbeBad.parsed?.param_check?.param_error, `${slug} unpaid bad probe must expose param_check.param_error`);
    assert.equal(resProbeBad.parsed?.payment_safety?.includes("No charge on error"), true, `${slug} must advertise fail-closed payment_safety`);
    passed++;

    const res402 = mockRes();
    await handler(mockReq(slug, validQ), res402);
    assert.equal(res402.statusCode, 402, `${slug} unpaid should return 402, got ${res402.statusCode}`);
    assert.ok(!res402.body.toLowerCase().includes(OLD_PAY_TO_PREFIX), `${slug} 402 must NEVER contain old wallet`);
    const accepts = res402.parsed?.accepts || [];
    assert.ok(accepts.length >= 3, `${slug} should advertise Base, BSC, Celo accepts (got ${accepts.length})`);
    const networks = accepts.map((a) => a.network);
    assert.ok(networks.includes("eip155:8453"), `${slug} missing Base eip155:8453`);
    assert.ok(networks.includes("eip155:56"), `${slug} missing BSC eip155:56`);
    assert.ok(networks.includes("eip155:42220"), `${slug} missing Celo eip155:42220`);
    for (const a of accepts) {
      if (a.payTo) assert.equal(a.payTo.toLowerCase(), NEW_PAY_TO.toLowerCase(), `${slug} payTo mismatch on ${a.network}`);
    }
    passed++;
  }

  // 2. base-token-verdict: verify BASE_RPC_URL priority, never calls mainnet.base.org, happy path + 400 not_a_contract + 424 upstream
  const rpcUrlsCalled = [];
  const mockBaseFetch = async (url, init = {}) => {
    const u = String(url);
    assert.ok(!u.includes("mainnet.base.org"), "base-token-verdict must NOT use Coinbase mainnet.base.org");
    if (u.startsWith("https://rpc.custom.example")) {
      rpcUrlsCalled.push(u);
      const reqBody = JSON.parse(init.body || "{}");
      if (reqBody.method === "eth_getCode") return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x6080604052" + "00".repeat(200) });
      if (reqBody.method === "eth_getStorageAt") return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x0000000000000000000000001111111111111111111111111111111111111111" });
      const data = reqBody.params?.[0]?.data;
      if (data === "0x06fdde03") return jsonResp({ jsonrpc: "2.0", id: 1, result: encodeAbiString("USD Coin") });
      if (data === "0x95d89b41") return jsonResp({ jsonrpc: "2.0", id: 1, result: encodeAbiString("USDC") });
      if (data === "0x313ce567") return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x0000000000000000000000000000000000000000000000000000000000000006" });
      if (data === "0x18160ddd") return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x000000000000000000000000000000000000000000000000000000003b9aca00" });
      if (data === "0x8da5cb5b") return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x0000000000000000000000000000000000000000000000000000000000000000" });
      return jsonResp({ jsonrpc: "2.0", id: 1, result: "0x" });
    }
    if (u.includes("sourcify.dev")) {
      return jsonResp([{ address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", chainIds: [{ chainId: "8453", status: "perfect" }] }]);
    }
    if (u.includes("dexscreener.com")) {
      return jsonResp({
        pairs: [{
          chainId: "base",
          dexId: "uniswap",
          pairAddress: "0xpair1",
          priceUsd: "1.0001",
          liquidity: { usd: 25000000 },
          volume: { h24: 18000000 },
          fdv: 3500000000,
          txns: { h24: { buys: 5000, sells: 4900 } },
          pairCreatedAt: Date.now() - 365 * 86400 * 1000,
          baseToken: { name: "USD Coin", symbol: "USDC" },
        }],
      });
    }
    return new Response("not found", { status: 404 });
  };
  const btv = await baseTokenVerdictTool.run(
    { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
    { fetch: mockBaseFetch, lookup: publicLookup, env: { BASE_RPC_URL: "https://rpc.custom.example" } }
  );
  assert.equal(btv.ok, true);
  assert.equal(btv.result.chain, "base");
  assert.equal(btv.result.token.symbol, "USDC");
  assert.equal(btv.result.contract.sourcify_verified, true);
  assert.equal(btv.result.verdict, "safe");
  assert.ok(rpcUrlsCalled.length > 0, "BASE_RPC_URL must be used first");
  passed++;

  // base-token-verdict: EOA / non-contract returns 400
  const btvNoContract = await baseTokenVerdictTool.run(
    { address: "0x0000000000000000000000000000000000000001" },
    {
      fetch: async (u) => String(u).includes("dexscreener") ? jsonResp({ pairs: [] }) : jsonResp({ jsonrpc: "2.0", id: 1, result: "0x" }),
      lookup: publicLookup,
      env: { BASE_RPC_URL: "https://rpc.custom.example" },
    }
  );
  assert.equal(btvNoContract.ok, false);
  assert.equal(btvNoContract.status, 400);
  assert.equal(btvNoContract.error, "not_a_contract");
  passed++;

  // 3. web-page-markdown: SSRF block + clean markdown & metadata extraction
  assert.equal(webPageMarkdownTool.validate({ url: "http://169.254.169.254/latest/meta-data/" }).ok, false);
  const wpm = await webPageMarkdownTool.run(
    { url: "https://example.com/article", maxChars: 5000, includeLinks: true },
    {
      fetch: async () => new Response(
        `<html><head><title>Agentic Economy</title><meta name="description" content="Clean test"><script type="application/ld+json">{"@type":"Article","headline":"Agentic Economy"}</script></head><body><h1>Hello Agents</h1><p>Read <a href="/docs">Docs</a> now.</p></body></html>`,
        { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
      ),
      lookup: publicLookup,
    }
  );
  assert.equal(wpm.ok, true);
  assert.equal(wpm.result.title, "Agentic Economy");
  assert.ok(wpm.result.markdown.includes("# Hello Agents"));
  assert.ok(wpm.result.markdown.includes("https://example.com/docs"));
  assert.equal(wpm.result.json_ld.length, 1);
  passed++;

  // 4. defi-market-intel: chain mode
  const dmi = await defiMarketIntelTool.run(
    { mode: "chain", query: "Base", chain: null },
    {
      fetch: async (u) => {
        if (String(u).includes("v2/chains")) return jsonResp([{ name: "Base", tvl: 3200000000, tokenSymbol: "ETH", chainId: 8453 }]);
        if (String(u).includes("stablecoinchains")) return jsonResp([{ name: "Base", totalCirculatingUSD: { peggedUSD: 4100000000 } }]);
        if (String(u).includes("overview/dexs")) return jsonResp({ total24h: 890000000, total7d: 5500000000, change_1d: 4.2 });
        return jsonResp({});
      },
      lookup: publicLookup,
    }
  );
  assert.equal(dmi.ok, true);
  assert.equal(dmi.result.chain, "Base");
  assert.equal(dmi.result.tvl_usd, 3200000000);
  assert.equal(dmi.result.dex_volume_24h_usd, 890000000);
  passed++;

  // 5. domain-intel-full: happy path + fail-closed 424 on unreachable domain
  const dif = await domainIntelFullTool.run(
    { domain: "stripe.com" },
    {
      fetch: async (u) => {
        const s = String(u);
        if (s.includes("rdap.org")) return jsonResp({ events: [{ eventAction: "registration", eventDate: "1995-09-12T00:00:00Z" }], entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "MarkMonitor"]]] }], status: ["client transfer prohibited"] });
        if (s.includes("cloudflare-dns.com") || s.includes("dns.google")) {
          if (s.includes("type=TXT") && s.includes("_dmarc.")) return jsonResp({ Status: 0, Answer: [{ type: 16, data: '"v=DMARC1; p=reject;"', TTL: 300 }] });
          if (s.includes("type=TXT")) return jsonResp({ Status: 0, Answer: [{ type: 16, data: '"v=spf1 include:_spf.stripe.com ~all"', TTL: 300 }] });
          if (s.includes("type=CAA")) return jsonResp({ Status: 0, Answer: [{ type: 257, data: '0 issue "digicert.com"', TTL: 300 }] });
          if (s.includes("type=A&") || s.endsWith("type=A")) return jsonResp({ Status: 0, Answer: [{ type: 1, data: "1.2.3.4", TTL: 300 }] });
          return jsonResp({ Status: 0, Answer: [] });
        }
        return new Response("<html><head><title>Stripe</title></head><body></body></html>", {
          status: 200,
          headers: {
            "content-type": "text/html",
            "strict-transport-security": "max-age=31536000",
            "content-security-policy": "default-src 'self'",
            "x-frame-options": "DENY",
            "x-content-type-options": "nosniff",
            "referrer-policy": "strict-origin",
            server: "cloudflare",
          },
        });
      },
      lookup: publicLookup,
    }
  );
  assert.equal(dif.ok, true);
  assert.equal(dif.result.domain, "stripe.com");
  assert.ok(dif.result.posture_score >= 55, `Expected posture_score >= 55, got ${dif.result.posture_score}`);
  assert.equal(dif.result.http.security_headers_grade, "A");
  passed++;

  const difDead = await domainIntelFullTool.run(
    { domain: "nonexistent-domain-xyz-999991234.com" },
    { fetch: async () => { throw new Error("ENOTFOUND"); }, lookup: publicLookup }
  );
  assert.equal(difDead.ok, false);
  assert.equal(difDead.status, 424);
  passed++;

  console.log(`ALL ${passed} AGENTROPOLIS ANALOG TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
