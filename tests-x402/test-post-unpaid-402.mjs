// Unpaid POST x402 routes must return a v2 402 quickly, including when the
// client declares a body and never finishes sending it.
// Run: node tests-x402/test-post-unpaid-402.mjs
import handler from "../api/x402/[tool].mjs";
import middleware from "../middleware.js";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import { capFetchTimeout } from "../api/_lib/x402tools/common.mjs";
import { injectionScreenTool } from "../api/_lib/x402tools/injection-screen.mjs";
import { txGuardTool } from "../api/_lib/x402tools/tx-guard.mjs";
import { signOrStopTool } from "../api/_lib/x402tools/sign-or-stop.mjs";
import { csvPreflightTool } from "../api/_lib/x402tools/csv-preflight.mjs";
import { mydataPrecheckTool } from "../api/_lib/x402tools/mydata-precheck.mjs";
import { list402Tool } from "../api/_lib/x402tools/list402.mjs";
import { mdLinksTool } from "../api/_lib/x402tools/x402-md-links.mjs";
import { parseJsonObjectBody } from "../api/_lib/json-body.mjs";
import { readFileSync } from "node:fs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

const POST_SLUGS = [
  "sign-or-stop",
  "injection-screen",
  "tx-guard",
  "csv-preflight",
  "list402",
  "x402-md-links",
  "mydata-precheck",
];

const LIMIT_MS = 1000;
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

async function call(slug, { method = "POST", body, headers = {}, query = {} } = {}) {
  const res = mkRes();
  const t0 = Date.now();
  await handler(
    { method, headers, query: { tool: slug, ...query }, body, url: `/api/x402/${slug}` },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: async () => { throw new Error("no fetch"); } },
  );
  return { res, ms: Date.now() - t0 };
}

function hangingStreamReq(slug) {
  return {
    method: "POST",
    headers: { "content-length": "20", "content-type": "application/json" },
    query: { tool: slug },
    url: `/api/x402/${slug}`,
    body: undefined,
    readable: true,
    on() { return this; },
  };
}

for (const slug of POST_SLUGS) {
  const empty = await call(slug, { body: {} });
  ok(empty.res.code === 402, `${slug} unpaid POST {} -> 402`);
  ok(Boolean(empty.res.h["payment-required"]), `${slug} unpaid POST {} has PAYMENT-REQUIRED`);
  ok(empty.res.body && empty.res.body.x402Version === 2, `${slug} unpaid POST {} body is x402 v2`);
  ok(empty.ms < LIMIT_MS, `${slug} unpaid POST {} in ${empty.ms}ms < ${LIMIT_MS}ms`);

  const bad = await call(slug, { body: "{not-json" });
  ok(bad.res.code === 400, `${slug} malformed body -> 400`);
  ok(bad.res.body && bad.res.body.charged === false, `${slug} malformed body charged:false`);
  ok(bad.ms < LIMIT_MS, `${slug} malformed body in ${bad.ms}ms < ${LIMIT_MS}ms`);

  const hangRes = mkRes();
  const tHang = Date.now();
  await handler(hangingStreamReq(slug), hangRes, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  const hangMs = Date.now() - tHang;
  ok(hangRes.code === 402, `${slug} stalled declared body -> 402`);
  ok(Boolean(hangRes.h["payment-required"]), `${slug} stalled declared body has PAYMENT-REQUIRED`);
  ok(hangMs < LIMIT_MS, `${slug} stalled declared body in ${hangMs}ms < ${LIMIT_MS}ms`);
}

{
  const ac = new AbortController();
  const hanging = (_url, init = {}) => new Promise((_, reject) => {
    const signal = init.signal;
    if (!signal) return;
    if (signal.aborted) {
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      return;
    }
    signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })), { once: true });
  });
  const capped = capFetchTimeout(hanging, 40);
  const t0 = Date.now();
  let timedOut = false;
  try { await capped("https://example.com"); } catch { timedOut = true; }
  ok(timedOut && Date.now() - t0 < 500, "capFetchTimeout aborts a hung upstream");
  ac.abort();
}

{
  const paidTool = {
    ...injectionScreenTool,
    run: async (_v, { fetch: fetchImpl }) => {
      await fetchImpl("https://example.invalid/hang");
      return { ok: true, result: { verdict: "clean" } };
    },
  };
  const hits = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    hits.push(u);
    if (u.includes("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.includes("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xpayer" }));
    return new Promise((_, reject) => {
      const signal = opts.signal;
      const fail = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      if (!signal) {
        setTimeout(fail, 6000);
        return;
      }
      if (signal.aborted) fail();
      else signal.addEventListener("abort", fail, { once: true });
    });
  };
  const payment = Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network: "eip155:8453", amount: String(paidTool.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: String(paidTool.priceAtomic), nonce: "0x01" } },
  })).toString("base64");
  const res = mkRes();
  const t0 = Date.now();
  await servePaid(paidTool, {
    method: "POST",
    url: paidTool.path,
    headers: { "payment-signature": payment, "content-type": "application/json" },
    query: {},
    body: { text: "hello" },
  }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  const ms = Date.now() - t0;
  ok(res.code === 502, `paid POST with hung upstream -> 502 (got ${res.code})`);
  ok(res.body && res.body.charged === false, "hung upstream does not charge");
  ok(!hits.some((u) => u.includes("/settle")), "hung upstream never calls settle");
  ok(ms < 7000, `hung upstream failed closed in ${ms}ms`);
}

{
  const paidTool = {
    ...injectionScreenTool,
    run: async () => ({ ok: true, result: { verdict: "clean", score: 0 } }),
  };
  const hits = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    hits.push(u);
    if (u.includes("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.includes("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xpayer" }));
    return new Response("{}", { status: 200 });
  };
  const payment = Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network: "eip155:8453", amount: String(paidTool.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: String(paidTool.priceAtomic), nonce: "0x01" } },
  })).toString("base64");
  const res = mkRes();
  await servePaid(paidTool, {
    method: "POST",
    url: paidTool.path,
    headers: { "payment-signature": payment, "content-type": "application/json" },
    query: {},
    body: { text: "hello world" },
  }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  ok(res.code === 200, `paid POST still succeeds (got ${res.code})`);
  ok(hits.some((u) => u.includes("/settle")), "paid POST still settles after a real answer");
}

{
  const tools = [signOrStopTool, injectionScreenTool, txGuardTool, csvPreflightTool, list402Tool, mdLinksTool, mydataPrecheckTool];
  const src = readFileSync(new URL("../middleware.js", import.meta.url), "utf8");
  ok(!src.includes("runtime: \"nodejs\""), "middleware stays on the default edge runtime");
  ok(!src.includes("node:"), "middleware does not import Node builtins");
  for (const tool of tools) {
    ok(src.includes(`"${tool.slug}": ${tool.priceAtomic}`) || src.includes(`${tool.slug}: ${tool.priceAtomic}`), `${tool.slug} fallback price matches tool module`);
  }
}

{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    if (method === "GET" && url.includes("/api/x402/sign-or-stop")) {
      return new Response(JSON.stringify({
        x402Version: 2,
        error: "Payment required",
        accepts: [{ amount: "10000", payTo: PAYTO }],
      }), {
        status: 402,
        headers: { "content-type": "application/json", "payment-required": "dGVzdA==", "www-authenticate": "Payment dGVzdA==" },
      });
    }
    throw new Error("unexpected fetch " + method + " " + url);
  };
  try {
    const stream = new ReadableStream({ start() { /* never enqueue or close */ } });
    const req = new Request("https://sipiteno.com/api/x402/sign-or-stop", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "20", host: "sipiteno.com" },
      body: stream,
      duplex: "half",
    });
    const t0 = Date.now();
    const out = await middleware(req);
    const ms = Date.now() - t0;
    const body = await out.json();
    ok(out.status === 402, `middleware stalled POST -> 402 (got ${out.status})`);
    ok(Boolean(out.headers.get("payment-required")), "middleware stalled POST has PAYMENT-REQUIRED");
    ok(body && body.x402Version === 2, "middleware stalled POST body is x402 v2");
    ok(body.accepts && body.accepts[0].payTo === PAYTO, "middleware stalled POST keeps payTo");
    ok(ms < LIMIT_MS, `middleware stalled POST in ${ms}ms < ${LIMIT_MS}ms`);

    const paid = new Request("https://sipiteno.com/api/x402/sign-or-stop", {
      method: "POST",
      headers: { "content-type": "application/json", "payment-signature": "paid", host: "sipiteno.com" },
      body: "{}",
    });
    const paidOut = await middleware(paid);
    ok(paidOut.headers.get("x-middleware-next") === "1", "paid POST continues to the Node handler");

    const getOut = await middleware(new Request("https://sipiteno.com/api/x402/sign-or-stop", { method: "GET" }));
    ok(getOut.headers.get("x-middleware-next") === "1", "GET continues to the Node handler");
  } finally {
    globalThis.fetch = origFetch;
  }
}

{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("get challenge unavailable"); };
  try {
    const stream = new ReadableStream({ start() { /* never enqueue or close */ } });
    const req = new Request("https://sipiteno.com/api/x402/tx-guard", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "20", host: "sipiteno.com" },
      body: stream,
      duplex: "half",
    });
    const t0 = Date.now();
    const out = await middleware(req);
    const ms = Date.now() - t0;
    const body = await out.json();
    ok(out.status === 402, `middleware fallback stalled POST -> 402 (got ${out.status})`);
    ok(body && body.accepts && body.accepts[0].amount === "10000", "fallback 402 keeps tx-guard price");
    ok(body.accepts[0].payTo === PAYTO, "fallback 402 keeps payTo");
    ok(ms < LIMIT_MS, `middleware fallback stalled POST in ${ms}ms < ${LIMIT_MS}ms`);
  } finally {
    globalThis.fetch = origFetch;
  }
}

{
  const parsed = await parseJsonObjectBody(hangingStreamReq("injection-screen"), { allowEmpty: true, waitMs: 50 });
  ok(parsed.ok && parsed.empty, "stalled body parser returns empty instead of hanging");
}

{
  const oa = JSON.parse(readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8"));
  const post = oa.paths["/api/x402/injection-screen"].post;
  const example = post.requestBody.content["application/json"].example;
  ok(example && typeof example.text === "string", "OpenAPI POST injection-screen has a requestBody example");
  const vat = oa.paths["/api/x402/vat-check"].get.parameters.find((p) => p.name === "vat");
  ok(vat && (vat.example || (vat.schema && vat.schema.example)), "OpenAPI GET vat-check keeps a parameter example");
  const preflight = oa.paths["/api/x402/preflight"].get.parameters.find((p) => p.name === "url");
  ok(preflight && (preflight.example || (preflight.schema && preflight.schema.example)), "OpenAPI GET preflight url has an example");
  const index = JSON.parse(readFileSync(new URL("../public/openapi-index.json", import.meta.url), "utf8"));
  ok(index.count === Object.keys(oa.paths).length, `openapi-index count ${index.count} matches OpenAPI paths`);
  ok(JSON.stringify(index).length < 200000, "openapi-index stays lightweight");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
