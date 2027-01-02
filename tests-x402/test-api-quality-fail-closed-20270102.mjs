// Regression: 2 Jan 2027 API quality sweep (D3). Upstream down => ok:false (no settlement); upstream answering => ok:true.
import assert from "node:assert/strict";
import { llmsTxtVerdictTool } from "../api/_lib/x402tools/x402-llms-txt-verdict.mjs";
import { emailDnsVerdictTool } from "../api/_lib/x402tools/x402-email-dns-verdict.mjs";
import { nicheScannerTool } from "../api/_lib/x402tools/x402-niche-scanner.mjs";

const down = async () => { throw new Error("UPSTREAM_DOWN"); };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let pass = 0;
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
console.log("PASS", pass);
