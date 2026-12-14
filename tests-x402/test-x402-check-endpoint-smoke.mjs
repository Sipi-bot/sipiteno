import assert from "node:assert/strict";
import * as mod from "../api/_lib/x402tools/x402-check-endpoint.mjs";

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
// network tool: no offline run assertions

console.log(`PASS: ${n} FAIL: 0`);
process.exit(0);
