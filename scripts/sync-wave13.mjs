#!/usr/bin/env node
// Wave 13 sync: add 5 microSaaS-analog tools to manifest, openapi, llms.txt (root+public).
// Registry wiring in api/x402/[tool].mjs is done by hand (imports + TOOLS entries).
import fs from "fs";
import { pathToFileURL } from "url";
import path from "path";

const H = "/Users/sipi/sipiteno";
const SLUGS = [
  ["x402-observability-cost", "observabilityCostTool"],
  ["x402-cdp-event-cost", "cdpEventCostTool"],
  ["x402-session-replay-cost", "sessionReplayCostTool"],
  ["x402-async-video-cost", "asyncVideoCostTool"],
  ["x402-rank-tracking-cost", "rankTrackingCostTool"],
];

const tools = [];
for (const [slug, exp] of SLUGS) {
  const m = await import(pathToFileURL(path.join(H, "api/_lib/x402tools/" + slug + ".mjs")).href);
  const t = m[exp];
  if (!t || t.slug !== slug) { console.error("BAD EXPORT", slug); process.exit(1); }
  tools.push(t);
}

// 1. manifest public/.well-known/x402
const maniPath = H + "/public/.well-known/x402";
const mani = JSON.parse(fs.readFileSync(maniPath, "utf8"));
const have = new Set(mani.resources.map(r => r.url));
for (const t of tools) {
  if (have.has(t.path)) { console.log("manifest skip (exists)", t.slug); continue; }
  mani.resources.push({ url: "https://sipiteno.com" + t.path, description: t.description, methods: [t.method], category: "microsaas-analog" });
}
fs.writeFileSync(maniPath, JSON.stringify(mani, null, 2) + "\n");
console.log("manifest resources:", mani.resources.length);

// 2. openapi.json
const oaPath = H + "/public/openapi.json";
const oa = JSON.parse(fs.readFileSync(oaPath, "utf8"));
for (const t of tools) {
  if (oa.paths[t.path]) { console.log("openapi skip", t.slug); continue; }
  const params = Object.entries(t.params).map(([name, p]) => ({
    name, in: "query", required: t.required.includes(name),
    schema: { type: "string" },
    description: p.description || name,
    example: String(t.exampleQuery[name] ?? "")
  }));
  oa.paths[t.path] = { get: { summary: t.serviceName.replace(/^Sipiteno /, ""), description: t.description, parameters: params,
    responses: { "200": { description: "paid result" }, "402": { description: "x402 v2 payment challenge" } } } };
}
fs.writeFileSync(oaPath, JSON.stringify(oa, null, 2) + "\n");
console.log("openapi paths:", Object.keys(oa.paths).length);

// 3. llms.txt (root + public)
const lineFor = (t) => {
  const short = t.serviceName.replace(/^Sipiteno /, "");
  const firstSentences = t.description.split(/(?<=\.)\s+/).slice(1).join(" ").replace(/ Params:.*$/, "").trim();
  return `- [${short}](https://sipiteno.com${t.path}): ${t.slug} ${firstSentences} $0.002/call.`;
};
for (const f of [H + "/llms.txt", H + "/public/llms.txt"]) {
  let txt = fs.readFileSync(f, "utf8");
  const add = tools.map(lineFor).filter(l => !txt.includes(l.split("](")[1].split(")")[0]));
  if (add.length) {
    if (!txt.endsWith("\n")) txt += "\n";
    txt += add.join("\n") + "\n";
    fs.writeFileSync(f, txt);
  }
  console.log(path.basename(f), "appended", add.length);
}
console.log("WAVE13 SYNC DONE");
