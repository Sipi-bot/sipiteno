import assert from "node:assert/strict";
import * as mod from "../api/_lib/x402tools/x402-prompt-cache-economics.mjs";

const tool = Object.values(mod).find((v) => v && typeof v === "object" && v.slug && (v.run || v.outputSchema));
assert(tool, "tool export present");
let n = 0;
assert.equal(typeof tool.run, "function"); n++;
assert.ok(tool.description.length >= 80 && tool.description.length <= 500, "description length"); n++;
assert(tool.exampleQuery && typeof tool.exampleQuery === "object", "exampleQuery present"); n++;
assert.equal(typeof tool.validate, "function"); n++;
assert.equal(tool.validate(tool.exampleQuery).ok, true, "validate(exampleQuery) ok"); n++;
assert(tool.outputSchema && tool.outputSchema.properties, "outputSchema.properties"); n++;
assert(tool.outputExample, "outputExample present"); n++;
const out = await tool.run(tool.validate(tool.exampleQuery).value, { fetch: globalThis.fetch });
assert(out && out.result, "run returns result"); n++;
for (const k of tool.outputSchema.required || []) assert(k in out.result, "required key " + k); n++;
assert(!JSON.stringify(out).includes("NaN"), "no NaN in output"); n++;

console.log(`PASS: ${n} FAIL: 0`);
process.exit(0);
