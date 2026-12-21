#!/usr/bin/env node
// Refresh openapi.json description + params for crypto-price and
// x402-price-benchmark from the current tool definitions, so the published
// schema never promises fields the endpoints do not return.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const H = process.env.OPENAPI_HOME || "/Users/sipi/sipiteno";
const p = H + "/public/openapi.json";
const oa = JSON.parse(fs.readFileSync(p, "utf8"));

const mods = [
  ["api/_lib/x402tools/crypto-price.mjs", "cryptoPriceTool"],
  ["api/_lib/x402tools/x402-price-benchmark.mjs", "priceBenchmarkTool"],
  ["api/_lib/x402tools/x402-receipt-verdict.mjs", "receiptVerdictTool"],
  ["api/_lib/x402tools/gas-fees.mjs", "gasFeesTool"],
  ["api/_lib/x402tools/x402-readiness-verdict.mjs", "readinessVerdictTool"],
  ["api/_lib/x402tools/x402-refund-promise-verdict.mjs", "refundPromiseVerdictTool"],
];
for (const [file, exp] of mods) {
  const m = await import(pathToFileURL(H + "/" + file).href);
  const t = m[exp];
  const entry = oa.paths[t.path];
  if (!entry) { console.error("MISSING path:", t.path); process.exit(1); }
  const get = entry.get || entry;
  get.summary = t.slug;
  get.description = t.description;
  get.parameters = Object.entries(t.params).map(([name, def]) => ({
    name,
    in: "query",
    required: (t.required || []).includes(name),
    schema: { type: "string" },
    description: def.description,
  }));
  const pi = (t.priceLabel ? " $" + t.priceLabel : "");
  console.log("refreshed:", t.path, "params:", get.parameters.map(x => x.name + (x.required ? "*" : "")).join(","), pi);
}
fs.writeFileSync(p, JSON.stringify(oa) + "\n");
console.log("written", p);
