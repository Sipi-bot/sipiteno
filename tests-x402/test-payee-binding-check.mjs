// x402-payee-binding-check: 7 binding checks over a mocked unpaid 402 challenge (no real network).
import { payeeBindingCheckTool as tool } from "../api/_lib/x402tools/x402-payee-binding-check.mjs";

let pass = 0, fail = 0;
function t(name, cond, extra) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (extra ? " :: " + JSON.stringify(extra).slice(0, 200) : "")); }
}

const WALLET = "0x" + "a".repeat(40);
const WALLET2 = "0x" + "b".repeat(40);

// each scenario gets its own URL so the 5-min response cache cannot leak between mocks
const U = (name) => `https://target-${name}.example.com/api/x402/thing`;

function challenge(url, over = {}) {
  return {
    x402Version: over.x402Version ?? 2,
    error: "payment required",
    resource: { url: over.resourceUrl ?? url, description: "t", mimeType: "application/json" },
    accepts: over.accepts ?? [
      { scheme: over.scheme ?? "exact", network: over.network ?? "eip155:8453", payTo: over.payTo ?? WALLET, amount: over.amount ?? "6000", asset: "USDC", extra: null },
    ],
    extensions: null,
  };
}

function res(status, ch, { inBody = false, bodyText = "" } = {}) {
  const header = ch && !inBody ? JSON.stringify(ch) : null;
  const body = inBody && ch ? JSON.stringify(ch) : bodyText;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => (String(n).toLowerCase() === "payment-required" ? header : null) },
    text: async () => body,
  };
}

// mock fetch: queue of responses (one per HTTP call), records seen inits
function mockFetch(queue, seen = []) {
  let i = 0;
  const f = async (url, init) => {
    seen.push(init || {});
    const r = queue[i++];
    if (!r) throw new Error("mock queue exhausted");
    if (r === "throw") throw new Error("connect ECONNREFUSED");
    return r;
  };
  f.calls = () => i;
  return f;
}

function checkOk(result, id) {
  const c = (result.checks || []).find((x) => x.id === id);
  return c ? c.ok : null;
}
function checkDetail(result, id) {
  const c = (result.checks || []).find((x) => x.id === id);
  return c ? c.detail : null;
}

(async () => {
  // ---- validate: invalid URL rejection ----
  for (const bad of ["", "not-a-url", "ftp://seller.com/x", "http://localhost/x", "http://127.0.0.1/x", "http://10.0.0.1/x", "http://[::1]/x", "https://user:pw@seller.com/x", "https://seller.com:8443/x", "https://intranet.local/x"]) {
    t("validate rejects " + JSON.stringify(bad), tool.validate({ url: bad }).ok === false);
  }
  t("validate accepts clean url", tool.validate({ url: "https://api.seller.com/x402/tool" }).ok === true);
  t("meta: slug/price", tool.slug === "x402-payee-binding-check" && tool.priceAtomic === 3000 && tool.priceLabel === "0.003");

  // ---- 1. happy path: all 7 checks pass -> bound ----
  const u1 = U("bound");
  const good1 = challenge(u1);
  const f1 = mockFetch([res(402, good1), res(402, good1)]);
  const r1 = await tool.run({ url: u1 }, { fetch: f1 });
  t("bound: ok true", r1.ok === true, r1);
  t("bound: verdict bound", r1.result && r1.result.verdict === "bound", r1.result);
  t("bound: bound === 7", r1.result && r1.result.bound === 7, r1.result && r1.result.checks);
  t("bound: 7 checks with ids", r1.result && r1.result.checks.length === 7 && r1.result.checks.every((c) => c.id && typeof c.ok === "boolean" && typeof c.detail === "string"));
  t("bound: output fields", r1.result.url === u1 && typeof r1.result.checked_at === "string" && typeof r1.result.note === "string");
  t("bound: status check detail", checkOk(r1.result, "status_402_present") === true);
  t("bound: challenge only in header is parsed", checkOk(r1.result, "single_pay_to_accept") === true);

  // ---- no payment header ever sent ----
  const seen1 = [];
  const u1h = U("hdr-check");
  const f1h = mockFetch([res(402, challenge(u1h)), res(402, challenge(u1h))], seen1);
  await tool.run({ url: u1h }, { fetch: f1h });
  t("fetches are plain GET without payment headers", seen1.length === 2 && seen1.every((init) => init.method === "GET" && !("x-payment" in (init.headers || {})) && !("payment-signature" in (init.headers || {}))), seen1);

  // ---- challenge delivered in the body (header fallback) ----
  const u1b = U("bound-body");
  const f1b = mockFetch([res(402, challenge(u1b), { inBody: true }), res(402, challenge(u1b), { inBody: true })]);
  const r1b = await tool.run({ url: u1b }, { fetch: f1b });
  t("bound: body-only challenge still bound", r1b.result.verdict === "bound" && r1b.result.bound === 7, r1b.result && r1b.result.checks);

  // ---- check 1: no 402 -> every check fails -> unbound ----
  const u2 = U("no402");
  const f2 = mockFetch([res(200, null, { bodyText: '{"ok":true}' }), res(200, null, { bodyText: '{"ok":true}' })]);
  const r2 = await tool.run({ url: u2 }, { fetch: f2 });
  t("no402: status check fails", checkOk(r2.result, "status_402_present") === false);
  t("no402: verdict unbound (0 of 7)", r2.result.verdict === "unbound" && r2.result.bound === 0, r2.result && r2.result.checks);

  // ---- check 2: two accepts with payTo -> not single ----
  const u3 = U("two-accepts");
  const ch3 = challenge(u3, { accepts: [
    { scheme: "exact", network: "eip155:8453", payTo: WALLET, amount: "6000", asset: "USDC" },
    { scheme: "exact", network: "eip155:8453", payTo: WALLET2, amount: "6000", asset: "USDC" },
  ] });
  const r3 = await tool.run({ url: u3 }, { fetch: mockFetch([res(402, ch3), res(402, ch3)]) });
  t("two accepts: single_pay_to_accept fails", checkOk(r3.result, "single_pay_to_accept") === false, checkDetail(r3.result, "single_pay_to_accept"));
  t("two accepts: verdict partial", r3.result.verdict === "partial" && r3.result.bound > 0 && r3.result.bound < 7);

  // ---- check 3: payTo swaps between fetches ----
  const u4 = U("wallet-swap");
  const r4 = await tool.run({ url: u4 }, { fetch: mockFetch([res(402, challenge(u4, { payTo: WALLET })), res(402, challenge(u4, { payTo: WALLET2 }))]) });
  t("wallet swap: pay_to_stable fails", checkOk(r4.result, "pay_to_stable") === false, checkDetail(r4.result, "pay_to_stable"));
  t("wallet swap: payTo case-insensitive still stable", (await tool.run({ url: (u4 + "x"), fetch: undefined }, { fetch: mockFetch([res(402, challenge(u4 + "x", { payTo: WALLET.toUpperCase() })), res(402, challenge(u4 + "x", { payTo: WALLET.toLowerCase() }))]) })).result.checks.find((c) => c.id === "pay_to_stable").ok === true);

  // ---- check 4: amount stability + positive integer string ----
  const u5 = U("amount-change");
  const r5 = await tool.run({ url: u5 }, { fetch: mockFetch([res(402, challenge(u5, { amount: "6000" })), res(402, challenge(u5, { amount: "9000" }))]) });
  t("amount change: check fails", checkOk(r5.result, "amount_stable_positive_int") === false);
  const u5b = U("amount-decimal");
  const r5b = await tool.run({ url: u5b }, { fetch: mockFetch([res(402, challenge(u5b, { amount: "12.5" })), res(402, challenge(u5b, { amount: "12.5" }))]) });
  t("decimal amount rejected", checkOk(r5b.result, "amount_stable_positive_int") === false);
  const u5c = U("amount-zero");
  const r5c = await tool.run({ url: u5c }, { fetch: mockFetch([res(402, challenge(u5c, { amount: "0" })), res(402, challenge(u5c, { amount: "0" }))]) });
  t("zero amount rejected", checkOk(r5c.result, "amount_stable_positive_int") === false);
  const u5d = U("amount-numeric-type");
  const r5d = await tool.run({ url: u5d }, { fetch: mockFetch([res(402, challenge(u5d, { amount: 6000 })), res(402, challenge(u5d, { amount: 6000 }))]) });
  t("non-string amount rejected", checkOk(r5d.result, "amount_stable_positive_int") === false);

  // ---- check 5: resource.url substitution ----
  const u6 = U("resource-swap");
  const r6 = await tool.run({ url: u6 }, { fetch: mockFetch([res(402, challenge(u6, { resourceUrl: "http://other.example.com/cheap" })), res(402, challenge(u6, { resourceUrl: "http://other.example.com/cheap" }))]) });
  t("resource substitution: check fails", checkOk(r6.result, "resource_url_matches") === false, checkDetail(r6.result, "resource_url_matches"));

  // ---- check 6: x402Version 1 ----
  const u7 = U("v1");
  const r7 = await tool.run({ url: u7 }, { fetch: mockFetch([res(402, challenge(u7, { x402Version: 1 })), res(402, challenge(u7, { x402Version: 1 }))]) });
  t("x402Version 1: check fails", checkOk(r7.result, "x402_version_2") === false);

  // ---- check 7: wrong scheme / non-eip155 network ----
  const u8 = U("scheme");
  const r8 = await tool.run({ url: u8 }, { fetch: mockFetch([res(402, challenge(u8, { scheme: "utxo" })), res(402, challenge(u8, { scheme: "utxo" }))]) });
  t("scheme utxo: check fails", checkOk(r8.result, "scheme_exact_eip155") === false);
  const u8b = U("network-sol");
  const r8b = await tool.run({ url: u8b }, { fetch: mockFetch([res(402, challenge(u8b, { network: "solana:mainnet" })), res(402, challenge(u8b, { network: "solana:mainnet" }))]) });
  t("network solana: check fails", checkOk(r8b.result, "scheme_exact_eip155") === false);

  // ---- cache: second call within 5 min does not refetch ----
  const u9 = U("cache");
  const f9 = mockFetch([res(402, challenge(u9)), res(402, challenge(u9))]);
  const a9 = await tool.run({ url: u9 }, { fetch: f9 });
  const b9 = await tool.run({ url: u9 }, { fetch: f9 });
  t("cache: exactly 2 HTTP fetches for 2 runs", f9.calls() === 2, f9.calls());
  t("cache: same verdict both runs", a9.result.verdict === b9.result.verdict && a9.result.bound === b9.result.bound);

  // ---- unreachable: no payment taken ----
  const u10 = U("down");
  const r10 = await tool.run({ url: u10 }, { fetch: mockFetch(["throw"]) });
  t("unreachable: ok false, 424, no payment", r10.ok === false && r10.status === 424 && r10.error === "endpoint_unreachable" && /no payment was taken/.test(r10.note || ""), r10);

  // ---- blocked host surfaces as 400 via the real ssrf guard (no fetch mock -> guardedFetch) ----
  const u11 = "http://169.254.169.254/latest/meta-data";
  const r11 = await tool.run({ url: u11 });
  t("link-local host refused", r11.ok === false && r11.status === 400 && String(r11.error).startsWith("blocked_"), r11);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
