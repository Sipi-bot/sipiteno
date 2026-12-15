import assert from "node:assert/strict";
import { mgReadinessTool as t } from "../api/_lib/x402tools/x402-monetization-gateway-readiness.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-monetization-gateway-readiness", "slug");
ok(t.priceAtomic === 3000 && t.priceLabel === "0.003", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-monetization-gateway-readiness"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "seller.com/api/x" }).ok, "no-scheme url rejected");
ok(t.validate({ url: "https://s.com/api/x" }).ok, "full url ok");

const good = { x402Version: 2, resource: { url: "https://s.com/api" }, accepts: [{ scheme: "exact", network: "eip155:8453", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", amount: "3000", payTo: "0x" + "a".repeat(40), maxTimeoutSeconds: 3600 }] };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");

// MG native: header style, everything valid -> 100/A
const mg = (body) => async () => new Response(body, { status: 402, headers: { "payment-required": b64(good) } });
let r = await t.run({ url: "https://s.com/api" }, { fetch: mg("charged") });
ok(r.result.status === 402, "402 seen");
ok(r.result.style === "mg_native", "mg_native style");
ok(r.result.score === 100 && r.result.grade === "A", "full MG native -> 100/A, got " + r.result.score);
ok(r.result.fixes.length === 0, "no fixes");

// classic body-only challenge -> 70/C style x402_classic
const classic = async () => new Response(JSON.stringify({ error: "payment_required", x402Version: 2, accepts: good.accepts }), { status: 402 });
let r2 = await t.run({ url: "https://s.com/api" }, { fetch: classic });
ok(r2.result.style === "x402_classic", "classic style");
ok(r2.result.score === 70, "classic -> 70, got " + r2.result.score);
ok(r2.result.fixes.some(f => /PAYMENT-REQUIRED/.test(f)), "header upgrade fix offered");

// broken accepts: bad network + float amount + no timeout
const bad = { accepts: [{ scheme: "exact", network: "base", asset: "x", amount: "0.003", payTo: "0x" + "a".repeat(40) }] };
const hdrBad = async () => new Response("x", { status: 402, headers: { "payment-required": b64(bad) } });
let r3 = await t.run({ url: "https://s.com/api" }, { fetch: hdrBad });
ok(r3.result.score === 75, "header + valid scheme/payTo, broken net/amount/timeout -> 75, got " + r3.result.score);
ok(r3.result.fixes.length === 3, "three fixes: caip2, atomic, timeout");

// not a paid endpoint -> 200
const ok200 = async () => new Response("free", { status: 200 });
let r4 = await t.run({ url: "https://s.com/free" }, { fetch: ok200 });
ok(r4.result.score === 0 && r4.result.grade === "F", "free endpoint -> 0/F");
ok(r4.result.fixes.some(f => /did not answer 402/.test(f)), "402 fix present");

// unreachable endpoint
const down = async () => { throw new Error("down"); };
let r5 = await t.run({ url: "https://s.com/x" }, { fetch: down });
ok(r5.ok === true && r5.result.score === 0, "unreachable -> honest 0, no throw");

ok(t.exampleQuery.url.startsWith("https://"), "exampleQuery");
ok(t.outputExample.style === "x402_classic", "outputExample shape");

console.log("ALL-14-PASS");
