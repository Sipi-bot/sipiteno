// Regression: 2 Jan 2027 API quality sweep (D3). Upstream down => ok:false (no settlement); upstream answering => ok:true.
import assert from "node:assert/strict";
import { llmsTxtVerdictTool } from "../api/_lib/x402tools/x402-llms-txt-verdict.mjs";
import { emailDnsVerdictTool } from "../api/_lib/x402tools/x402-email-dns-verdict.mjs";
import { nicheScannerTool } from "../api/_lib/x402tools/x402-niche-scanner.mjs";

const down = async () => { throw new Error("UPSTREAM_DOWN"); };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let pass = 0;
// ---- QA #182 round 2 (2 Jan 2027). Runs before any successful niche scan so SCAN_CACHE is empty. ----
const check = (c, l) => { assert.ok(c, l); pass++; };
const nicheV0 = nicheScannerTool.validate({ ...(nicheScannerTool.exampleQuery || {}) }).value;
{
  const r = await nicheScannerTool.run(nicheV0, { fetch: async () => json({ error: "internal" }, 500), env: {} });
  check(r.ok === false && r.status === 502, "niche-scanner 500 JSON without results => 502, got " + JSON.stringify(r).slice(0, 140));
}
{
  const r = await nicheScannerTool.run(nicheV0, { fetch: async () => json({ results: [] }, 429), env: {} });
  check(r.ok === false && r.status === 502, "niche-scanner 429 => 502, got " + JSON.stringify(r).slice(0, 140));
}
{
  let n = 0;
  const r = await nicheScannerTool.run(nicheV0, { fetch: async () => { n++; return n === 1 ? json({ results: [] }) : json({ error: "x" }, 503); }, env: {} });
  check(r.ok === false && r.status === 502, "niche-scanner partial failure => 502, got " + JSON.stringify(r).slice(0, 140));
  const d = await nicheScannerTool.run(nicheV0, { fetch: down, env: {} });
  check(d.ok === false && d.status === 502, "niche-scanner failure not cached: later outage still 502, got " + JSON.stringify(d).slice(0, 140));
}

const tools = [
  ["x402-llms-txt-verdict", llmsTxtVerdictTool, async () => new Response("not found", { status: 404 })],
  ["x402-email-dns-verdict", emailDnsVerdictTool, async () => json({ Status: 0, Answer: [{ data: "\"v=spf1 -all\"" }] })],
  ["x402-niche-scanner", nicheScannerTool, async () => json({ results: [] })],
];
for (const [slug, tool, up] of tools) {
  assert.ok(tool && typeof tool.run === "function", slug + " exported");
  const v = tool.validate({ ...(tool.exampleQuery || {}) });
  assert.ok(v.ok, slug + " example validates");
  const d = await tool.run(v.value, { fetch: down, env: {} });
  assert.equal(d.ok, false, slug + " upstream down must be ok:false, got " + JSON.stringify(d).slice(0, 160));
  assert.equal(d.status, 502, slug + " status 502");
  pass++;
  const u = await tool.run(v.value, { fetch: up, env: {} });
  assert.equal(u.ok, true, slug + " upstream answering stays ok:true, got " + JSON.stringify(u).slice(0, 160));
  pass++;
}

// llms-txt-verdict: 5xx or network error on either file => 502; 404 stays a valid "missing"
const llmsV = llmsTxtVerdictTool.validate({ domain: "example.com" }).value;
const byPath = (map) => async (url) => {
  const p = new URL(String(url)).pathname;
  const v = map[p];
  if (v === "throw") throw new Error("ECONNRESET");
  return new Response(v === 200 ? "User-agent: *\nAllow: /\n" : "err", { status: v });
};
for (const [name, map] of [
  ["both 503", { "/llms.txt": 503, "/robots.txt": 503 }],
  ["llms 503 robots 200", { "/llms.txt": 503, "/robots.txt": 200 }],
  ["llms 200 robots 500", { "/llms.txt": 200, "/robots.txt": 500 }],
  ["llms network error robots 200", { "/llms.txt": "throw", "/robots.txt": 200 }],
  ["llms 404 robots network error", { "/llms.txt": 404, "/robots.txt": "throw" }],
]) {
  const r = await llmsTxtVerdictTool.run(llmsV, { fetch: byPath(map), env: {} });
  check(r.ok === false && r.status === 502, "llms-txt " + name + " => 502 ok:false, got " + JSON.stringify(r).slice(0, 140));
}
for (const [name, map] of [
  ["both 404", { "/llms.txt": 404, "/robots.txt": 404 }],
  ["llms 404 robots 200", { "/llms.txt": 404, "/robots.txt": 200 }],
  ["both 200", { "/llms.txt": 200, "/robots.txt": 200 }],
]) {
  const r = await llmsTxtVerdictTool.run(llmsV, { fetch: byPath(map), env: {} });
  check(r.ok === true, "llms-txt " + name + " stays ok:true, got " + JSON.stringify(r).slice(0, 140));
}
console.log("PASS", pass);
const ok2 = await nicheScannerTool.run(nicheV0, { fetch: async () => json({ results: [] }), env: {} });
check(ok2.ok === true, "niche-scanner recovers after failure, got " + JSON.stringify(ok2).slice(0, 140));
