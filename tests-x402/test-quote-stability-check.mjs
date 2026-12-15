import assert from "node:assert/strict";
import { quoteStabilityCheckTool as t } from "../api/_lib/x402tools/x402-quote-stability-check.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-quote-stability-check", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-quote-stability-check"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "nope" }).ok, "bad url rejected");
ok(t.validate({ url: "https://s.com/x" }).value.url === "https://s.com/x", "valid url");

const resp402 = (amount, payTo) => new Response(
  "x-payment-required: " + Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: amount, payTo }] })).toString("base64"),
  { status: 402, headers: { "x-payment-required": Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: amount, payTo }] })).toString("base64") } }
);

// stable seller: same quote 4x -> stable, no flags, score 100
const stable = async () => resp402("2000", "0xabc");
let r = await t.run({ url: "https://s.com/x" }, { fetch: stable, probeDelay: 0 });
ok(r.result.probes_answered === 4, "4 answered");
ok(r.result.amount_stable === true && r.result.payto_stable === true && r.result.verdict === "stable", "stable verdict");
ok(r.result.flags.length === 0 && r.result.fixes.length === 0, "no flags/fixes");

// price flips mid-stream -> price_discrimination
let i = 0;
const drifting = async () => { i++; return resp402(i <= 2 ? "2000" : "2500", "0xabc"); };
let r2 = await t.run({ url: "https://s.com/x" }, { fetch: drifting, probeDelay: 0 });
ok(r2.result.flags.includes("price_discrimination"), "price_discrimination flagged");
ok(r2.result.verdict === "unstable_amount" && r2.result.amount_stable === false, "unstable_amount verdict");

// payTo flips -> payto_changed
let j = 0;
const walletFlip = async () => { j++; return resp402("2000", j % 2 ? "0xabc" : "0xdef"); };
let r3 = await t.run({ url: "https://s.com/x" }, { fetch: walletFlip, probeDelay: 0 });
ok(r3.result.flags.includes("payto_changed"), "payto_changed flagged");
ok(r3.result.verdict === "unstable_payto", "unstable_payto verdict");

// dead endpoint -> not_paid, score 0, honest
const dead = async () => { throw new Error("timeout"); };
let r4 = await t.run({ url: "https://s.com/x" }, { fetch: dead, probeDelay: 0 });
ok(r4.result.probes_answered === 0 && r4.result.verdict === "unreachable", "unreachable verdict");
ok(r4.result.flags.includes("not_paid") && r4.result.fixes.length === 1, "not_paid flag + fix");

// plain JSON body quote (no header) also parses
const plain = async () => new Response(JSON.stringify({ accepts: [{ maxAmountRequired: "5000", payTo: "0xkk" }] }), { status: 402 });
let r5 = await t.run({ url: "https://s.com/x" }, { fetch: plain, probeDelay: 0 });
ok(r5.result.probes_answered === 4 && r5.result.amounts.every(a => a === "5000"), "body JSON parse works");

// 200 instead of 402 -> not counted
const open = async () => new Response("free data", { status: 200 });
let r6 = await t.run({ url: "https://s.com/x" }, { fetch: open, probeDelay: 0 });
ok(r6.result.probes_answered === 0 && r6.result.flags.includes("not_paid"), "non-402 ignored");

ok(t.exampleQuery.url.startsWith("https://"), "exampleQuery");
ok(t.outputExample.flags[0] === "price_discrimination", "outputExample shape");

console.log("ALL-13-PASS");
