import assert from "node:assert/strict";
import { testBuyReadinessTool as t } from "../api/_lib/x402tools/x402-test-buy-readiness.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];

ok(t.slug === "x402-test-buy-readiness", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-test-buy-readiness"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "nope" }).ok, "bad url rejected");
ok(t.validate({ url: "https://s.com/x" }).value.url === "https://s.com/x", "valid url");

// full mock seller: 402 with payment details + preview, manifest lists tool, fast
const seller = (url) => {
  if (url === "https://good.com/api/x402/tool") return new Response(JSON.stringify({ error: "payment_required", payTo: "0xabc", amount: "2000", preview: "https://good.com/api/x402/tool-preview" }), { status: 402 });
  if (url === "https://good.com/.well-known/x402") return new Response(JSON.stringify({ resources: [{ url: "https://good.com/api/x402/tool" }] }), { status: 200 });
  throw new Error("404 " + url);
};
let r = await t.run({ url: "https://good.com/api/x402/tool" }, { fetch: seller, lookup, probeDelay: 0 });
ok(r.result.test_buy_pass === true && r.result.score === 100 && r.result.grade === "A", "good seller 100/A");
ok(r.result.checks.length === 5 && r.result.fixes.length === 0, "5 checks, no fixes");

// manifest missing -> 80/B
const noMani = (url) => {
  if (url.includes("well-known")) throw new Error("no manifest");
  return new Response(JSON.stringify({ payTo: "0xabc", preview: 1 }), { status: 402 });
};
let r2 = await t.run({ url: "https://bad.com/api/tool" }, { fetch: noMani, lookup, probeDelay: 0 });
ok(r2.result.score === 80 && r2.result.test_buy_pass === false, "no manifest -> 80/B, got " + r2.result.score);
ok(r2.result.fixes.some(f => /manifest/.test(f)), "manifest fix");

// body has no payment details, no preview -> 65/C
const bare = (url) => {
  if (url.includes("well-known")) return new Response(JSON.stringify({ resources: [{ url: "https://bare.com/api/x" }] }), { status: 200 });
  return new Response("payment needed", { status: 402 });
};
let r3 = await t.run({ url: "https://bare.com/api/x" }, { fetch: bare, lookup, probeDelay: 0 });
ok(r3.result.score === 65 && r3.result.grade === "C", "bare 402 -> 65/C, got " + r3.result.score);

// endpoint never answers (timeout), manifest ok -> 20/E with 4 fixes
const dead = async (url) => {
  if (url.includes("well-known")) return new Response(JSON.stringify({ resources: [{ url: "https://off.com/api/x" }] }), { status: 200 });
  throw new Error("timeout");
};
let r4 = await t.run({ url: "https://off.com/api/x" }, { fetch: dead, lookup, probeDelay: 0 });
ok(r4.result.score === 20 && r4.result.grade === "E", "dead endpoint -> 20/E, got " + r4.result.score);
ok(r4.result.fixes.length === 4, "4 fixes for dead endpoint");

// 200 instead of 402 (no payment wall) -> answers_402_fast fails
const open = (url) => {
  if (url.includes("well-known")) return new Response("{}", { status: 200 });
  return new Response("here is data for free", { status: 200 });
};
let r5 = await t.run({ url: "https://open.com/api/x" }, { fetch: open, lookup, probeDelay: 0 });
ok(r5.result.checks.find(c => c.key === "answers_402_fast").pass === false, "no 402 wall flagged");

ok(t.exampleQuery.url.startsWith("https://"), "exampleQuery");
ok(t.outputExample.checks.length === 5, "outputExample shape");

console.log("ALL-12-PASS");
