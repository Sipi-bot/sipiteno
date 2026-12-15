#!/usr/bin/env node
// Dump slug + exampleQuery + outputExample from every x402 tool module for the live example sweep.
import { readdirSync } from "fs";
import { pathToFileURL } from "url";

const dir = new URL("../api/_lib/x402tools/", import.meta.url).pathname;
const out = [];
for (const f of readdirSync(dir)) {
  if (!f.startsWith("x402-") || !f.endsWith(".mjs")) continue;
  let mod;
  try {
    mod = await import(pathToFileURL(dir + f).href);
  } catch (e) {
    out.push({ slug: f, error: String(e).slice(0, 80) });
    continue;
  }
  const tool = Object.values(mod).find(
    (x) => x && typeof x === "object" && x.slug && typeof x.run === "function",
  );
  if (!tool) {
    out.push({ slug: f, error: "no tool export" });
    continue;
  }
  out.push({
    slug: tool.slug,
    path: tool.path,
    exampleQuery: tool.exampleQuery || null,
    outputExample: tool.outputExample || null,
    required: tool.required || [],
  });
}
process.stdout.write(JSON.stringify(out));
