// x402-uuid-gen: fresh UUID v4 identifiers, offline. Agents
// mint request ids, job ids and dedupe keys constantly. Send
// count= how many, 1 to 50 (default 1). Output is an array of
// lowercase hyphenated v4 strings from a cryptographic random
// source. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-uuid-gen-preview.

import crypto from "node:crypto";

export const uuidGenTool = {
  slug: "x402-uuid-gen",
  path: "/api/x402/x402-uuid-gen",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 UUID Gen",
  tags: ["data", "dev"],
  description:
    "Fresh UUID v4 identifiers, offline. Agents mint request ids, job ids and dedupe keys constantly. Send count= how many, 1 to 50 (default 1). Output is an array of lowercase hyphenated v4 strings from a cryptographic random source. $0.002 USDC on Base. Preview at /api/x402/x402-uuid-gen-preview.",
  params: { count: { description: "UUIDs to mint, 1-50", example: "5" } },
  required: [],
  exampleQuery: { count: "3" },
  outputSchema: { type: "object", properties: { uuids: { type: "array" }, "count": { "type": "number" } }, required: ["uuids"] },
  outputExample: { count: 3, uuids: ["1b671a64-40d5-491e-99b0-da01ff1f3341", "6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b", "72667383-4b67-4561-881b-1c6e9b6d1f61"] },
  validate(q) {
    let count = 1;
    if (q?.count !== undefined && q?.count !== "") {
      count = Number(q.count);
      if (!Number.isInteger(count) || count < 1 || count > 50) return { ok: false, error: "bad_count" };
    }
    return { ok: true, value: { count } };
  },
  async run(v) {
    const uuids = Array.from({ length: v.count }, () => crypto.randomUUID());
    return { ok: true, result: { count: v.count, uuids } };
  },
};
