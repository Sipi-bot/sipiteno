// Smoke test for x402-uptime-sla-calculator.mjs (generated). Run: node tests-x402/test-x402-uptime-sla-calculator-smoke.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as mod from "../api/_lib/x402tools/x402-uptime-sla-calculator.mjs";

const EXPECTED = "x402-uptime-sla-calculator";
const safe = (o) => {
  try { return JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() : v)); }
  catch { return String(o); }
};

// find the tool object: object with .slug and .run or .outputSchema
const candidates = Object.values(mod).filter(
  (v) => v && typeof v === "object" && typeof v.slug === "string" && (typeof v.run === "function" || v.outputSchema)
);
const tool = candidates.find((v) => v.slug === EXPECTED) || candidates[0];
assert(tool, "no tool object (.slug + .run/.outputSchema) exported from x402-uptime-sla-calculator.mjs");

assert.strictEqual(tool.slug, EXPECTED, `slug: expected ${EXPECTED}, got ${tool.slug}`);
assert.strictEqual(typeof tool.run, "function", "run is a function");
assert.strictEqual(typeof tool.description, "string", "description is a string");
assert.ok(tool.description.length >= 80, `description length ${tool.description.length} >= 80`);
assert.ok(tool.description.length <= 500, `description length ${tool.description.length} <= 500`);
assert(tool.exampleQuery !== undefined, "exampleQuery exists");
assert.strictEqual(typeof tool.exampleQuery, "object", "exampleQuery is an object");
assert.notStrictEqual(tool.exampleQuery, null, "exampleQuery is not null");
assert.ok(!Array.isArray(tool.exampleQuery), "exampleQuery is not an array");
assert.strictEqual(typeof tool.validate, "function", "validate is a function");
const vres = tool.validate(tool.exampleQuery);
assert(vres && vres.ok === true, `validate(exampleQuery).ok === true (got ${safe(vres)})`);
assert(tool.outputSchema && typeof tool.outputSchema === "object", "outputSchema is an object");
assert(tool.outputSchema.properties && typeof tool.outputSchema.properties === "object", "outputSchema.properties is an object");
assert(tool.outputExample !== undefined, "outputExample exists");

// network tool? read the module source: any fetch( / fetchImpl means live network - stop assertions here
const src = readFileSync(fileURLToPath(new URL("../api/_lib/x402tools/x402-uptime-sla-calculator.mjs", import.meta.url)), "utf8");
if (src.includes("fetch(") || src.includes("fetchImpl")) {
  console.log(`PASS: ${EXPECTED} FAIL: 0`);
  process.exit(0);
}

// pure tool: exercise the real run. validate() may normalize defaults into .value - use it when present.
const input = vres && vres.value && typeof vres.value === "object" ? vres.value : tool.exampleQuery;
const out = await tool.run(input, { fetch: globalThis.fetch });
assert(out && typeof out === "object", `run returns an object (got ${safe(out)})`);
const payload = out.result !== undefined ? out.result : out;
const required = Array.isArray(tool.outputSchema.required) ? tool.outputSchema.required : [];
for (const k of required) {
  assert.ok(Object.prototype.hasOwnProperty.call(payload, k), `outputSchema.required key "${k}" present in run output`);
}
const serialized = safe(out);
assert.ok(!serialized.includes("NaN"), "run output contains no NaN");

console.log(`PASS: ${EXPECTED} FAIL: 0`);
process.exit(0);
