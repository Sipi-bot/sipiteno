// Offline settlement proof tests. Only imports pre-existing entry points so
// reverting the implementation produces behavioral test failures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";

// Keep offline tests independent of any configured delivery storage.
const STORAGE_ENV = ["SOS_SUPABASE_URL", "SOS_SUPABASE_KEY", "SOS_DB_KEY", "KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"];
for (const key of STORAGE_ENV) delete process.env[key];
delete process.env.VERCEL_ENV;


const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAYER_ACCOUNT = privateKeyToAccount("0x" + "11".repeat(32));
const PAYER = PAYER_ACCOUNT.address.toLowerCase();
const PERMIT2_SPENDER = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const USDC_CELO = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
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
let verifications = 0;
globalThis.fetch = (...args) => mockFetch(...args);

function transfer(req, overrides = {}) {
  const t = { token: USDC, from: PAYER, to: current.options?.configured || PAYTO, value: BigInt(req.amount), ...overrides };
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
    case "wrong-payto": return [transfer(req, { to: current.options?.configured ? PAYTO : OTHER })];
    case "unrelated-first": return [transfer(req, { token: OTHER, value: 7n }), transfer(req)];
    default: return [transfer(req)];
  }
}

let combinedSuccess = null;
function optionsRecorderEnabled(state) {
  return Boolean(state.options && state.options.recordForwarded);
}

async function mockFetch(url, opts = {}) {
  const u = String(url);
  if (current.timeline) {
    if (u === "https://kv.test" || u === "https://db.test/rest/v1/rpc/sos_sipiteno_pg") {
      const b = JSON.parse(opts.body);
      if (u === "https://kv.test" || !String(b.p_query).includes("public.call_log")) {
        // Verify-fail limiter traffic is not replay-store traffic.
        const isLimiter = (u === "https://kv.test" || u === "https://kv.test/pipeline") && JSON.stringify(b).includes("sipi:verify-fail:");
        if (!isLimiter) current.timeline.push({ type: "store", body: b });
      }
    } else if (u.endsWith("/verify") || u.endsWith("/settle")) {
      const b = JSON.parse(opts.body);
      current.timeline.push({ type: u.endsWith("/verify") ? "verify" : "settle", signature: b.paymentPayload.payload.signature,
        rows: current.storage ? [...current.storage.used] : [] });
    }
  }
  if (current.storage && (u === "https://kv.test" || u === "https://kv.test/pipeline")) {
    const st = current.storage;
    const body = JSON.parse(opts.body);
    if (Array.isArray(body) && JSON.stringify(body).includes("sipi:verify-fail:")) {
      st.limiterCommands = st.limiterCommands || [];
      st.limiterCommands.push(body);
      if (st.limiterFail || st.fail) return json({ error: "storage unavailable" }, 500);
      if (st.ping === 522) return new Response("origin connection timed out", { status: 522 });
      st.limiter = st.limiter || new Map();
      for (const [key, entry] of st.limiter) if (entry.expires <= Date.now()) st.limiter.delete(key);
      if (u === "https://kv.test") {
        assert.equal(body[0], "GET");
        const entry = st.limiter.get(body[1]);
        return json({ result: entry ? String(entry.count) : null });
      }
      if (st.limiterWriteFail) return json({ error: "write unavailable" }, 500);
      assert.equal(body.length, 2);
      const [set, incr] = body;
      assert.equal(set[0], "SET");
      assert.deepEqual(set.slice(2), ["0", "EX", 600, "NX"]);
      assert.deepEqual(incr, ["INCR", set[1]]);
      let created = null;
      if (!st.limiter.has(set[1])) {
        st.limiter.set(set[1], { count: 0, expires: Date.now() + 600000 });
        created = "OK";
      }
      const entry = st.limiter.get(set[1]);
      entry.count++;
      return json([{ result: created }, { result: entry.count }]);
    }
  }
  if (current.storage && (u === "https://kv.test" || u === "https://db.test/rest/v1/rpc/sos_sipiteno_pg")) {
    const st = current.storage;
    const body = JSON.parse(opts.body);
    if (u === "https://kv.test") {
      if (st.commands) st.commands.push(body);
      if (body[0] === "PING") {
        st.pings = (st.pings || 0) + 1;
        if (st.ping === 522) return new Response("origin connection timed out", { status: 522 });
        if (st.fail) return json({ error: "storage unavailable" }, 500);
        return json({ result: "PONG" });
      }
      if (st.hang && body[0] !== "DEL") {
        if (body[0] === "SET") st.used.add(body[1]);
        return new Promise((_, reject) => {
          const timer = realSetTimeout(() => reject(new Error("test storage timeout")), 3500);
          timer.unref();
        });
      }
      if (st.http500 && "body" in st) return json(st.body, 500);
      if (st.fail) return json({ error: "storage unavailable" }, 500);
      st.inserts = (st.inserts || 0) + 1;
      if (st.failAfter && st.inserts > st.failAfter) return json({ error: "storage unavailable" }, 500);
      if (body[0] === "DEL") {
        st.used.delete(body[1]);
        return json({ result: 1 });
      }
      assert.equal(body[0], "SET");
      if (body[3] === "XX") return json({ result: "OK" });
      assert.equal(body[3], "NX");
      const key = body[1];
      if (st.used.has(key)) return json({ result: null });
      st.used.add(key);
      return json({ result: "OK" });
    }
    if (body.p_query.includes("INSERT INTO public.call_log")) {
      st.logs.push(body.p_params);
      if (st.logHang) return new Promise((_, reject) => {
        const timer = realSetTimeout(() => reject(new Error("test logging timeout")), 3500);
        timer.unref();
      });
      return json([]);
    }
    if (body.p_query === "SELECT 1 AS ok") {
      st.pings = (st.pings || 0) + 1;
      assert.deepEqual(body.p_params, []);
      if (st.ping === 522) return new Response("origin connection timed out", { status: 522 });
      if (st.ping === "throw") throw new Error("connection failed");
      if (st.ping === "invalid") return json([]);
      if (st.ping === "timeout") return new Promise((_, reject) => {
        const timer = realSetTimeout(() => reject(new Error("test ping timeout")), 3500);
        timer.unref();
      });
      return json([{ ok: 1 }]);
    }
    if (st.outageStatus && body.p_query.includes("public.billing_events")) {
      // Even a misleading body on a gateway error must not trigger fallback.
      return json({ code: "42501", message: "query_not_allowed" }, st.outageStatus);
    }
    if (st.fallbackFail && body.p_query.startsWith("INSERT INTO public.billing_events (event_id) VALUES")) {
      return json({ code: "unavailable" }, 500);
    }
    // P0: the 20270102 query registration is missing -> the RPC raises
    // query_not_allowed with errcode 42501. 'forbidden' uses the SAME errcode
    // and must NOT trigger the fallback.
    if (body.p_query.includes("NOT EXISTS") && (st.notAllowedNew || st.notAllowedForbidden)) {
      return json({ code: "42501", message: st.notAllowedNew ? "query_not_allowed" : "forbidden" }, 500);
    }
    // Retained write also unregistered (same VALUES form as the legacy insert).
    if (st.notAllowedValues && body.p_query.includes("INSERT INTO public.billing_events")) {
      return json({ code: "42501", message: "query_not_allowed" }, 500);
    }
    if (body.p_query.includes("VALUES ($1)")) st.legacyInserts = (st.legacyInserts || 0) + 1;
    if (st.markerFailure && /^(delivered|retained):/.test(String(body.p_params && body.p_params[0] || ""))) {
      const isInsert = body.p_query.startsWith("INSERT");
      if (st.markerFailure === "probe" && isInsert) return json({ code: "unavailable" }, 500);
      if (st.markerFailure === "invalid" && isInsert) return json([{ unexpected: true }]);
      if (st.markerFailure === "cleanup" && body.p_query.startsWith("DELETE")) return json({ code: "unavailable" }, 500);
    }
    if (body.p_query.startsWith("DELETE FROM public.billing_events") && body.p_query.includes("processed_at")) {
      assert.match(body.p_query, /interval '5 minutes'/);
      assert.equal(body.p_params.length, 3);
      if (st.fail) return json({ code: "unavailable" }, 500);
      const [pending, delivered, retained] = body.p_params;
      const age = st.ages && st.ages.get(pending);
      if (st.used.has(pending) && age > 300000 && !st.used.has(delivered) && !st.used.has(retained)) {
        st.used.delete(pending);
        st.ages.delete(pending);
        return json([{ event_id: pending }]);
      }
      return json([]);
    }
    if (body.p_query.startsWith("DELETE FROM public.billing_events")) {
      st.used.delete(body.p_params[0]);
      return json([]);
    }
    assert.match(body.p_query, /INSERT INTO public.billing_events/);
    st.inserts = (st.inserts || 0) + 1;
    if (st.failAfter && st.inserts > st.failAfter) return json({ code: "unavailable" }, 500);
    if (st.hang) {
      st.used.add(body.p_params[0]);
      return new Promise((_, reject) => {
        const timer = realSetTimeout(() => reject(new Error("test storage timeout")), 3500);
        timer.unref();
      });
    }
    if (st.fail) return json({ code: "unavailable" }, 500);
    if (body.p_query.startsWith("INSERT INTO public.billing_events (event_id) SELECT")) {
      assert.match(body.p_query, /WHERE NOT EXISTS/);
      assert.equal(body.p_params.length, 3);
      if (st.used.has(body.p_params[1]) || st.used.has(body.p_params[2])) return json([]);
    }
    const key = body.p_params[0];
    if (st.used.has(key)) return json([]);
    st.used.add(key);
    return json([{ event_id: key }]);
  }
  if (RPCS.includes(u.replace(/\/$/, "")) && opts.body) {
    const { method, params } = JSON.parse(opts.body);
    if (method === "eth_chainId") {
      if (current.scenario === "rpc-error") throw new Error("RPC offline");
      if (current.scenario === "chain-missing") return json({ result: null });
      return json({ result: current.scenario === "wrong-chain" ? "0x1" : "0x2105" });
    }
    if (method === "eth_getTransactionReceipt") {
      current.receiptCalls = (current.receiptCalls || 0) + 1;
      if (current.options.hang) return new Promise((_, reject) => {
        const timer = realSetTimeout(() => reject(new Error("test RPC timeout")), 1600);
        timer.unref();
      });
      if (["delayed", "delayed-reverted"].includes(current.scenario)) {
        if (current.visibleAt == null) current.visibleAt = Date.now();
      }
      if (current.scenario === "delayed" && Date.now() - current.visibleAt < 1500) return json({ result: null });
      if (current.scenario === "delayed-reverted" && Date.now() - current.visibleAt < 700) return json({ result: null });
      if (current.scenario === "not-found") {
        current.notFoundCalls = (current.notFoundCalls || 0) + 1;
        if (current.notFoundCalls === 1) return json({}, 404);
        if (current.notFoundCalls <= 3) return json({ error: { code: -32000, message: "transaction receipt not found" } });
      }
      if (current.scenario === "rpc-error") throw new Error("RPC offline");
      if (current.scenario === "empty") return json({ result: null });
      if (current.scenario === "receipt-malformed") return json({ result: { status: "0x1" } });
      if (current.scenario === "receipt-rpc-error") return json({ error: { code: -32000, message: "unavailable" } });
      if (current.scenario === "receipt-invalid-json") return new Response("not json", { status: 200 });
      if (current.scenario === "receipt-http-error") return new Response("unavailable", { status: 503 });
      assert.equal(String(params[0]).toLowerCase(), TX);
      return json({
        result: {
          status: ["reverted", "delayed-reverted"].includes(current.scenario) ? "0x0" : "0x1",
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
    if (optionsRecorderEnabled(current)) {
      current.forwarded = current.forwarded || [];
      current.forwarded.push(body.paymentPayload.payload);
    }
    current.requirements = body.paymentRequirements;
    if (u.endsWith("/verify")) {
      verifications++;
      if (current.options.verifyResponse !== undefined) return json(current.options.verifyResponse);
      if (current.options.verifyThrow) throw new Error("facilitator offline");
      if (current.options.unsigned) return json({ isValid: false, invalidReason: "invalid_signature" });
      return json({ isValid: true, payer: PAYER });
    }
    settlements++;
    if (current.options.settleTimeout) return json({ transportError: "facilitator_unavailable", success: false });
    clockOffset += current.options.elapsed || 0;
    const result = {
      success: combinedSuccess ? combinedSuccess.value : true,
      transaction: TX,
      network: current.scenario === "facilitator-wrong-chain" ? "eip155:1" : body.paymentRequirements.network,
      payer: PAYER,
    };
    if (current.options.alias) {
      delete result.transaction;
      result[current.options.alias] = current.options.tx || TX;
    }
    if (current.options.reportedNetwork) result.network = current.options.reportedNetwork;
    return json(result);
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


async function signPayment(p, network) {
  const chainId = network === "eip155:56" || network === "bsc" ? 56 : network === "eip155:42220" || network === "celo" ? 42220 : 8453;
  const inner = p.payload || {};
  try {
    if (inner.permit2Authorization && !inner.authorization) {
      const a = inner.permit2Authorization;
      inner.signature = await PAYER_ACCOUNT.signTypedData({
        domain: { name: "Permit2", chainId, verifyingContract: PERMIT2_SPENDER },
        types: {
          PermitWitnessTransferFrom: [
            { name: "permitted", type: "TokenPermissions" },
            { name: "spender", type: "address" },
            { name: "nonce", type: "uint256" },
            { name: "deadline", type: "uint256" },
            { name: "witness", type: "Witness" },
          ],
          TokenPermissions: [{ name: "token", type: "address" }, { name: "amount", type: "uint256" }],
          Witness: [{ name: "to", type: "address" }, { name: "validAfter", type: "uint256" }],
        },
        primaryType: "PermitWitnessTransferFrom",
        message: {
          permitted: { token: a.permitted.token, amount: BigInt(a.permitted.amount) },
          spender: a.spender,
          nonce: BigInt(a.nonce),
          deadline: BigInt(a.deadline),
          witness: { to: a.witness.to, validAfter: BigInt(a.witness.validAfter) },
        },
      });
    } else if (inner.authorization) {
      const a = inner.authorization;
      const nonce = String(a.nonce).startsWith("0x") ? BigInt(a.nonce) : BigInt(a.nonce);
      inner.signature = await PAYER_ACCOUNT.signTypedData({
        domain: { name: chainId === 42220 ? "USDC" : "USD Coin", version: "2", chainId, verifyingContract: chainId === 42220 ? USDC_CELO : USDC },
        types: {
          TransferWithAuthorization: [
            { name: "from", type: "address" },
            { name: "to", type: "address" },
            { name: "value", type: "uint256" },
            { name: "validAfter", type: "uint256" },
            { name: "validBefore", type: "uint256" },
            { name: "nonce", type: "bytes32" },
          ],
        },
        primaryType: "TransferWithAuthorization",
        message: {
          from: a.from,
          to: a.to,
          value: BigInt(a.value),
          validAfter: BigInt(a.validAfter),
          validBefore: BigInt(a.validBefore),
          nonce: "0x" + nonce.toString(16).padStart(64, "0"),
        },
      });
    }
  } catch {
    // Leave the placeholder signature when the mutated payload cannot be signed.
  }
}

function payment(amount = "5000", network = "eip155:8453", permit2 = false) {
  return {
    x402Version: 2,
    accepted: { scheme: "exact", network, amount, asset: USDC, payTo: PAYTO },
    payload: permit2
      ? { signature: "0x00", permit2Authorization: { from: PAYER, spender: PERMIT2_SPENDER, nonce: "0x01", deadline: "9999999999", permitted: { token: USDC, amount }, witness: { to: PAYTO, validAfter: "0" } } }
      : { signature: "0x00", authorization: { from: PAYER, to: PAYTO, value: amount, validAfter: "0", validBefore: "9999999999", nonce: "0x01" } },
  };
}
const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
const lookup = async () => [{ address: "8.8.8.8", family: 4 }];

const realNow = Date.now;
const realSetTimeout = globalThis.setTimeout;
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;
// Repeated negative cases advance a virtual clock; other tests use real time.
globalThis.setTimeout = (fn, ms, ...args) => {
  if (current.fast && fn && fn.name === "finishSettlementReceiptWait") {
    const state = current;
    return realSetTimeout(() => {
      clockOffset += ms;
      state.waits.push(ms);
      fn(...args);
    }, 0);
  }
  return realSetTimeout(fn, ms, ...args);
};

function storageEnv(st) {
  if (!st) return {};
  return st.kind === "kv"
    ? { KV_REST_API_URL: "https://kv.test", KV_REST_API_TOKEN: "test-token" }
    : { SOS_SUPABASE_URL: "https://db.test", SOS_SUPABASE_KEY: "test-key", SOS_DB_KEY: "test-db-key" };
}

async function call(gate, scenario, options = {}) {
  current = { scenario, options, fast: options.fast !== false, waits: [], storage: options.storage, timeline: options.timeline };
  settlements = 0;
  verifications = 0;
  const res = response();
  const network = options.network || "eip155:8453";
  const p = payment(gate === "store" || gate === "mcp-store" ? "50000" : gate === "research" ? "50000000" : "5000", network, options.permit2);
  if (options.extraInner) Object.assign(p.payload, options.extraInner);
  if (options.mutateInner) options.mutateInner(p.payload);
  if (!options.unsigned) await signPayment(p, network);
  if (options.signature) {
    p.payload.signature = typeof options.signature === "function" ? options.signature(p.payload.signature) : options.signature;
  }
  const headers = { "payment-signature": Buffer.from(JSON.stringify(p)).toString("base64"), ...(options.headers || {}) };
  const deps = { fetch: mockFetch, env: { ...(options.env || env), ...storageEnv(options.storage) }, lookup };
  if (options.env) Object.assign(process.env, options.env);
  Object.assign(process.env, storageEnv(options.storage));
  try {
    if (gate === "http") {
      await servePaid(options.tool || tool, { method: "GET", url: tool.path, headers, query: {} }, res, deps);
    } else if (gate === "store") {
      await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers, query: { domain: "mudwtr.com" } }, res, deps);
    } else if (gate === "research") {
      await researchList({ method: "GET", url: "/api/research-list", headers, query: {} }, res);
    } else if (gate === "mcp-store") {
      const out = await callPaidTool("store_check", { domain: "mudwtr.com" }, { "x402/payment": p }, deps);
      return { mcp: out };
    } else if (gate === "mcp") {
      const out = await callPaidTool("iban_check", { iban: "GB29NWBK60161331926819" }, { "x402/payment": p }, deps);
      return { mcp: out };
    }
  } finally {
    process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
    for (const key of Object.keys(storageEnv(options.storage))) delete process.env[key];
    clockOffset = 0;
  }
  return { res };
}

let passed = 0, failed = 0;
const { resetVerifyFailLimiterForTests, VERIFY_FAIL_LIMIT, VERIFY_FAIL_LIMIT_UNKNOWN, VERIFY_FAIL_WINDOW_SECONDS } = await import("../api/_lib/verify-fail-limit.mjs");
async function check(name, fn) {
  try {
    resetVerifyFailLimiterForTests();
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
    current = { scenario, requirements: req, options: {}, waits: [] };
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

function assertWithheld(res) {
  assert.equal(res.code, 503, JSON.stringify(res.body));
  assert.equal(res.body.charged, "unknown");
  assert.match(res.body.note, /do not re-sign/);
  assert.equal(res.h["payment-response"], undefined);
  assert.equal(res.h["x-payment-response"], undefined);
  assert.equal(res.h["payment-required"], undefined);
  assert.equal(res.h["x-sipi-receipt-sig"], undefined);
  assert.ok(!JSON.stringify(res.body).includes("paid-content"));
}
const newStorage = (kind) => ({ kind, used: new Set(), logs: [] });

for (const gate of ["http", "store", "research"]) {
  await check(gate + ": receipt appearing after 1.5 seconds is accepted", async () => {
    const start = realNow();
    const { res } = await call(gate, "delayed", { fast: gate !== "http" });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.equal(settlements, 1);
    if (gate === "http") {
      assert.ok(realNow() - start >= 1500);
      assert.ok(realNow() - start < 7000);
    } else {
      assert.deepEqual(current.waits, [250, 500, 1000]);
    }
  });

  await check(gate + ": receipt that never appears returns 503 within budget", async () => {
    const start = Date.now();
    const { res } = await call(gate, "empty", { fast: gate !== "http" });
    assertWithheld(res);
    assert.equal(res.body.code, "settlement_unknown");
    assert.equal(res.body.transaction, TX);
    const elapsed = gate === "http" ? Date.now() - start : current.waits.reduce((a, b) => a + b, 0);
    assert.ok(elapsed >= 6750, String(elapsed));
    assert.ok(elapsed <= 8500, String(elapsed));
    if (gate !== "http") assert.deepEqual(current.waits.slice(0, 4), [250, 500, 1000, 1500]);
  });

  await check(gate + ": polling stops early when the function has little time left", async () => {
    const { res } = await call(gate, "empty", { elapsed: 24000 });
    assertWithheld(res);
    const waited = current.waits.reduce((a, b) => a + b, 0);
    assert.ok(waited > 0 && waited <= 3000, String(waited));
    const expired = await call(gate, "correct", { elapsed: 28000 });
    assertWithheld(expired.res);
    assert.equal(current.receiptCalls || 0, 0);
  });

  await check(gate + ": hanging RPC cannot exceed the remaining function time", async () => {
    const start = realNow();
    const { res } = await call(gate, "correct", { elapsed: 26800, hang: true });
    assertWithheld(res);
    assert.ok(realNow() - start < 1500, String(realNow() - start));
  });

  await check(gate + ": reverted receipt is final", async () => {
    const { res } = await call(gate, "reverted");
    assertWithheld(res);
    assert.equal(res.body.detail, "transaction_failed");
    assert.equal(current.receiptCalls, 1);
    assert.deepEqual(current.waits, []);
    const delayed = await call(gate, "delayed-reverted");
    assertWithheld(delayed.res);
    assert.equal(delayed.res.body.detail, "transaction_failed");
    assert.deepEqual(current.waits, [250, 500]);
  });

  await check(gate + ": not-found receipts are retried", async () => {
    const { res } = await call(gate, "not-found");
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.deepEqual(current.waits, [250]);
  });

  for (const alias of ["transaction", "txHash", "transaction_hash"]) {
    await check(gate + ": accepts Base network alias and hash in " + alias, async () => {
      const { res } = await call(gate, "correct", { alias, reportedNetwork: "base" });
      assert.equal(res.code, 200, JSON.stringify(res.body));
      const header = res.h["payment-response"] || res.h["x-payment-response"];
      assert.equal(JSON.parse(Buffer.from(header, "base64").toString()).transaction, TX);
      const failedReceipt = await call(gate, "empty", { alias, elapsed: 28000 });
      assertWithheld(failedReceipt.res);
      assert.equal(failedReceipt.res.body.transaction, TX);
    });
  }

  await check(gate + ": uses the configured payment recipient", async () => {
    const options = {
      configured: OTHER,
      env: { SIPI_X402_PAY_TO_WALLET: OTHER },
    };
    const { res } = await call(gate, "correct", options);
    assert.equal(res.code, 200, JSON.stringify(res.body));
    const wrong = await call(gate, "wrong-payto", options);
    assertWithheld(wrong.res);
    assert.equal(wrong.res.body.detail, "transfer_not_found");
  });

  for (const kind of ["kv", "postgres"]) {
    await check(gate + ": " + kind + " rejects replayed transactions across payment routes", async () => {
      const storage = newStorage(kind);
      const invalidFirst = await call(gate, "none", { storage });
      assertWithheld(invalidFirst.res);
      // The nonce is reserved before settle, so a settled payment whose receipt
      // does not prove the transfer keeps its reservation.
      assert.equal(storage.used.size, kind === "postgres" ? 2 : 1);
      storage.used.clear();
      const first = await call(gate, "correct", { storage });
      assert.equal(first.res.code, 200, JSON.stringify(first.res.body));
      assert.equal(storage.used.size, kind === "postgres" ? 4 : 2);
      const repeated = await call(gate, "correct", { storage });
      assert.equal(repeated.res.code, 503, JSON.stringify(repeated.res.body));
      assert.equal(repeated.res.body.charged, false);
      assert.equal(repeated.res.body.detail, "transaction_already_used");
      assert.equal(settlements, 0);
      const other = gate === "http" ? "research" : "http";
      const cross = await call(other, "correct", { storage, alias: "txHash", tx: "0x" + "A".repeat(64) });
      assert.equal(cross.res.code, 503, JSON.stringify(cross.res.body));
      assert.equal(cross.res.body.charged, false);
      assert.equal(cross.res.body.detail, "transaction_already_used");
    });

    await check(gate + ": " + kind + " storage failure fails closed", async () => {
      const storage = newStorage(kind);
      storage.fail = true;
      const { res } = await call(gate, "correct", { storage });
      assert.equal(res.code, 503, JSON.stringify(res.body));
      assert.equal(res.body.charged, false, JSON.stringify(res.body));
      assert.equal(res.body.detail, "replay_store_unavailable");
      assert.equal(settlements, 0);
    });
  }
}

await check("MCP: rejects a replayed transaction", async () => {
  const storage = newStorage("kv");
  const first = await call("mcp", "correct", { storage });
  assert.equal(first.mcp.isError, undefined, JSON.stringify(first.mcp));
  const repeated = await call("mcp", "correct", { storage });
  assert.equal(repeated.mcp.isError, true);
  assert.equal(repeated.mcp.structuredContent.http_status, 503);
  assert.equal(repeated.mcp.structuredContent.charged, false);
  assert.equal(repeated.mcp._meta, undefined);
});

await check("MCP outer request: time spent before the paid call limits polling", async () => {
  const signedOuter = payment();
  await signPayment(signedOuter, "eip155:8453");
  const { default: mcpHandler } = await import("../api/mcp-x402.mjs");
  current = { scenario: "empty", options: {}, fast: true, waits: [] };
  const req = {
    method: "POST",
    headers: { "content-type": "application/json" },
    query: {},
    body: {
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": signedOuter } },
    },
  };
  const res = response();
  await mcpHandler(req, res, { fetch: mockFetch, env, lookup, requestStartedAt: Date.now() - 28000 });
  assert.equal(res.body?.result?.structuredContent?.http_status, 503, JSON.stringify(res.body));
  assert.equal(current.receiptCalls || 0, 0, JSON.stringify(res.body));
});

await check("research: records a failed settlement proof", async () => {
  const storage = newStorage("postgres");
  const { res } = await call("research", "none", { storage, alias: "txHash" });
  assertWithheld(res);
  assert.equal(storage.logs.length, 1, JSON.stringify(storage.logs));
  const log = storage.logs[0];
  assert.equal(log[0], "/api/research-list");
  assert.equal(log[1], 503);
  assert.equal(log[2], "settlement_unverified");
  assert.equal(log[4], "eip155:8453");
  assert.equal(log[5], TX);
});

await check("research: hanging storage and logging still return 503", async () => {
  const storage = newStorage("postgres");
  storage.hang = true;
  storage.logHang = true;
  const start = realNow();
  const { res } = await call("research", "correct", { storage, elapsed: 25500 });
  assert.equal(res.code, 503, JSON.stringify(res.body));
  assert.equal(res.body.charged, false, JSON.stringify(res.body));
  assert.equal(settlements, 0);
  assert.ok(realNow() - start < 4000, String(realNow() - start));
});

await check("paid functions have an explicit matching maxDuration", async () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  for (const file of ["api/research-list.mjs", "api/x402/[tool].mjs", "api/x402-store-check.mjs", "api/mcp-x402.mjs", "api/mcp-lite.mjs"]) {
    assert.equal(config.functions[file]?.maxDuration, 30, file);
  }
});


// #149 forwards only signed inner fields. Its filter ignores a second authorization
// containing no signed fields; payer extraction must select the same authorization.
for (const gate of ["http", "store", "research", "mcp"]) {
  for (const permit2 of [false, true]) {
    const kind = permit2 ? "Permit2" : "EIP-3009";
    const otherKind = permit2 ? "authorization" : "permit2Authorization";
    await check(gate + ": " + kind + " ignores discarded second authorization and extra metadata", async () => {
      for (const discarded of [{}, { metadata: "ignored" }, { from: ["array"], permitted: {}, witness: { to: { nested: true } } }]) {
        const out = await call(gate, "correct", {
          permit2,
          extraInner: { [otherKind]: discarded, metadata: { buyer: true } },
          mutateInner: (inner) => {
            const signed = permit2 ? inner.permit2Authorization : inner.authorization;
            signed.owner = RELAYER;
            signed.spender = RELAYER;
            signed.metadata = { ignored: true };
          },
        });
        if (gate === "mcp") assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
        else assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
      }
    });

    await check(gate + ": " + kind + " rejects transfers from a payer other than the signed from", async () => {
      const out = await call(gate, "correct", {
        permit2,
        mutateInner: (inner) => {
          const signed = permit2 ? inner.permit2Authorization : inner.authorization;
          signed.from = OTHER;
          signed.owner = PAYER;
          signed.spender = PAYER;
        },
      });
      if (gate === "mcp") {
        assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
        assert.equal(out.mcp.structuredContent.http_status, 503);
        assert.equal(out.mcp.structuredContent.charged, "unknown");
      } else {
        assertWithheld(out.res);
        assert.equal(out.res.body.detail, "invalid_payer");
      }
    });
  }
}

for (const gate of ["http", "store", "research"]) {
  await check(gate + ": two signed authorization formats remain rejected", async () => {
    const { res } = await call(gate, "correct", {
      extraInner: { permit2Authorization: { from: PAYER, permitted: { token: USDC, amount: "5000" } } },
    });
    assertWithheld(res);
    assert.equal(res.body.detail, "invalid_payer");

    const missing = await call(gate, "correct", {
      permit2: true,
      mutateInner: (inner) => {
        delete inner.permit2Authorization.from;
        inner.permit2Authorization.owner = PAYER;
      },
    });
    assertWithheld(missing.res);
    assert.equal(missing.res.body.detail, "invalid_payer");
  });
}


for (const gate of ["http", "mcp", "store", "mcp-store", "research"]) {
  const isMcp = gate === "mcp" || gate === "mcp-store";
  const accepted = (out) => {
    if (isMcp) {
      assert.ok(out.mcp, JSON.stringify(out));
      assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
    } else assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
  };
  const rejected = (out, detail) => {
    if (isMcp) {
      assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
      assert.equal(out.mcp.structuredContent.http_status, 503, JSON.stringify(out.mcp));
      assert.equal(out.mcp.structuredContent.charged, detail === "transaction_already_used" || detail === "replay_store_unavailable" ? false : "unknown");
      assert.equal(out.mcp.structuredContent.detail, detail, JSON.stringify(out.mcp));
      assert.equal(out.mcp._meta, undefined);
    } else if (detail === "replay_store_unavailable" || detail === "transaction_already_used") {
      assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
      assert.equal(out.res.body.charged, false, JSON.stringify(out.res.body));
      assert.equal(out.res.body.detail, detail, JSON.stringify(out.res.body));
    } else {
      assertWithheld(out.res);
      assert.equal(out.res.body.detail, detail, JSON.stringify(out.res.body));
    }
  };

  for (const permit2 of [false, true]) {
    const kind = permit2 ? "Permit2" : "EIP-3009";
    const primary = permit2 ? "permit2Authorization" : "authorization";
    const companion = permit2 ? "authorization" : "permit2Authorization";
    await check(gate + ": QA " + kind + " with junk companion authorization delivers content", async () => {
      for (const junk of [
        {},
        { extra: "BUYER-unused" },
        { from: ["array"], permitted: {}, witness: { to: { nested: true } } },
        { from: null, to: false, nested: { metadata: true } },
      ]) {
        const out = await call(gate, "correct", {
          permit2,
          extraInner: { [companion]: junk },
          recordForwarded: true,
        });
        accepted(out);
        assert.equal(settlements, 1);
        assert.ok(current.forwarded.length >= 2);
        for (const forwarded of current.forwarded) {
          assert.equal(forwarded[primary].from, PAYER);
          assert.equal(forwarded[companion], undefined);
        }
      }
    });

    await check(gate + ": QA " + kind + " rejects two real authorizations and mismatched payers", async () => {
      const second = permit2
        ? { from: PAYER, to: PAYTO, value: "5000", nonce: "0x01" }
        : { from: PAYER, permitted: { token: USDC, amount: "5000" }, witness: { to: PAYTO } };
      rejected(await call(gate, "correct", {
        permit2,
        extraInner: { [companion]: second },
      }), "invalid_payer");
      rejected(await call(gate, "correct", {
        permit2,
        extraInner: { [companion]: { extra: "BUYER-unused" } },
        mutateInner: (inner) => { inner[primary].from = OTHER; },
      }), "invalid_payer");
      rejected(await call(gate, "wrong-payer", {
        permit2,
        extraInner: { [companion]: { extra: "BUYER-unused" } },
      }), "transfer_not_found");
      rejected(await call(gate, "correct", {
        permit2,
        mutateInner: (inner) => {
          for (const key of Object.keys(inner)) delete inner[key];
          inner[primary] = { extra: "BUYER-unused" };
        },
      }), "invalid_payer");
    });
  }

  await check(gate + ": KV HTTP 500 without an error field is replay_store_unavailable", async () => {
    const storage = newStorage("kv");
    storage.http500 = true;
    storage.body = {};
    rejected(await call(gate, "correct", { storage }), "replay_store_unavailable");
    assert.equal(storage.used.size, 0);
    storage.http500 = false;
    accepted(await call(gate, "correct", { storage }));
    rejected(await call(gate, "correct", { storage }), "transaction_already_used");
  });
}


function assertNotCharged(out, gate) {
  if (gate === "mcp" || gate === "mcp-store") {
    assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.http_status, 503, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.charged, false, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.detail, "replay_store_unavailable");
    assert.equal(out.mcp._meta, undefined);
  } else {
    assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
    assert.equal(out.res.body.charged, false, JSON.stringify(out.res.body));
    assert.equal(out.res.body.detail, "replay_store_unavailable", JSON.stringify(out.res.body));
    assert.equal(out.res.h["payment-response"], undefined);
    assert.equal(out.res.h["x-payment-response"], undefined);
    assert.ok(!JSON.stringify(out.res.body).includes("paid-content"));
  }
  assert.equal(settlements, 0, "settle must not run");
  assert.equal(verifications, 0, "verify must not run");
}

const partialSos = { SOS_SUPABASE_URL: "https://db.test", SOS_SUPABASE_KEY: "test-key" };

for (const gate of ["http", "mcp", "store", "mcp-store", "research"]) {
  for (const vercel of ["production", "preview"]) {
    for (const [label, extra] of [["no store", {}], ["partial store", partialSos]]) {
      await check(gate + ": " + vercel + " with " + label + " refuses before verify and settle", async () => {
        const saved = process.env.VERCEL_ENV;
        process.env.VERCEL_ENV = vercel;
        const savedPartial = {};
        for (const [k, v] of Object.entries(extra)) { savedPartial[k] = process.env[k]; process.env[k] = v; }
        try {
          const out = await call(gate, "correct", { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: vercel, ...extra } });
          assertNotCharged(out, gate);
        } finally {
          if (saved === undefined) delete process.env.VERCEL_ENV;
          else process.env.VERCEL_ENV = saved;
          for (const k of Object.keys(extra)) {
            if (savedPartial[k] === undefined) delete process.env[k];
            else process.env[k] = savedPartial[k];
          }
        }
      });
    }
  }

  await check(gate + ": runtime store failure refuses before settle", async () => {
    const storage = newStorage("postgres");
    storage.fail = true;
    const out = await call(gate, "correct", { storage });
    assert.equal(settlements, 0);
    assertNotCharged(out, gate);
    if (gate === "mcp" || gate === "mcp-store") {
      assert.equal(out.mcp.structuredContent.detail, "replay_store_unavailable");
    } else {
      assert.equal(out.res.body.detail, "replay_store_unavailable", JSON.stringify(out.res.body));
    }
  });

  await check(gate + ": local with no VERCEL_ENV and no replay store still delivers", async () => {
    const saved = process.env.VERCEL_ENV;
    delete process.env.VERCEL_ENV;
    try {
      const out = await call(gate, "correct");
      assert.equal(settlements, 1);
      if (gate === "mcp" || gate === "mcp-store") assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
      else assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
    } finally {
      if (saved === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = saved;
    }
  });
}

async function withVercel(vercel, fn) {
  const saved = process.env.VERCEL_ENV;
  if (vercel === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = vercel;
  try {
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = saved;
  }
}

for (const gate of ["http", "mcp", "store", "mcp-store", "research"]) {
  const isMcp = gate === "mcp" || gate === "mcp-store";
  const vercelEnv = (vercel) => ({ SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: vercel });

  for (const [vercel, ping] of [["production", 522], ["preview", 522], ["production", "timeout"]]) {
    await check(gate + ": " + vercel + " replay store ping " + ping + " refuses before verify and settle", async () => {
      await withVercel(vercel, async () => {
        const storage = newStorage("postgres");
        storage.fail = true;
        if (ping === "timeout") { storage.fail = false; storage.hang = true; }
        const started = realNow();
        const out = await call(gate, "correct", { storage, env: vercelEnv(vercel) });
        assertNotCharged(out, gate);
        assert.equal(storage.pings || 0, 0);
        assert.equal(storage.used.size, 0);
        if (ping === "timeout") {
          const elapsed = realNow() - started;
          assert.ok(elapsed >= 1400 && elapsed < 3000, "ping timeout elapsed " + elapsed);
        }
      });
    });
  }

  await check(gate + ": replay store ping ok settles and delivers once", async () => {
    await withVercel("production", async () => {
      for (const kind of ["postgres", "kv"]) {
        const storage = newStorage(kind);
        const out = await call(gate, "correct", { storage, env: vercelEnv("production") });
        assert.ok((storage.used.size >= 1), kind);
        assert.equal(verifications, 1, kind);
        assert.equal(settlements, 1, kind);
        assert.equal(storage.used.size, kind === "postgres" ? 4 : 2, kind);
        if (isMcp) assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
        else assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
      }
    });
  });

  await check(gate + ": healthy ping then claim failure keeps the post-settle backstop", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.fail = true;
      const out = await call(gate, "correct", { storage, env: vercelEnv("production") });
      assert.equal(settlements, 0);
      assertNotCharged(out, gate);
    });
  });
}

await check("KV replay store ping failure refuses before verify and settle", async () => {
  await withVercel("preview", async () => {
    const storage = newStorage("kv");
    storage.fail = true;
    const out = await call("http", "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "preview" } });
    assertNotCharged(out, "http");
    assert.equal(storage.pings || 0, 0);
  });
});

for (const ping of ["throw", "invalid"]) {
  await check("replay store ping " + ping + " refuses before verify and settle", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.fail = true;
        if (ping === "timeout") { storage.fail = false; storage.hang = true; }
      const out = await call("http", "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
      assertNotCharged(out, "http");
      assert.equal(storage.pings || 0, 0);
    });
  });
}

await check("local with a configured store does not add a health ping", async () => {
  await withVercel(undefined, async () => {
    const storage = newStorage("postgres");
    const out = await call("http", "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
    assert.equal(storage.pings || 0, 0);
    assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
  });
});


const { default: mcpLite } = await import("../api/mcp-lite.mjs");

async function callLite(storage, envExtra = {}, options = {}) {
  current = { scenario: "correct", options, fast: true, waits: [], storage, timeline: options.timeline };
  settlements = 0;
  verifications = 0;
  const saved = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  Object.assign(process.env, storageEnv(storage));
  const res = response();
  const litePayment = payment();
  await signPayment(litePayment, "eip155:8453");
  if (options.signature) litePayment.payload.signature = options.signature;
  try {
    await mcpLite({
      method: "POST",
      headers: { "content-type": "application/json" },
      query: {},
      body: {
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": litePayment } },
      },
    }, res, { fetch: mockFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production", ...storageEnv(storage), ...envExtra }, lookup });
  } finally {
    if (saved === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = saved;
    for (const key of Object.keys(storageEnv(storage))) delete process.env[key];
  }
  return res;
}

for (const gate of ["http", "mcp", "store", "mcp-store", "research"]) {
  for (const kind of ["postgres", "kv"]) {
    for (const mode of ["fail", "500", "hang"]) {
      await check(gate + ": " + kind + " reserve " + mode + " refuses before settle", async () => {
        await withVercel("production", async () => {
          const storage = newStorage(kind);
          if (mode === "hang") storage.hang = true;
          else if (mode === "500") { storage.http500 = true; storage.body = {}; storage.fail = kind === "postgres"; }
          else storage.fail = true;
          if (mode === "500" && kind === "postgres") storage.fail = true;
          const started = realNow();
          const out = await call(gate, "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
          assertNotCharged(out, gate);
          assert.equal(settlements, 0, kind + " " + mode);
          assert.equal(verifications, 0, kind + " " + mode);
          if (mode === "hang") assert.ok(realNow() - started < 3000, "hang elapsed " + (realNow() - started));
        });
      });
    }

    await check(gate + ": " + kind + " post-settle tx claim failure still delivers", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        storage.failAfter = 2;
        const out = await call(gate, "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
        assert.equal(settlements, 1, JSON.stringify(out.res && out.res.body || out.mcp));
        if (gate === "mcp" || gate === "mcp-store") assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
        else {
          assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
          assert.ok(JSON.stringify(out.res.body).includes("paid-content") || gate === "store" || gate === "research");
        }
      });
    });
  }
}

for (const kind of ["postgres", "kv"]) {
  await check("mcp-lite: " + kind + " reserve failure refuses before settle", async () => {
    const storage = newStorage(kind);
    storage.fail = true;
    const res = await callLite(storage);
    const content = res.body && res.body.result && res.body.result.structuredContent;
    assert.equal(settlements, 0, JSON.stringify(res.body));
    assert.equal(content && content.charged, false, JSON.stringify(res.body));
    assert.equal(content && content.detail, "replay_store_unavailable", JSON.stringify(res.body));
  });
  await check("mcp-lite: " + kind + " healthy reserve delivers", async () => {
    const storage = newStorage(kind);
    const res = await callLite(storage);
    assert.equal(settlements, 1, JSON.stringify(res.body));
    assert.equal(res.body?.result?.isError, undefined, JSON.stringify(res.body));
  });
}

for (const gate of ["http", "mcp", "store", "mcp-store"]) {
  for (const network of ["eip155:56", "eip155:42220"]) {
    await check(gate + ": " + network + " reserve failure refuses before settle", async () => {
      await withVercel("production", async () => {
        const storage = newStorage("postgres");
        storage.fail = true;
        const out = await call(gate, "correct", { storage, network, permit2: network === "eip155:56", env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production", X402_CELO_API_KEY: "test-celo" } });
        assertNotCharged(out, gate);
        assert.equal(settlements, 0);
      });
    });
  }
}

await check("Vercel with unset VERCEL_ENV and no store fails closed", async () => {
  const savedEnv = process.env.VERCEL_ENV;
  const savedVercel = process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.VERCEL = "1";
  try {
    const out = await call("http", "correct", { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL: "1" } });
    assertNotCharged(out, "http");
    assert.equal(settlements, 0);
  } finally {
    if (savedEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = savedEnv;
    if (savedVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = savedVercel;
  }
});

await check("Vercel with custom VERCEL_ENV and no store fails closed", async () => {
  const savedEnv = process.env.VERCEL_ENV;
  const savedVercel = process.env.VERCEL;
  process.env.VERCEL_ENV = "custom-staging";
  process.env.VERCEL = "1";
  try {
    const out = await call("http", "correct", { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL: "1", VERCEL_ENV: "custom-staging" } });
    assertNotCharged(out, "http");
    assert.equal(settlements, 0);
  } finally {
    if (savedEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = savedEnv;
    if (savedVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = savedVercel;
  }
});

await check("explicit development may fail open without a store", async () => {
  await withVercel("development", async () => {
    const out = await call("http", "correct", { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "development" } });
    assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
  });
});

await check("reserve timeout aborts the store fetch", async () => {
  const { reserveReplaySlot } = await import("../api/_lib/settlement-transfer-proof.mjs");
  let aborted = false;
  const fetchImpl = (url, opts = {}) => new Promise((resolve, reject) => {
    const timer = realSetTimeout(() => resolve(json([{ event_id: "late" }])), 4000);
    if (opts.signal) opts.signal.addEventListener("abort", () => { aborted = true; clearTimeout(timer); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); });
  });
  const started = realNow();
  const result = await reserveReplaySlot({
    payload: await (async () => { const p = payment(); await signPayment(p, "eip155:8453"); return p; })(),
    requirements: { network: "eip155:8453", asset: USDC, extra: { name: "USD Coin", version: "2" } },
    env: { VERCEL_ENV: "production", SOS_SUPABASE_URL: "https://db.test", SOS_SUPABASE_KEY: "k", SOS_DB_KEY: "d" },
    fetch: fetchImpl,
  });
  assert.equal(result.state, "unavailable");
  assert.ok(realNow() - started < 3000);
  assert.equal(aborted, true);
});


await check("invalid local signature is 402 and writes no reservation", async () => {
  await withVercel("production", async () => {
    for (const kind of ["postgres", "kv"]) {
      const storage = newStorage(kind);
      const timeline = [];
      const out = await call("http", "correct", { unsigned: true, timeline, storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
      assert.equal(out.res.code, 402, JSON.stringify(out.res.body));
      assert.equal(storage.used.size, 0, kind);
      assert.equal(settlements, 0);
      assert.equal(verifications, 1);
      assert.deepEqual(timeline.map((e) => e.type), ["verify"]);
    }
  });
});

await check("canonical nonce and network share one reservation key", async () => {
  const { canonicalNonce, canonicalNetwork } = await import("../api/_lib/settlement-transfer-proof.mjs");
  assert.equal(canonicalNonce("0x01"), canonicalNonce("0x1"));
  assert.equal(canonicalNonce("0x01"), canonicalNonce("1"));
  assert.equal(canonicalNonce("0x01"), "0x" + "0".repeat(63) + "1");
  assert.equal(canonicalNetwork("base"), "eip155:8453");
  assert.equal(canonicalNetwork("bsc"), "eip155:56");
  assert.equal(canonicalNetwork("celo"), "eip155:42220");
});

await check("reserve timeout deletes a committed reservation", async () => {
  await withVercel("production", async () => {
    const storage = newStorage("postgres");
    storage.hang = true;
    const out = await call("http", "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
    assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
    assert.equal(out.res.body.charged, false);
    assert.equal(settlements, 0);
    assert.equal(storage.used.size, 0, "timeout must delete the reservation");
  });
});

await check("KV pending reservation uses a short expiry", async () => {
  const storage = newStorage("kv");
  storage.seen = [];
  const original = mockFetch;
  // The mock records commands through storage.commands if present.
  storage.commands = [];
  await withVercel("production", async () => {
    const out = await call("http", "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
    assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
  });
  assert.ok(storage.commands.some((c) => c[0] === "SET" && c[2] === "pending" && c.includes(120)), JSON.stringify(storage.commands));
  assert.ok(storage.commands.some((c) => c[0] === "SET" && c[2] === "delivered" && c.includes("XX") && c.includes(604800)), JSON.stringify(storage.commands));
});


for (const gate of ["http", "store", "research"]) {
  for (const kind of ["postgres", "kv"]) {
    await check(gate + ": " + kind + " uncertain settle keeps the reservation", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        const out = await call(gate, "correct", { storage, settleTimeout: true, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
        assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
        assert.equal(out.res.body.charged, "unknown", JSON.stringify(out.res.body));
        assert.ok(storage.used.size >= 1, kind + " reservation kept");
        const retry = await call(gate, "correct", { storage, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" } });
        assert.equal(retry.res.code, 503, JSON.stringify(retry.res.body));
        assert.equal(retry.res.body.detail, "transaction_already_used", JSON.stringify(retry.res.body));
        assert.equal(settlements, 0);
      });
    });
  }
}


const contractSignature = "0x" + "31".repeat(32) + "00".repeat(32) + "1b";
const wrapped6492Signature = (() => {
  const word = (n) => BigInt(n).toString(16).padStart(64, "0");
  // abi.encode(factory, factoryCalldata, originalSignature) + EIP-6492 magic.
  return "0x" + word("0x1111111111111111111111111111111111111111")
    + word(96) + word(128)
    + word(0)
    + word(65) + "22".repeat(65) + "00".repeat(31)
    + "6492".repeat(16);
})();
const productionEnv = { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production", X402_CELO_API_KEY: "test-celo" };
const outputText = (out) => JSON.stringify(out.res ? out.res.body : out);

for (const gate of ["http", "mcp", "store", "mcp-store", "research", "mcp-lite"]) {
  for (const kind of ["postgres", "kv"]) {
    const run = async (storage, options) => {
      if (gate === "mcp-lite") {
        const signature = typeof options.signature === "function" ? options.signature(contractSignature) : options.signature;
        const res = await callLite(storage, {}, { ...options, signature });
        return { res, lite: true };
      }
      return await call(gate, "correct", { ...options, storage, env: productionEnv });
    };
    for (const [label, signature] of [["1271", contractSignature], ["6492", wrapped6492Signature]]) {
      await check(gate + ": " + kind + " EIP-" + label + " accepted via facilitator verify before reservation", async () => {
        await withVercel("production", async () => {
          const storage = newStorage(kind);
          const timeline = [];
          const out = await run(storage, { signature, timeline });
          assert.equal(settlements, 1, outputText(out));
          assert.equal(verifications, 1, outputText(out));
          assert.equal(timeline[0].type, "verify", JSON.stringify(timeline));
          assert.deepEqual(timeline[0].rows, []);
          assert.equal(timeline[0].signature, signature);
          assert.equal(timeline[1].type, "store", JSON.stringify(timeline));
          const settle = timeline.find((e) => e.type === "settle");
          assert.ok(settle && settle.rows.length > 0, JSON.stringify(timeline));
          assert.equal(settle.signature, signature);
          if (out.lite || out.mcp) {
            const result = out.lite ? out.res.body && out.res.body.result : out.mcp;
            assert.equal(result && result.isError, undefined, outputText(out));
          } else assert.equal(out.res.code, 200, outputText(out));
        });
      });
    }
    await check(gate + ": " + kind + " bad EIP-1271 rejected with no write", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        const timeline = [];
        const out = await run(storage, { signature: contractSignature, timeline, verifyResponse: { isValid: false, invalidReason: "invalid_signature" } });
        assert.equal(settlements, 0, outputText(out));
        assert.deepEqual(timeline.map((e) => e.type), ["verify"], outputText(out));
        assert.equal(storage.used.size, 0);
        assert.ok(outputText(out).includes("invalid_payment_signature"), outputText(out));
        if (!out.lite && out.res) assert.equal(out.res.code, 402, outputText(out));
      });
    });
    await check(gate + ": " + kind + " valid EOA reserves locally before its single verify", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        const timeline = [];
        const out = await run(storage, { timeline });
        assert.equal(settlements, 1, outputText(out));
        assert.equal(verifications, 1);
        const types = timeline.map((e) => e.type);
        assert.equal(types[0], "store", JSON.stringify(timeline));
        assert.ok(types.indexOf("verify") > 0 && types.indexOf("settle") > types.indexOf("verify"), JSON.stringify(timeline));
        assert.ok(timeline.find((e) => e.type === "verify").rows.length > 0);
      });
    });
  }
}

for (const gate of ["http", "mcp", "store", "mcp-store"]) {
  await check(gate + ": BSC and Celo contract signatures use facilitator verify", async () => {
    await withVercel("production", async () => {
      for (const network of ["eip155:56", "eip155:42220"]) {
        const storage = newStorage("postgres");
        const timeline = [];
        const out = await call(gate, "correct", { storage, network, permit2: network === "eip155:56", signature: contractSignature, timeline, env: productionEnv });
        assert.equal(settlements, 1, outputText(out));
        assert.equal(timeline[0].type, "verify", JSON.stringify(timeline));
        assert.equal(verifications, 1);
      }
    });
  });
}

await check("facilitator errors or a different verified payer do not reserve", async () => {
  await withVercel("production", async () => {
    for (const extra of [
      { verifyThrow: true },
      { verifyResponse: { transportError: "facilitator_unavailable" } },
      { verifyResponse: { isValid: "true", payer: PAYER } },
      { verifyResponse: { isValid: true, payer: OTHER } },
      { verifyResponse: null },
    ]) {
      const storage = newStorage("postgres");
      const timeline = [];
      const out = await call("http", "correct", { storage, signature: wrapped6492Signature, timeline, env: productionEnv, ...extra });
      assert.equal(out.res.code, 402, outputText(out));
      assert.deepEqual(timeline.map((e) => e.type), ["verify"]);
    }
    const storage = newStorage("postgres");
    const out = await call("http", "correct", { storage, signature: (sig) => sig + "00".repeat(40), timeline: [], env: productionEnv, verifyResponse: { isValid: false } });
    assert.equal(out.res.code, 402);
    assert.equal(verifications, 1);
    assert.equal(storage.used.size, 0);
  });
});

const testReservationKey = (scheme = "eip3009", network = "eip155:8453") =>
  "x402:reserve:" + network + ":" + scheme + ":" + PAYER + ":0x" + "0".repeat(63) + "1";

await check("postgres stale pending is deleted after five minutes and reserved again", async () => {
  await withVercel("production", async () => {
    const key = testReservationKey();
    const storage = newStorage("postgres");
    storage.used.add("pending:" + key);
    storage.ages = new Map([["pending:" + key, 299000]]);
    const fresh = await call("http", "correct", { storage, env: productionEnv });
    assert.equal(fresh.res.code, 503, outputText(fresh));
    assert.equal(fresh.res.body.detail, "transaction_already_used");
    assert.equal(settlements, 0);
    assert.ok(storage.used.has("pending:" + key));

    storage.ages.set("pending:" + key, 301000);
    const stale = await call("http", "correct", { storage, env: productionEnv });
    assert.equal(stale.res.code, 200, outputText(stale));
    assert.equal(settlements, 1);
    assert.ok(storage.used.has("delivered:" + key));
    assert.equal(storage.ages.has("pending:" + key), false);
  });
});

await check("postgres delivered payment stays used without a pending row", async () => {
  await withVercel("production", async () => {
    const key = testReservationKey();
    for (const withPending of [false, true]) {
      const storage = newStorage("postgres");
      storage.used.add("delivered:" + key);
      if (withPending) {
        storage.used.add("pending:" + key);
        storage.ages = new Map([["pending:" + key, 600000]]);
      }
      const before = [...storage.used];
      const out = await call("http", "correct", { storage, env: productionEnv });
      assert.equal(out.res.code, 503, outputText(out));
      assert.equal(out.res.body.detail, "transaction_already_used");
      assert.equal(settlements, 0);
      assert.deepEqual([...storage.used], before);
    }
  });
});

await check("postgres concurrent retries reclaim a stale reservation once", async () => {
  const { reserveBillingEvent } = await import("../api/_lib/billing-store.mjs");
  const storage = newStorage("postgres");
  const key = testReservationKey();
  storage.used.add("pending:" + key);
  storage.ages = new Map([["pending:" + key, 301000]]);
  current = { scenario: "correct", options: {}, storage };
  const results = await Promise.all([
    reserveBillingEvent(storageEnv(storage), key, mockFetch),
    reserveBillingEvent(storageEnv(storage), key, mockFetch),
  ]);
  assert.deepEqual(results.sort(), [false, true]);
});

for (const gate of ["http", "store", "research"]) {
  for (const kind of ["postgres", "kv"]) {
    await check(gate + ": " + kind + " uncertain settlement remains retained after expiry time", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        storage.commands = [];
        const out = await call(gate, "correct", { storage, settleTimeout: true, env: productionEnv });
        assert.equal(out.res.code, 503, outputText(out));
        if (kind === "postgres") {
          const key = testReservationKey();
          assert.ok(storage.used.has("retained:" + key));
          storage.ages = new Map([["pending:" + key, 3600000]]);
        } else {
          assert.ok(storage.commands.some((c) => c[0] === "SET" && c[2] === "settling" && c[3] === "XX" && c.length === 4), JSON.stringify(storage.commands));
          assert.equal(storage.commands.some((c) => c[0] === "DEL"), false);
        }
        const retry = await call(gate, "correct", { storage, env: productionEnv });
        assert.equal(retry.res.code, 503, outputText(retry));
        assert.equal(retry.res.body.detail, "transaction_already_used");
        assert.equal(settlements, 0);
      });
    });
    await check(gate + ": " + kind + " retention failure before settlement does not charge", async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        storage.failAfter = 1;
        const out = await call(gate, "correct", { storage, env: productionEnv });
        assert.equal(out.res.code, 503, outputText(out));
        assert.equal(out.res.body.charged, false);
        assert.equal(settlements, 0);
      });
    });
  }
}

await check("central release keeps uncertain settlements and still releases pre-settlement reservations", async () => {
  const { reserveReplaySlot, beginReplaySettlement, markReplaySettlementStarted, releaseReplaySlot, keepReservationForReconciliation } = await import("../api/_lib/settlement-transfer-proof.mjs");
  const { settleOutcomeUncertain } = await import("../api/_lib/x402-paid.mjs");
  for (const kind of ["postgres", "kv"]) {
    const storage = newStorage(kind);
    current = { scenario: "correct", options: {}, storage };
    const e = { ...productionEnv, ...storageEnv(storage) };
    const payload = payment();
    await signPayment(payload, "eip155:8453");
    const args = { payload, requirements: { network: "eip155:8453", asset: USDC }, env: e, fetch: mockFetch };
    const aborted = { transportError: "facilitator_unavailable", detail: "The operation was aborted due to timeout" };
    assert.equal(settleOutcomeUncertain(aborted), true);

    const before = await reserveReplaySlot(args);
    assert.equal(await beginReplaySettlement(before, e, mockFetch), true);
    // A deadline refusal before sending settle can still release the reservation.
    await releaseReplaySlot(before, e, mockFetch);
    assert.equal(before.state, "released");
    assert.equal(storage.used.size, 0);

    const during = await reserveReplaySlot(args);
    assert.equal(await beginReplaySettlement(during, e, mockFetch), true);
    markReplaySettlementStarted(during);
    await releaseReplaySlot(during, e, mockFetch);
    assert.equal(during.state, "reserved");
    keepReservationForReconciliation(during, aborted, PAYER);
    during.definiteFailure = true;
    await releaseReplaySlot(during, e, mockFetch);
    assert.equal(during.state, "reserved");
    assert.ok(storage.used.size > 0);
  }
});

await check("new postgres reservation queries are registered by the migration", async () => {
  const migration = readFileSync(new URL("../supabase/migrations/20270102_replay_reservation_queries.sql", import.meta.url), "utf8");
  await withVercel("production", async () => {
    const storage = newStorage("postgres");
    const key = testReservationKey();
    storage.used.add("pending:" + key);
    storage.ages = new Map([["pending:" + key, 301000]]);
    const timeline = [];
    await call("http", "correct", { storage, timeline, env: productionEnv });
    const queries = timeline.filter((e) => e.type === "store").map((e) => e.body);
    const registered = queries.filter((b) => b.p_query.includes("NOT EXISTS"));
    assert.equal(new Set(registered.map((b) => b.p_query)).size, 2);
    for (const b of registered) {
      const escaped = "'" + b.p_query.replaceAll("'", "''") + "'";
      assert.ok(migration.includes(escaped), b.p_query);
      assert.equal(b.p_params.length, 3);
    }
  });
});

// ---- P0: unregistered 20270102 queries fall back to the legacy insert ------
const fallbackEnv = () => ({ SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" });
const fallbackKey = () => testReservationKey();

const assertFallbackPaid = (out, gate) => {
  if (gate === "mcp" || gate === "mcp-store") {
    assert.equal(out.mcp.isError, undefined, JSON.stringify(out.mcp));
  } else assert.equal(out.res.code, 200, JSON.stringify(out.res.body));
};
const assertFallbackReplay = (out, gate) => {
  if (gate === "mcp" || gate === "mcp-store") {
    assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.http_status, 503, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.charged, false);
    assert.equal(out.mcp.structuredContent.detail, "transaction_already_used");
  } else {
    assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
    assert.equal(out.res.body.charged, false, JSON.stringify(out.res.body));
    assert.equal(out.res.body.detail, "transaction_already_used", JSON.stringify(out.res.body));
  }
};

for (const gate of ["http", "mcp", "store", "mcp-store", "research"]) {
  await check(gate + ": unregistered reservation queries fall back, settle exactly once, replay is already_used", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.notAllowedNew = true;
      const first = await call(gate, "correct", { storage, env: fallbackEnv() });
      assertFallbackPaid(first, gate);
      assert.equal(settlements, 1, "exactly one settle");
      assert.ok(storage.used.has("pending:" + fallbackKey()), "pending row written via fallback");
      assert.ok(storage.used.has("retained:" + fallbackKey()), "retained marker written");
      const replay = await call(gate, "correct", { storage, env: fallbackEnv() });
      assertFallbackReplay(replay, gate);
      assert.equal(settlements, 0, "replay must not settle");
    });
  });
}

for (const gate of ["http", "store", "research"]) {
  await check(gate + ": fallback mode keeps the pending reservation on uncertain settlement", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.notAllowedNew = true;
      const out = await call(gate, "correct", { storage, settleTimeout: true, env: fallbackEnv() });
      assert.equal(out.res.code, 503, JSON.stringify(out.res.body));
      assert.equal(out.res.body.charged, "unknown", JSON.stringify(out.res.body));
      assert.ok(storage.used.has("pending:" + fallbackKey()), "pending kept in fallback mode");
      const retry = await call(gate, "correct", { storage, env: fallbackEnv() });
      assert.equal(retry.res.code, 503, JSON.stringify(retry.res.body));
      assert.equal(retry.res.body.detail, "transaction_already_used");
      assert.equal(settlements, 0);
    });
  });
}

await check("postgres 42501 forbidden does not use the legacy insert fallback", async () => {
  await withVercel("production", async () => {
    const storage = newStorage("postgres");
    storage.notAllowedForbidden = true;
    const out = await call("http", "correct", { storage, env: fallbackEnv() });
    assertNotCharged(out, "http");
    assert.equal(storage.legacyInserts || 0, 0, "legacy insert must not run on forbidden");
    assert.equal(settlements, 0);
    assert.equal(verifications, 0);
  });
});

await check("retained write unregistered keeps the pending row and refuses release", async () => {
  const { beginReplaySettlement, markReplaySettlementStarted, releaseReplaySlot, keepReservationForReconciliation } = await import("../api/_lib/settlement-transfer-proof.mjs");
  const storage = newStorage("postgres");
  storage.notAllowedValues = true;
  const key = fallbackKey();
  storage.used.add("pending:" + key);
  current = { scenario: "correct", options: {}, storage };
  const e = { ...fallbackEnv(), ...storageEnv(storage) };
  const held = { state: "reserved", key, held: true, payer: PAYER };
  assert.equal(await beginReplaySettlement(held, e, mockFetch), true, "unregistered retained write must not fail settlement");
  markReplaySettlementStarted(held);
  keepReservationForReconciliation(held, { transportError: "facilitator_unavailable" }, PAYER);
  await releaseReplaySlot(held, e, mockFetch);
  assert.equal(held.state, "reserved", "release must be refused");
  assert.ok(storage.used.has("pending:" + key), "pending row kept");
  assert.equal(settlements, 0);
});

await check("real store outage still fails closed with 503 charged false", async () => {
  await withVercel("production", async () => {
    for (const kind of ["postgres", "kv"]) {
      const storage = newStorage(kind);
      storage.fail = true;
      const out = await call("http", "correct", { storage, env: fallbackEnv() });
      assertNotCharged(out, "http");
    }
  });
});

// ---- P2-1: per-IP limit on failed facilitator verify calls -----------------
const badSignaturePayment = async (ip, opts = {}) => {
  const storage = newStorage("postgres");
  return call(opts.gate || "http", "correct", {
    storage,
    signature: contractSignature,
    verifyResponse: { isValid: false, invalidReason: "invalid_signature" },
    headers: { "x-vercel-forwarded-for": ip },
    env: fallbackEnv(),
    ...opts,
  });
};

for (const gate of ["http", "store", "research"]) {
  await check(gate + ": 11th failed facilitator verify is 429 without calling /verify", async () => {
    await withVercel("production", async () => {
      for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
        const { res } = await badSignaturePayment("203.0.113.9", { gate });
        assert.equal(res.code, 402, JSON.stringify(res.body));
        assert.equal(verifications, 1, "each failed attempt called /verify");
      }
      const { res } = await badSignaturePayment("203.0.113.9", { gate });
      assert.equal(res.code, 429, JSON.stringify(res.body));
      assert.equal(res.body.code, "verify_rate_limited");
      assert.equal(res.body.charged, false);
      assert.equal(verifications, 0, "no /verify after the limit");
      assert.equal(settlements, 0);
      // A different IP is not affected.
      const other = await badSignaturePayment("198.51.100.7", { gate });
      assert.equal(other.res.code, 402, JSON.stringify(other.res.body));
      assert.equal(verifications, 1);
    });
  });
}

await check("valid local EOA signature is not affected by the failed-verify limit", async () => {
  await withVercel("production", async () => {
    const storage = newStorage("postgres");
    for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
      const { res } = await call("http", "correct", {
        storage,
        signature: contractSignature,
        verifyResponse: { isValid: false, invalidReason: "invalid_signature" },
        headers: { "x-vercel-forwarded-for": "203.0.113.10" },
        env: fallbackEnv(),
      });
      assert.equal(res.code, 402);
    }
    // The EOA payment skips the limiter entirely and still settles.
    const good = await call("http", "correct", {
      storage,
      headers: { "x-vercel-forwarded-for": "203.0.113.10" },
      env: fallbackEnv(),
    });
    assert.equal(good.res.code, 200, JSON.stringify(good.res.body));
    assert.equal(settlements, 1);
  });
});

await check("failed-verify limit expires after the window", async () => {
  const limiter = await import("../api/_lib/verify-fail-limit.mjs");
  const req = { headers: { "x-vercel-forwarded-for": "203.0.113.11" } };
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, VERCEL_ENV: "production" };
  for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) await limiter.recordVerifyFail(req, { env });
  assert.equal(await limiter.verifyFailLimitReached(req, { env }), true);
  clockOffset = (VERIFY_FAIL_WINDOW_SECONDS + 1) * 1000;
  try {
    assert.equal(await limiter.verifyFailLimitReached(req, { env }), false, "window expiry resets the limit");
    const after = await limiter.recordVerifyFail(req, { env });
    assert.equal(after, undefined);
    assert.equal(await limiter.verifyFailLimitReached(req, { env }), false);
  } finally {
    clockOffset = 0;
  }
});

await check("KV failure falls back to the bounded memory counter", async () => {
  const limiter = await import("../api/_lib/verify-fail-limit.mjs");
  const storage = newStorage("kv");
  storage.fail = true;
  current = { scenario: "correct", options: {}, storage };
  const env = { ...fallbackEnv(), ...storageEnv(storage) };
  const req = { headers: { "x-vercel-forwarded-for": "203.0.113.12" } };
  for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) await limiter.recordVerifyFail(req, { env });
  assert.equal(await limiter.verifyFailLimitReached(req, { env }), true, "memory counter takes over when KV fails");
  const other = { headers: { "x-vercel-forwarded-for": "203.0.113.13" } };
  assert.equal(await limiter.verifyFailLimitReached(other, { env }), false, "limits stay per IP");
});

await check("mcp: failed-verify limit returns 429 without settle", async () => {
  await withVercel("production", async () => {
    // The mcp lane carries no trusted platform IP, so the separate unknown
    // bucket and its higher cap apply. Prefill all but one failure.
    const limiter = await import("../api/_lib/verify-fail-limit.mjs");
    for (let i = 0; i < VERIFY_FAIL_LIMIT_UNKNOWN - 1; i++) {
      await limiter.recordVerifyFail({ verifyClientIp: "unknown" }, { env: fallbackEnv() });
    }
    for (let i = 0; i < 1; i++) {
      const out = await call("mcp", "correct", {
        signature: contractSignature,
        verifyResponse: { isValid: false, invalidReason: "invalid_signature" },
        env: fallbackEnv(),
      });
      assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
      assert.equal(verifications, 1);
    }
    const out = await call("mcp", "correct", { signature: contractSignature, env: fallbackEnv() });
    assert.equal(out.mcp.isError, true, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.http_status, 429, JSON.stringify(out.mcp));
    assert.equal(out.mcp.structuredContent.code, "verify_rate_limited");
    assert.equal(settlements, 0);
  });
});

await check("mcp-lite: unregistered reservation queries fall back and refuse replay", async () => {
  const storage = newStorage("postgres");
  storage.notAllowedNew = true;
  const first = await callLite(storage);
  assert.equal(first.body?.result?.isError, undefined, JSON.stringify(first.body));
  assert.equal(settlements, 1);
  const replay = await callLite(storage);
  assert.ok(JSON.stringify(replay.body).includes("transaction_already_used"), JSON.stringify(replay.body));
  assert.equal(settlements, 0);
});

await check("postgres outages and fallback insert outages fail closed", async () => {
  await withVercel("production", async () => {
    for (const mode of ["503", "522", "fallback-fail"]) {
      const storage = newStorage("postgres");
      const timeline = [];
      if (mode === "fallback-fail") {
        storage.notAllowedNew = true;
        storage.fallbackFail = true;
      } else storage.outageStatus = mode === "522" ? 522 : 503;
      const out = await call("http", "correct", { storage, timeline, env: fallbackEnv() });
      assertNotCharged(out, "http");
      assert.equal(out.res.code, 503);
      assert.equal(settlements, 0, mode);
      const legacy = timeline.filter((e) => e.type === "store" && String(e.body.p_query || "").includes("INSERT INTO public.billing_events (event_id) VALUES"));
      assert.equal(legacy.length, mode === "fallback-fail" ? 1 : 0, mode);
    }
  });
});

await check("unregistered-query fallback logs once", async () => {
  const store = await import("../api/_lib/billing-store.mjs?fallback-log-test");
  const storage = newStorage("postgres");
  storage.notAllowedNew = true;
  current = { scenario: "correct", options: {}, storage };
  const original = console.error;
  const logs = [];
  console.error = (...args) => { logs.push(args.join(" ")); };
  try {
    assert.equal(await store.reserveBillingEvent(storageEnv(storage), "log-a", mockFetch), true);
    assert.equal(await store.reserveBillingEvent(storageEnv(storage), "log-b", mockFetch), true);
  } finally {
    console.error = original;
  }
  assert.equal(logs.filter((l) => l.includes("using legacy reservation fallback")).length, 1);
});

for (const kind of ["kv", "postgres"]) {
  for (const limiterFail of [false, true]) {
    await check(kind + ": failed pre-verify limit" + (limiterFail ? " with limiter KV unavailable" : " with KV"), async () => {
      await withVercel("production", async () => {
        const storage = newStorage(kind);
        storage.limiterFail = limiterFail;
        // Production Postgres also uses KV for this limiter when KV is configured.
        const kvEnv = storageEnv({ kind: "kv" });
        const requestEnv = { ...fallbackEnv(), ...kvEnv, ...storageEnv(storage) };
        const headers = { "x-vercel-forwarded-for": "203.0.113.44" };
        const bad = () => call("http", "correct", { storage, headers, signature: contractSignature, verifyResponse: { isValid: false }, env: requestEnv });
        for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
          const out = await bad();
          assert.equal(out.res.code, 402, JSON.stringify(out.res.body));
          assert.equal(verifications, 1);
        }
        const blocked = await bad();
        assert.equal(blocked.res.code, 429, JSON.stringify(blocked.res.body));
        assert.equal(blocked.res.body.charged, false);
        assert.equal(verifications, 0);
        assert.equal(settlements, 0);
        assert.ok(storage.limiterCommands.length > 0);
        if (!limiterFail) assert.equal([...storage.limiter.values()][0].count, VERIFY_FAIL_LIMIT);
        assert.equal(JSON.stringify(storage.limiterCommands).includes("203.0.113.44"), false);
        const other = await call("http", "correct", { storage, headers: { "x-vercel-forwarded-for": "203.0.113.45" }, signature: contractSignature, verifyResponse: { isValid: false }, env: requestEnv });
        assert.equal(other.res.code, 402, JSON.stringify(other.res.body));
        assert.equal(verifications, 1);
        clockOffset += 601000;
        try {
          const later = await bad();
          assert.equal(later.res.code, 402, JSON.stringify(later.res.body));
          assert.equal(verifications, 1);
        } finally { clockOffset = 0; }
      });
    });
  }
}

for (const lite of [false, true]) {
  await check((lite ? "mcp-lite" : "mcp") + ": failed pre-verify limit uses the outer request IP", async () => {
    await withVercel("production", async () => {
      const { default: mcpHandler } = await import("../api/mcp-x402.mjs");
      const handler = lite ? mcpLite : mcpHandler;
      const storage = newStorage("kv");
      const invoke = async (ip) => {
        current = { scenario: "correct", options: { verifyResponse: { isValid: false } }, fast: true, waits: [], storage };
        settlements = 0;
        verifications = 0;
        const res = response();
        const pay = payment();
        pay.payload.signature = contractSignature;
        await handler({
          method: "POST",
          headers: { "content-type": "application/json", "x-vercel-forwarded-for": ip },
          query: {},
          body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": pay } } },
        }, res, { fetch: mockFetch, env: { ...fallbackEnv(), ...storageEnv(storage) }, lookup });
        return res;
      };
      for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
        const res = await invoke("203.0.113.60");
        assert.equal(verifications, 1, JSON.stringify(res.body));
        assert.equal(res.body?.result?.isError, true, JSON.stringify(res.body));
      }
      const blocked = await invoke("203.0.113.60");
      assert.equal(blocked.body?.result?.structuredContent?.http_status, 429, JSON.stringify(blocked.body));
      assert.equal(verifications, 0);
      await invoke("203.0.113.61");
      assert.equal(verifications, 1);
      assert.equal(settlements, 0);
    });
  });
}

// ---- QA round 3: fallback respects existing markers; trusted limiter IP -----
for (const markers of [["delivered"], ["retained"], ["delivered", "retained"]]) {
  await check("fallback: " + markers.join(" and ") + " marker without pending refuses payment and stays stored", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.notAllowedNew = true;
      const key = fallbackKey();
      for (const marker of markers) storage.used.add(marker + ":" + key);
      const before = [...storage.used].sort();
      const base = readFileSync(new URL("../supabase/migrations/20261231_sipiteno_app.sql", import.meta.url), "utf8");
      for (let attempt = 0; attempt < 2; attempt++) {
        const timeline = [];
        const out = await call("http", "correct", { storage, timeline, env: fallbackEnv() });
        assertFallbackReplay(out, "http");
        assert.equal(verifications, 0);
        assert.equal(settlements, 0);
        assert.deepEqual([...storage.used].sort(), before);
        for (const event of timeline.filter((e) => e.type === "store")) {
          const q = event.body.p_query;
          if (!q || q.includes("NOT EXISTS")) continue;
          assert.ok(base.includes("('" + q + "'"), "fallback used an unregistered query: " + q);
        }
      }
    });
  });
}

for (const mode of ["probe", "invalid", "cleanup"]) {
  await check("fallback marker " + mode + " failure fails closed", async () => {
    await withVercel("production", async () => {
      const storage = newStorage("postgres");
      storage.notAllowedNew = true;
      storage.markerFailure = mode;
      const out = await call("http", "correct", { storage, env: fallbackEnv() });
      assertNotCharged(out, "http");
      assert.equal(verifications, 0);
      assert.equal(settlements, 0);
    });
  });
}

await check("retention conflict never deletes another request's retained marker", async () => {
  const { beginReplaySettlement, releaseReplaySlot } = await import("../api/_lib/settlement-transfer-proof.mjs");
  for (const fallback of [false, true]) {
    const storage = newStorage("postgres");
    storage.notAllowedNew = fallback;
    current = { scenario: "correct", options: {}, storage };
    const key = fallbackKey();
    storage.used.add("pending:" + key);
    storage.used.add("retained:" + key);
    const held = { state: "reserved", key, held: true, payer: PAYER };
    const e = { ...fallbackEnv(), ...storageEnv(storage) };
    settlements = 0;
    assert.equal(await beginReplaySettlement(held, e, mockFetch), false);
    assert.ok(storage.used.has("retained:" + key), "existing retained marker preserved");
    assert.equal(storage.used.has("pending:" + key), false, "only this request's pending row released");
    await releaseReplaySlot(held, e, mockFetch);
    assert.ok(storage.used.has("retained:" + key));
    await withVercel("production", async () => {
      const retry = await call("http", "correct", { storage, env: fallbackEnv() });
      assertFallbackReplay(retry, "http");
      assert.equal(settlements, 0);
    });
    assert.ok(storage.used.has("retained:" + key));
  }
});

async function withPlatform(platform, fn) {
  const savedVercel = process.env.VERCEL;
  const savedEnv = process.env.VERCEL_ENV;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  if (platform === "vercel") {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "production";
  }
  try { await fn(); }
  finally {
    for (const [k, v] of [["VERCEL", savedVercel], ["VERCEL_ENV", savedEnv]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

await check("spoofed forwarding headers cannot bypass the Vercel verification limit", async () => {
  await withPlatform("vercel", async () => {
    const limiter = await import("../api/_lib/verify-fail-limit.mjs");
    const storage = newStorage("postgres");
    for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
      const out = await call("http", "correct", {
        storage, signature: contractSignature, verifyResponse: { isValid: false },
        env: fallbackEnv(),
        headers: { "x-vercel-forwarded-for": "203.0.113.70", "x-forwarded-for": "198.51.100." + (i + 1) },
      });
      assert.equal(out.res.code, 402, JSON.stringify(out.res.body));
    }
    for (const gate of ["http", "store", "research"]) {
      const out = await call(gate, "correct", {
        storage, signature: contractSignature, verifyResponse: { isValid: true, payer: PAYER },
        env: fallbackEnv(),
        headers: { "x-vercel-forwarded-for": "203.0.113.70", "x-forwarded-for": "198.51.100.99", "x-real-ip": "198.51.100.98" },
      });
      assert.equal(out.res.code, 429, gate + ": " + JSON.stringify(out.res.body));
      assert.equal(verifications, 0);
      assert.equal(settlements, 0);
    }
    for (const injected of [{}, { "x-vercel-forwarded-for": "not-an-ip" }]) {
      assert.equal(limiter.clientIpForVerifyLimit({
        headers: { ...injected, "x-forwarded-for": "198.51.100.8", "x-real-ip": "198.51.100.9", "cf-connecting-ip": "198.51.100.10" },
        socket: { remoteAddress: "198.51.100.11" },
      }), "unknown");
    }
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": "2001:db8::1" } }), "2001:db8::1");
  });
});

await check("requests without a trusted IP are not capped by the trusted-IP limit", async () => {
  await withPlatform("vercel", async () => {
    const storage = newStorage("postgres");
    // Client-controlled forwarding headers never yield a trusted IP, and the
    // shared unknown bucket must not block at the trusted-IP cap.
    for (let i = 0; i <= VERIFY_FAIL_LIMIT; i++) {
      const out = await call("http", "correct", {
        storage, signature: contractSignature, verifyResponse: { isValid: false }, env: fallbackEnv(),
        headers: { "x-forwarded-for": "198.51.100." + (i + 1), "x-real-ip": "192.0.2." + (i + 1) },
      });
      assert.equal(out.res.code, 402, JSON.stringify(out.res.body));
      assert.equal(verifications, 1);
    }
    const trusted = await call("http", "correct", {
      storage, signature: contractSignature, verifyResponse: { isValid: false }, env: fallbackEnv(),
      headers: { "x-vercel-forwarded-for": "203.0.113.71" },
    });
    assert.equal(trusted.res.code, 402);
  });
});

await check("unknown client IP uses a separate cap of " + VERIFY_FAIL_LIMIT_UNKNOWN + " failures per window", async () => {
  await withPlatform("vercel", async () => {
    const limiter = await import("../api/_lib/verify-fail-limit.mjs");
    const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
    const req = { headers: { "x-forwarded-for": "198.51.100.50" } };
    const trusted = { headers: { "x-vercel-forwarded-for": "203.0.113.81" } };
    for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) {
      await limiter.recordVerifyFail(trusted, { env });
      await limiter.recordVerifyFail(req, { env });
    }
    assert.equal(await limiter.verifyFailLimitReached(trusted, { env }), true, "trusted cap stays " + VERIFY_FAIL_LIMIT);
    assert.equal(await limiter.verifyFailLimitReached(req, { env }), false, "unknown cap is higher than the trusted cap");
    for (let i = VERIFY_FAIL_LIMIT; i < VERIFY_FAIL_LIMIT_UNKNOWN; i++) await limiter.recordVerifyFail(req, { env });
    assert.equal(await limiter.verifyFailLimitReached(req, { env }), true, "unknown bucket blocks at " + VERIFY_FAIL_LIMIT_UNKNOWN);
    // Untrusted requests cannot escape the shared bucket via spoofed headers.
    const spoofed = { headers: { "x-real-ip": "198.51.100.51", "x-forwarded-for": "198.51.100.52" } };
    assert.equal(await limiter.verifyFailLimitReached(spoofed, { env }), true, "no trusted IP shares one bucket");
    assert.equal(await limiter.verifyFailLimitReached({ headers: { "x-vercel-forwarded-for": "203.0.113.82" } }, { env }), false);
  });
});

await check("only the first entry of x-vercel-forwarded-for identifies the client", async () => {
  await withPlatform("vercel", async () => {
    const limiter = await import("../api/_lib/verify-fail-limit.mjs");
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": "203.0.113.90, 10.1.2.3" } }), "203.0.113.90");
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": " 203.0.113.90 ,10.1.2.3" } }), "203.0.113.90");
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": "2001:db8::1, 10.1.2.3" } }), "2001:db8::1");
    // A spoof cannot borrow a trusted entry placed after the client position.
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": "10.1.2.3, 203.0.113.90" } }), "10.1.2.3");
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": ", 203.0.113.90" } }), "unknown");
    assert.equal(limiter.clientIpForVerifyLimit({ headers: { "x-vercel-forwarded-for": "" } }), "unknown");
    // Limiting hashes the first entry, not the whole list.
    const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
    const req = { headers: { "x-vercel-forwarded-for": "203.0.113.91, 10.9.9.9" } };
    for (let i = 0; i < VERIFY_FAIL_LIMIT; i++) await limiter.recordVerifyFail(req, { env });
    assert.equal(await limiter.verifyFailLimitReached(req, { env }), true);
    assert.equal(await limiter.verifyFailLimitReached({ headers: { "x-vercel-forwarded-for": "198.51.100.60, 10.9.9.9" } }, { env }), false);
  });
});

await check("outside Vercel only the socket address identifies the verification client", async () => {
  await withPlatform("local", async () => {
    const limiter = await import("../api/_lib/verify-fail-limit.mjs");
    const headers = (i) => ({
      "x-vercel-forwarded-for": "198.51.100." + i,
      "x-forwarded-for": "198.51.100." + i,
      "x-real-ip": "198.51.100." + i,
    });
    const env = {};
    for (let i = 1; i <= VERIFY_FAIL_LIMIT; i++) {
      const req = { headers: headers(i), socket: { remoteAddress: "203.0.113.72" } };
      assert.equal(limiter.clientIpForVerifyLimit(req, env), "203.0.113.72");
      await limiter.recordVerifyFail(req, { env });
    }
    assert.equal(await limiter.verifyFailLimitReached({ headers: headers(90), socket: { remoteAddress: "203.0.113.72" } }, { env }), true);
    assert.equal(await limiter.verifyFailLimitReached({ headers: headers(90), socket: { remoteAddress: "203.0.113.73" } }, { env }), false);
    assert.equal(limiter.clientIpForVerifyLimit({ headers: headers(1) }, env), "unknown");
  });
});

for (const lite of [false, true]) {
  await check((lite ? "mcp-lite" : "mcp") + ": spoofed headers do not change the forwarded limiter IP", async () => {
    await withPlatform("vercel", async () => {
      const { default: mcpHandler } = await import("../api/mcp-x402.mjs");
      const handler = lite ? mcpLite : mcpHandler;
      const storage = newStorage("kv");
      for (let i = 0; i <= VERIFY_FAIL_LIMIT; i++) {
        current = { scenario: "correct", options: { verifyResponse: { isValid: false } }, fast: true, waits: [], storage };
        settlements = 0;
        verifications = 0;
        const res = response();
        const pay = payment();
        pay.payload.signature = contractSignature;
        await handler({
          method: "POST",
          headers: { "content-type": "application/json", "x-vercel-forwarded-for": "203.0.113.74", "x-forwarded-for": "198.51.100." + (i + 1), "x-real-ip": "192.0.2." + (i + 1) },
          query: {},
          body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": pay } } },
        }, res, { fetch: mockFetch, env: { ...fallbackEnv(), ...storageEnv(storage) }, lookup });
        if (i < VERIFY_FAIL_LIMIT) assert.equal(verifications, 1, JSON.stringify(res.body));
        else {
          assert.equal(verifications, 0);
          assert.equal(res.body?.result?.structuredContent?.http_status, 429, JSON.stringify(res.body));
        }
        assert.equal(settlements, 0);
      }
    });
  });
}

for (const initialKv of [0, 7]) {
  await check("KV reads succeed and writes fail: memory enforces limit after " + initialKv + " KV failures", async () => {
    await withPlatform("vercel", async () => {
      const limiter = await import("../api/_lib/verify-fail-limit.mjs");
      const storage = newStorage("kv");
      current = { scenario: "correct", options: {}, storage };
      const env = { ...fallbackEnv(), ...storageEnv(storage) };
      const req = { headers: { "x-vercel-forwarded-for": "203.0.113.75" } };
      for (let i = 0; i < initialKv; i++) await limiter.recordVerifyFail(req, { env });
      storage.limiterWriteFail = true;
      for (let i = initialKv; i < VERIFY_FAIL_LIMIT; i++) {
        assert.equal(await limiter.verifyFailLimitReached(req, { env }), false);
        await limiter.recordVerifyFail(req, { env });
      }
      assert.equal(storage.limiter ? [...storage.limiter.values()].reduce((n, e) => n + e.count, 0) : 0, initialKv);
      assert.equal(await limiter.verifyFailLimitReached(req, { env }), true);
      assert.equal(await limiter.verifyFailLimitReached({ headers: { "x-vercel-forwarded-for": "203.0.113.76" } }, { env }), false);
    });
  });
}

await check("fallback probe cleanup failures are logged for reconciliation", async () => {
  await withPlatform("vercel", async () => {
    const storage = newStorage("postgres");
    storage.notAllowedNew = true;
    storage.markerFailure = "cleanup";
    const errors = [];
    const original = console.error;
    console.error = (...args) => { errors.push(args.map(String).join(" ")); };
    let out;
    try {
      out = await call("http", "correct", { storage, env: fallbackEnv() });
    } finally {
      console.error = original;
    }
    assertNotCharged(out, "http");
    assert.equal(verifications, 0);
    assert.equal(settlements, 0);
    const logs = errors.filter((e) => e.includes("reconciliation") && e.includes("cleanup failed"));
    assert.ok(logs.some((e) => e.includes("delivered:" + fallbackKey())), JSON.stringify(errors));
    assert.ok(logs.some((e) => e.includes("retained:" + fallbackKey())), JSON.stringify(errors));
  });
});

console.log("settlement transfer proof: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
