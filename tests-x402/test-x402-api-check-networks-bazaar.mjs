import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import handler from "../api/x402-api-check.mjs";
import { COMMON_FUNDS, lookupBazaar } from "../api/_lib/api-check-insights.mjs";

const WALLET = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const TARGET = "https://seller.example.com/api/data";
const fund = (network, symbol = "USDC") => COMMON_FUNDS.find(f => f.network === network && f.symbol === symbol);
const accept = (network, symbol = "USDC") => {
  const f = fund(network, symbol);
  return { scheme: "exact", network, asset: f.contract, amount: "1000", payTo: WALLET };
};
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
const emptyIndex = () => json({ pagination: { total: 0 }, resources: [] });

async function run({ seller = () => json({ x402Version: 2, accepts: [accept("base")] }, 402), bazaar = emptyIndex, query = "" } = {}) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.hostname === "api.cdp.coinbase.com") return bazaar(url, init);
    if (url.toString() === TARGET) return seller();
    throw new Error("Unexpected request: " + url);
  };
  try {
    let status, body;
    const res = {
      setHeader() {},
      status(s) { status = s; return this; },
      json(b) { body = b; return this; },
    };
    await handler({ url: "/api/x402-api-check?url=" + encodeURIComponent(TARGET) + query, headers: {} }, res);
    return { status, body, calls };
  } finally {
    globalThis.fetch = original;
  }
}

test("subtracts accepted network and asset pairs from the fixed list using only free reads", async () => {
  const r = await run({
    seller: () => json({ accepts: [
      { ...accept("base"), network: "eip155:8453", asset: fund("base").contract.toUpperCase().replace("0X", "0x") },
      accept("base"),
      { ...accept("solana"), network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" },
      { ...accept("tron", "USDT"), network: "tron:728126428" },
      accept("bsc"),
      accept("celo"),
    ] }, 402),
  });
  assert.equal(r.status, 200);
  const n = r.body.payment_networks;
  assert.equal(n.status, "known");
  assert.deepEqual(n.payable.map(x => x.label), ["Base - USDC", "Solana - USDC", "Tron - USDT", "BSC - USDC", "Celo - USDC"]);
  assert.deepEqual(n.cannot_pay, ["USDC on Ethereum", "USDC on Polygon", "USDC on Arbitrum", "USDC on Optimism", "USDT on Ethereum"]);
  assert.equal(n.note, "Agents holding funds on these networks can't pay you directly today. The x402 NEAR Intents spec (merged 16 Dec 2026) will route such payments, but no SDK has shipped yet.");
  assert.equal(r.body.signals_passed, 4);
  assert.equal(r.calls.length, 2);
  for (const c of r.calls) {
    assert.equal((c.init.method || "GET").toUpperCase(), "GET");
    const h = new Headers(c.init.headers);
    assert.equal(h.has("payment-signature"), false);
    assert.equal(h.has("x-payment"), false);
    assert.equal(h.has("authorization"), false);
    assert.equal(c.url.pathname.includes("%2F"), false);
  }
});

test("does not treat other tokens or testnets as the listed funds", async () => {
  const r = await run({ seller: () => json({ accepts: [
    { ...accept("ethereum", "USDT") },
    { network: "eip155:84532", asset: fund("base").contract, amount: "1000", payTo: WALLET },
    { network: "base", asset: "0x1111111111111111111111111111111111111111", extra: { name: "USDC" }, amount: "1000", payTo: WALLET },
  ] }, 402) });
  assert.equal(r.body.payment_networks.cannot_pay.length, 9);
  assert.ok(r.body.payment_networks.cannot_pay.includes("USDC on Base"));
  assert.ok(r.body.payment_networks.cannot_pay.includes("USDC on Ethereum"));
  assert.ok(!r.body.payment_networks.cannot_pay.includes("USDT on Ethereum"));
});

test("reports no missing funds when every listed fund is accepted", async () => {
  const r = await run({ seller: () => json({ accepts: COMMON_FUNDS.map(f => ({ network: f.network, asset: f.contract, amount: "1000", payTo: WALLET })) }, 402) });
  assert.deepEqual(r.body.payment_networks.cannot_pay, []);
  assert.equal(r.body.payment_networks.note, null);
});

test("reads x402 v2 and legacy header terms", async () => {
  const encoded = Buffer.from(JSON.stringify({ x402Version: 2, accepts: [accept("polygon")] })).toString("base64");
  for (const headers of [
    { "payment-required": encoded },
    { "www-authenticate": "Payment " + encoded },
    { "www-authenticate": 'X-402 network="polygon", asset="' + fund("polygon").contract + '", amount="1000", payTo="' + WALLET + '"' },
  ]) {
    const r = await run({ seller: () => new Response("", { status: 402, headers }) });
    assert.equal(r.body.payment_networks.status, "known");
    assert.deepEqual(r.body.payment_networks.payable.map(x => x.label), ["Polygon - USDC"]);
    assert.equal(r.body.coinbase_bazaar.status, "known");
  }
});

test("unreadable terms are unknown and do not query Bazaar", async () => {
  const sellers = [
    () => new Response("not json", { status: 402 }),
    () => json({ accepts: [] }, 402),
    () => json({ accepts: [null] }, 402),
    () => json({ accepts: [accept("base"), { network: "ethereum", payTo: WALLET }] }, 402),
    () => json({ accepts: [{ network: "base", asset: "USDC" }] }, 402),
    () => json({ accepts: [accept("base")] }, 200),
    () => new Response("", { status: 402, headers: { "payment-required": "%%%" } }),
    () => { throw new Error("offline"); },
  ];
  for (const seller of sellers) {
    const r = await run({ seller });
    assert.equal(r.body.payment_networks.status, "unknown");
    assert.equal(r.body.payment_networks.cannot_pay, undefined);
    assert.equal(r.body.coinbase_bazaar.status, "unknown");
    assert.equal(r.calls.length, 1);
  }
});

test("reports an indexed route, total and 30-day calls from the fixed Bazaar endpoint", async () => {
  const r = await run({
    query: "&payTo=attacker&bazaar=https://evil.example.com",
    bazaar: () => json({
      payTo: WALLET,
      pagination: { limit: 100, offset: 0, total: 2 },
      resources: [
        { resource: "https://seller.example.com/api/other", quality: { l30DaysTotalCalls: 99 } },
        { resource: TARGET, quality: { l30DaysTotalCalls: 40 } },
      ],
    }),
  });
  assert.deepEqual(r.body.coinbase_bazaar, { status: "known", total: 2, indexed: true, l30DaysTotalCalls: 40 });
  const b = r.calls[1];
  assert.equal(b.url.origin + b.url.pathname, "https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant");
  assert.equal(b.url.searchParams.get("payTo"), WALLET);
  assert.equal(b.url.searchParams.get("limit"), "100");
  assert.equal(b.init.redirect, "error");
  assert.equal(r.calls.length, 2);
});

test("paginates with offset and finds a route on a later page, preserving zero calls", async () => {
  const all = Array.from({ length: 205 }, (_, i) => ({ resource: "https://seller.example.com/api/" + i }));
  all[150] = { resource: TARGET, quality: { l30DaysTotalCalls: 0 } };
  const r = await run({ bazaar: url => {
    const offset = Number(url.searchParams.get("offset") || 0);
    const limit = Number(url.searchParams.get("limit"));
    return json({ pagination: { limit, offset, total: all.length }, resources: all.slice(offset, offset + limit) });
  } });
  assert.deepEqual(r.body.coinbase_bazaar, { status: "known", total: 205, indexed: true, l30DaysTotalCalls: 0 });
  assert.deepEqual(r.calls.slice(1).map(c => c.url.searchParams.get("offset") || "0"), ["0", "100", "200"]);
});

test("reports a route that is not indexed without matching a different path or host", async () => {
  const r = await run({ bazaar: () => json({
    pagination: { total: 2 },
    resources: [
      { resource: "https://seller.example.com/api/data-extra" },
      { resource: "https://other.example.com/api/data" },
    ],
  }) });
  assert.deepEqual(r.body.coinbase_bazaar, { status: "known", total: 2, indexed: false });
  const empty = await run();
  assert.deepEqual(empty.body.coinbase_bazaar, { status: "known", total: 0, indexed: false });
  const noCalls = await run({ bazaar: () => json({ pagination: { total: 1 }, resources: [{ resource: TARGET }] }) });
  assert.deepEqual(noCalls.body.coinbase_bazaar, { status: "known", total: 1, indexed: true });
});

test("Bazaar errors and malformed responses fail closed", async () => {
  const failures = [
    () => json({ error: "down" }, 500),
    () => json({ error: "missing" }, 404),
    () => { throw new Error("network"); },
    () => new Response("bad json"),
    () => json({ resources: [] }),
    () => json({ pagination: { total: 2 }, resources: [] }),
    () => json({ pagination: { total: 1 }, resources: [{}] }),
    () => json({ payTo: "0x1111111111111111111111111111111111111111", pagination: { total: 0 }, resources: [] }),
    url => url.searchParams.has("offset")
      ? json({}, 503)
      : json({ pagination: { total: 101 }, resources: Array.from({ length: 100 }, (_, i) => ({ resource: "https://seller.example.com/" + i })) }),
  ];
  for (const bazaar of failures) {
    const r = await run({ bazaar });
    assert.equal(r.status, 200);
    assert.equal(r.body.coinbase_bazaar.status, "unknown");
    assert.equal(r.body.coinbase_bazaar.indexed, undefined);
    assert.equal(r.body.coinbase_bazaar.total, undefined);
    assert.equal(r.body.payment_networks.status, "known");
  }
});

test("caps pagination and timeout", async () => {
  const r = await run({ bazaar: url => {
    const offset = Number(url.searchParams.get("offset") || 0);
    return json({ pagination: { offset, total: 5000 }, resources: Array.from({ length: 100 }, (_, i) => ({ resource: "https://seller.example.com/" + (offset + i) })) });
  } });
  assert.equal(r.calls.length, 21);
  assert.equal(r.body.coinbase_bazaar.status, "unknown");
  assert.equal(r.body.coinbase_bazaar.reason, "page_limit");

  const original = globalThis.fetch;
  try {
    globalThis.fetch = () => new Promise(() => {});
    const t = await lookupBazaar(TARGET, WALLET, { timeoutMs: 10 });
    assert.equal(t.status, "unknown");
    assert.equal(t.reason, "timeout");
  } finally {
    globalThis.fetch = original;
  }
});

test("seller payTo cannot change the Bazaar host", async () => {
  const r = await run({ seller: () => json({ accepts: [{ ...accept("base"), payTo: "https://evil.example.com/?x=1" }] }, 402) });
  assert.equal(r.body.coinbase_bazaar.status, "unknown");
  assert.equal(r.calls.length, 1);
});

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.own = ""; this.listeners = {}; this.value = ""; }
  set textContent(v) { this.own = String(v); this.children = []; }
  get textContent() { return this.own + this.children.map(c => c.textContent).join(" "); }
  set innerHTML(v) { this.own = String(v); this.children = []; }
  appendChild(c) { this.children.push(c); return c; }
  replaceChildren() { this.own = ""; this.children = []; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  all() { return [this, ...this.children.flatMap(c => c.all())]; }
}

function page(getResponse) {
  const html = readFileSync(new URL("../public/x402-api-check.html", import.meta.url), "utf8");
  const ids = new Map();
  for (const m of html.matchAll(/id="([^"]+)"/g)) ids.set(m[1], new Element("div"));
  const hint = new Element("p");
  hint.textContent = "We request your endpoint exactly once. Nothing else.";
  const context = {
    document: {
      getElementById: id => ids.get(id) || null,
      createElement: tag => new Element(tag),
      createTextNode: text => { const e = new Element("#text"); e.textContent = text; return e; },
      querySelector: q => q === ".hint" ? hint : null,
      head: new Element("head"),
    },
    fetch: async () => getResponse(),
    encodeURIComponent,
  };
  context.window = context;
  vm.createContext(context);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], context);
  return {
    hint,
    box: ids.get("checker-insights"),
    async submit() {
      ids.get("u").value = TARGET;
      await ids.get("f").listeners.submit({ preventDefault() {} });
    },
  };
}

test("page renders both blocks and their calls to action, safely", async () => {
  const r = await run({ seller: () => json({ accepts: [
    accept("base"),
    { network: "<img src=x>", asset: "<script>alert(1)<\/script>", amount: "1000", payTo: WALLET },
  ] }, 402) });
  const p = page(() => json(r.body));
  await p.submit();
  assert.ok(p.box);
  const text = p.box.textContent;
  assert.match(text, /Networks that can pay you today/);
  assert.match(text, /Base - USDC/);
  assert.match(text, /Common agent funds that can't pay you directly/);
  assert.match(text, /USDC on Ethereum/);
  assert.match(text, /NEAR Intents spec/);
  assert.match(text, /Coinbase Bazaar sees 0 of your routes/);
  assert.match(text, /The checked URL is not indexed/);
  assert.match(text, /Coinbase lists a route only after its first real payment through the CDP facilitator; 'processing' is not an error/);
  assert.match(text, /Full refund if your routes aren't visible in Bazaar within 48 hours/);
  const links = p.box.all().filter(e => e.tag === "a");
  assert.ok(links.some(a => a.href === "https://sipiteno.com/paid-call-proof" && a.textContent.includes("$29")));
  assert.ok(links.some(a => a.href === "https://sipiteno.com/bazaar-indexing-fix" && a.textContent.includes("$49")));
  assert.equal(p.box.all().some(e => e.tag === "img" || e.tag === "script"), false);
  assert.match(text, /<img src=x>/);
  assert.match(p.hint.textContent, /Coinbase Bazaar/);
});

test("page shows indexed calls and clears previous results on unknown or failed checks", async () => {
  let current = await run({ bazaar: () => json({ pagination: { total: 1 }, resources: [{ resource: TARGET, quality: { l30DaysTotalCalls: 0 } }] }) });
  let response = () => json(current.body);
  const p = page(() => response());
  await p.submit();
  assert.match(p.box.textContent, /Coinbase Bazaar sees 1 of your routes/);
  assert.match(p.box.textContent, /The checked URL is indexed/);
  assert.match(p.box.textContent, /last 30 days: 0/);
  assert.equal(p.box.all().some(a => a.href === "https://sipiteno.com/bazaar-indexing-fix"), false);

  current = await run({ bazaar: () => json({}, 500) });
  await p.submit();
  assert.match(p.box.textContent, /We couldn't check Coinbase Bazaar/);
  assert.doesNotMatch(p.box.textContent, /not indexed|Coinbase Bazaar sees/);
  assert.equal(p.box.all().some(a => a.href === "https://sipiteno.com/bazaar-indexing-fix"), false);

  current = await run({ seller: () => new Response("bad", { status: 402 }) });
  await p.submit();
  assert.match(p.box.textContent, /Unknown - the payment terms could not be read/);
  assert.doesNotMatch(p.box.textContent, /USDC on Ethereum|NEAR Intents/);

  response = () => json({ error: "bad request" }, 400);
  await p.submit();
  assert.equal(p.box.textContent, "");
});
