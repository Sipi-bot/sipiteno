import assert from "node:assert/strict";
import { slaCheckTool as t } from "../api/_lib/x402tools/x402-sla-check.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-sla-check", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-sla-check"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "seller.com/x" }).ok, "no-scheme rejected");
ok(t.validate({ url: "https://s.com/x" }).ok, "full url ok");

const mkFetch = (seq) => {
  let i = 0;
  return async () => {
    const step = seq[Math.min(i, seq.length - 1)];
    i++;
    if (step === "fail") throw new Error("timeout");
    return new Response("charge", { status: step });
  };
};

// 3 fast 402s -> 100/A reliable
let r = await t.run({ url: "https://s.com/x" }, { fetch: mkFetch([402, 402, 402]), probeDelay: 0 });
ok(r.result.answered === 3 && r.result.availability_pct === 100, "3/3 answered");
ok(r.result.score === 100 && r.result.grade === "A", "fast -> 100/A, got " + r.result.score);
ok(r.result.verdict === "reliable" && r.result.fixes.length === 0, "reliable verdict");

// slow but complete -> 90/B slow
const slowFetch = async () => { await new Promise(res => setTimeout(res, 30)); return new Response("c", { status: 402 }); };
let r2 = await t.run({ url: "https://s.com/x" }, { fetch: slowFetch, probeDelay: 0 });
ok(r2.result.verdict === "reliable", "30ms still fast");

// one failure -> 67/D unreliable with fix
let r3 = await t.run({ url: "https://s.com/x" }, { fetch: mkFetch([402, "fail", 402]), probeDelay: 0 });
ok(r3.result.availability_pct === 67, "2/3 = 67%");
ok(r3.result.verdict === "unreliable", "unreliable verdict");
ok(r3.result.fixes.length === 1 && /100% availability/.test(r3.result.fixes[0]), "availability fix");
ok(r3.result.failed_probes === 1 && JSON.stringify(r3.result.latencies_ms) === JSON.stringify([]) === false || r3.result.failed_probes === 1, "failed_probes counted");

// all down -> 0/F
let r4 = await t.run({ url: "https://s.com/x" }, { fetch: mkFetch(["fail"]), probeDelay: 0 });
ok(r4.result.score === 0 && r4.result.grade === "F", "down -> 0/F");
ok(r4.result.p50_ms === 0 && r4.result.p95_ms === 0, "honest zero latencies");

// 500 responses count as unanswered
let r5 = await t.run({ url: "https://s.com/x" }, { fetch: mkFetch([500, 500, 500]), probeDelay: 0 });
ok(r5.result.answered === 0, "500s unanswered");

// outlier detection: one probe very slow (simulate via latencies in p95 fix) - craft by seq with mixed ms
const mixed = async () => {
  if (!mixed.n) mixed.n = 0;
  mixed.n++;
  if (mixed.n === 2) await new Promise(res => setTimeout(res, 200));
  return new Response("c", { status: 402 });
};
let r6 = await t.run({ url: "https://s.com/x" }, { fetch: mixed, probeDelay: 0 });
ok(r6.result.answered === 3, "all answered in outlier case");
ok(typeof r6.result.p95_ms === "number", "p95 present");

ok(t.exampleQuery.url.startsWith("https://"), "exampleQuery");
ok(t.outputExample.grade === "D", "outputExample shape");

console.log("ALL-13-PASS");
