// Offline settlement proof tests. Only imports pre-existing entry points so
// reverting the implementation produces behavioral test failures.
import assert from "node:assert/strict";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAYER = "0x" + "3".repeat(40);
const RELAYER = "0x" + "9".repeat(40);
const OTHER = "0x" + "4".repeat(40);
const TX = "0x" + "a".repeat(64);
const TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];

process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.X402_BASE_FACILITATOR;
delete process.env.AGENTMAIL_X402_FACILITATOR;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const topic = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");

let current = {};
let settlements = 0;
globalThis.fetch = (...args) => mockFetch(...args);

function transfer(req, overrides = {}) {
  const t = { token: USDC, from: PAYER, to: PAYTO, value: BigInt(req.amount), ...overrides };
  return {
    address: t.token,
    topics: [TOPIC, topic(t.from), topic(t.to)],
    data: "0x" + t.value.toString(16).padStart(64, "0"),
  };
}

function logsFor(req, scenario = current.scenario || "correct") {
  switch (scenario) {
    case "none": return [];
    case "duplicate": return [transfer(req), transfer(req)];
    case "wrong-payer": return [transfer(req, { from: RELAYER })];
    case "wrong-token": return [transfer(req, { token: OTHER })];
    case "amount-plus": return [transfer(req, { value: BigInt(req.amount) + 1n })];
    case "amount-minus": return [transfer(req, { value: BigInt(req.amount) - 1n })];
    case "wrong-payto": return [transfer(req, { to: OTHER })];
    case "unrelated-first": return [transfer(req, { token: OTHER, value: 7n }), transfer(req)];
    default: return [transfer(req)];
  }
}

let combinedSuccess = null;
async function mockFetch(url, opts = {}) {
  const u = String(url);
  if (RPCS.includes(u.replace(/\/$/, "")) && opts.body) {
    const { method, params } = JSON.parse(opts.body);
    if (method === "eth_chainId") {
      if (current.scenario === "rpc-error") throw new Error("RPC offline");
      if (current.scenario === "chain-missing") return json({ result: null });
      return json({ result: current.scenario === "wrong-chain" ? "0x1" : "0x2105" });
    }
    if (method === "eth_getTransactionReceipt") {
      if (current.scenario === "rpc-error") throw new Error("RPC offline");
      if (current.scenario === "empty") return json({ result: null });
      if (current.scenario === "receipt-malformed") return json({ result: { status: "0x1" } });
      if (current.scenario === "receipt-rpc-error") return json({ error: { code: -32000, message: "unavailable" } });
      if (current.scenario === "receipt-invalid-json") return new Response("not json", { status: 200 });
      if (current.scenario === "receipt-http-error") return new Response("unavailable", { status: 503 });
      assert.equal(params[0], TX);
      return json({
        result: {
          status: current.scenario === "reverted" ? "0x0" : "0x1",
          transactionHash: TX,
          blockNumber: "0x10",
          from: current.scenario === "wrong-payer" ? PAYER : RELAYER,
          logs: logsFor(current.requirements),
        },
      });
    }
    if (method === "eth_getBlockByNumber") return json({ result: { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) } });
  }
  if (u.endsWith("/verify") || u.endsWith("/settle")) {
    const body = JSON.parse(opts.body);
    current.requirements = body.paymentRequirements;
    if (u.endsWith("/verify")) return json({ isValid: true, payer: PAYER });
    settlements++;
    return json({
      success: combinedSuccess ? combinedSuccess.value : true,
      transaction: TX,
      network: current.scenario === "facilitator-wrong-chain" ? "eip155:1" : body.paymentRequirements.network,
      payer: PAYER,
    });
  }
  if (u.includes("store-check.fly.dev")) {
    return json({
      domain: "mudwtr.com",
      questions: [
        { key: "cutoff", answer: "missing", verdict: "missing", found: false },
        { key: "returns", answer: "30 days", verdict: "present", found: true, window_days: 30 },
      ],
      score: 1,
      verdict_label: "Half-ready",
    });
  }
  return json({});
}

const { servePaid } = await import("../api/_lib/x402-paid.mjs");
const { callPaidTool } = await import("../api/mcp-x402.mjs");
const { default: storeCheck } = await import("../api/x402-store-check.mjs");
const { default: researchList } = await import("../api/research-list.mjs");
const { settleVerifyTool } = await import("../api/_lib/x402tools/x402-settle-verify.mjs");
const { paymentProofTool } = await import("../api/_lib/x402tools/payment-proof.mjs");
const { receiptVerdict, receiptVerdictTool } = await import("../api/_lib/x402tools/x402-receipt-verdict.mjs");

function response() {
  return {
    code: 0, statusCode: 0, h: {}, body: null,
    status(c) { this.code = c; this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end(b) { if (b && !this.body) { try { this.body = JSON.parse(b); } catch { this.body = b; } } return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
    getHeader(k) { return this.h[k.toLowerCase()]; },
    removeHeader(k) { delete this.h[k.toLowerCase()]; },
  };
}

const tool = {
  slug: "settlement-proof-test",
  path: "/api/x402/settlement-proof-test",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Settlement proof test",
  description: "Test tool",
  tags: [],
  params: {},
  required: [],
  validate: (q) => ({ ok: true, value: q || {} }),
  run: async () => ({ ok: true, result: { secret_content: "paid-content" } }),
};

function payment(amount = "5000", network = "eip155:8453", permit2 = false) {
  return {
    x402Version: 2,
    accepted: { scheme: "exact", network, amount, asset: USDC, payTo: PAYTO },
    payload: permit2
      ? { signature: "0x00", permit2Authorization: { from: PAYER, permitted: { token: USDC, amount }, witness: { to: PAYTO } } }
      : { signature: "0x00", authorization: { from: PAYER, to: PAYTO, value: amount, nonce: "0x01" } },
  };
}
const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
const lookup = async () => [{ address: "8.8.8.8", family: 4 }];

async function call(gate, scenario, options = {}) {
  current = { scenario };
  settlements = 0;
  const res = response();
  const network = options.network || "eip155:8453";
  const p = payment(gate === "store" ? "50000" : gate === "research" ? "50000000" : "5000", network, options.permit2);
  const headers = { "payment-signature": Buffer.from(JSON.stringify(p)).toString("base64") };
  const deps = { fetch: mockFetch, env: options.env || env, lookup };
  if (options.env) Object.assign(process.env, options.env);
  try {
    if (gate === "http") {
      await servePaid(options.tool || tool, { method: "GET", url: tool.path, headers, query: {} }, res, deps);
    } else if (gate === "store") {
      await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers, query: { domain: "mudwtr.com" } }, res, deps);
    } else if (gate === "research") {
      await researchList({ method: "GET", url: "/api/research-list", headers, query: {} }, res);
    } else if (gate === "mcp") {
      const out = await callPaidTool("iban_check", { iban: "GB29NWBK60161331926819" }, { "x402/payment": p }, deps);
      return { mcp: out };
    }
  } finally {
    process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
  }
  return { res };
}

let passed = 0, failed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + String(e && e.message || e).slice(0, 700));
  }
}

const scenarios = [
  ["correct", true],
  ["unrelated-first", true],
  ["none", false],
  ["duplicate", false],
  ["wrong-payer", false],
  ["wrong-token", false],
  ["amount-plus", false],
  ["amount-minus", false],
  ["wrong-payto", false],
  ["wrong-chain", false],
  ["facilitator-wrong-chain", false],
  ["reverted", false],
  ["rpc-error", false],
  ["empty", false],
  ["chain-missing", false],
  ["receipt-malformed", false],
  ["receipt-rpc-error", false],
  ["receipt-invalid-json", false],
  ["receipt-http-error", false],
];

for (const gate of ["http", "store", "research"]) {
  for (const [scenario, accept] of scenarios) {
    await check(gate + ": " + scenario, async () => {
      const { res } = await call(gate, scenario);
      assert.equal(settlements, 1, "settled once: " + JSON.stringify(res.body));
      if (accept) {
        assert.equal(res.code, 200, JSON.stringify(res.body));
      } else {
        assert.equal(res.code, 503, JSON.stringify(res.body));
        assert.equal(res.body.charged, "unknown");
        assert.match(res.body.note, /do not re-sign/);
        assert.equal(res.h["payment-response"], undefined);
        assert.equal(res.h["x-payment-response"], undefined);
        assert.equal(res.h["payment-required"], undefined);
        assert.equal(res.h["x-sipi-receipt-sig"], undefined);
        assert.ok(!JSON.stringify(res.body).includes("paid-content"));
        if (["rpc-error", "empty", "chain-missing", "receipt-malformed", "receipt-rpc-error", "receipt-invalid-json", "receipt-http-error"].includes(scenario)) assert.equal(res.body.code, "settlement_unknown");
      }
    });
  }
}

for (const scenario of ["correct", "none", "duplicate", "rpc-error", "empty"]) {
  await check("MCP: " + scenario, async () => {
    const { mcp } = await call("mcp", scenario);
    assert.ok(mcp);
    if (scenario === "correct") assert.equal(mcp.isError, undefined, JSON.stringify(mcp));
    else {
      assert.equal(mcp.isError, true, JSON.stringify(mcp));
      assert.equal(mcp.structuredContent.http_status, 503, JSON.stringify(mcp));
      assert.equal(mcp.structuredContent.charged, "unknown", JSON.stringify(mcp));
      assert.equal(mcp._meta, undefined);
    }
  });
}

await check("Permit2 payer comes from the signed authorization", async () => {
  const { res } = await call("http", "correct", { permit2: true });
  assert.equal(res.code, 200, JSON.stringify(res.body));
});
await check("configured recipient other than our wallet is rejected", async () => {
  const { res } = await call("http", "correct", { env: { SIPI_X402_PAY_TO_WALLET: OTHER } });
  assert.equal(res.code, 503, JSON.stringify(res.body));
});
await check("BSC settlement keeps its existing flow", async () => {
  const { res } = await call("http", "none", { network: "eip155:56" });
  assert.equal(res.code, 200, JSON.stringify(res.body));
});
await check("amounts larger than Number precision remain exact", async () => {
  const big = 9007199254740993n;
  // Use a string-compatible tool price; the server serializes the required amount.
  const t = { ...tool, priceAtomic: big.toString() };
  const good = await call("http", "correct", { tool: t });
  assert.equal(good.res.code, 200, JSON.stringify(good.res.body));
  const bad = await call("http", "amount-plus", { tool: t });
  assert.equal(bad.res.code, 503, JSON.stringify(bad.res.body));
});

for (const [scenario, accept] of scenarios.filter(([s]) => !["facilitator-wrong-chain", "wrong-payer", "chain-missing", "receipt-malformed", "receipt-rpc-error", "receipt-invalid-json", "receipt-http-error"].includes(s))) {
  await check("public lookup tools: " + scenario, async () => {
    const req = { amount: "5000" };
    current = { scenario, requirements: req };
    const sv = await settleVerifyTool.run(settleVerifyTool.validate({ tx: TX, payto: PAYTO, min_amount: "0.005" }).value, { fetch: mockFetch });
    const settledExactly = Boolean(sv.result && /^settled-exactly/.test(sv.result.verdict));
    assert.equal(settledExactly, accept, "settle-verify: " + JSON.stringify(sv));

    const pp = await paymentProofTool.run(paymentProofTool.validate({ tx_hash: TX, payee: PAYTO, min_amount: "0.005" }).value, { fetch: mockFetch });
    // Payment Proof checks a minimum amount, so one atomic unit above the minimum is allowed.
    assert.equal(Boolean(pp.result && pp.result.verified), accept || scenario === "amount-plus", "payment-proof: " + JSON.stringify(pp));

    const rvInput = receiptVerdictTool.validate({ tx: TX, pay_to: PAYTO, amount: "0.005" }).value;
    const rv = await receiptVerdictTool.run(rvInput, { fetch: mockFetch });
    assert.equal(Boolean(rv.result && rv.result.verdict === "receipt_valid"), accept, "receipt-verdict: " + JSON.stringify(rv));
    if (accept) assert.equal(rv.result.exhibit.payer, PAYER);
  });
}

await check("receipt verdict does not combine separate transfers", async () => {
  const req = { amount: "5000" };
  const result = receiptVerdict(
    { tx: TX, pay_to: PAYTO, amount: "0.005" },
    { status: "0x1", logs: [transfer(req, { value: 2000n }), transfer(req, { value: 3000n })], block_time: new Date().toISOString() },
  );
  assert.equal(result.verdict, "receipt_mismatch");
});

for (const gate of ["http", "store", "research", "mcp"]) {
  for (const value of ["true", 1, false, null]) {
    await check(gate + ": facilitator success " + JSON.stringify(value) + " does not deliver paid content", async () => {
      combinedSuccess = { value };
      try {
        const out = await call(gate, "correct");
        if (gate === "mcp") {
          assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
          assert.equal(out.mcp.structuredContent.http_status, 503, JSON.stringify(out.mcp));
          assert.equal(out.mcp.structuredContent.charged, "unknown");
          assert.equal(out.mcp._meta, undefined);
        } else {
          const { res } = out;
          assert.equal(res.code, 503, JSON.stringify(res.body));
          assert.equal(res.body.charged, "unknown");
          assert.equal(res.h["payment-response"], undefined);
          assert.equal(res.h["x-payment-response"], undefined);
          assert.equal(res.h["payment-required"], undefined);
          assert.ok(!JSON.stringify(res.body).includes("paid-content"));
        }
      } finally {
        combinedSuccess = null;
      }
    });
  }
}

console.log("settlement transfer proof: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
