// x402-secure-random: cryptographic random values, offline. Agents
// need draws for jitter, backoff, sampling, test fixtures, keys and
// dice. Send mode=int|float|hex|base64|dice (default int), count=
// 1 to 100 (default 1), min/max for int (default 0/100), bits= for
// hex (8-256, default 32), len= for base64 (8-64, default 16),
// sides= for dice (2-100, default 6). Every draw uses crypto strong
// randomness, never Math.random. $0.002 USDC on Base. Preview at
// /api/x402/x402-secure-random-preview.

import crypto from "node:crypto";

export const secureRandomTool = {
  slug: "x402-secure-random",
  path: "/api/x402/x402-secure-random",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Secure Random",
  tags: ["data", "dev"],
  description:
    "Cryptographic random values, offline. Agents need draws for jitter, backoff, sampling, test fixtures, keys and dice. Send mode=int|float|hex|base64|dice (default int), count 1-100, min/max for int, bits for hex, len for base64, sides for dice. Every draw uses a crypto strong random source, never Math.random, with rejection sampling so ranges stay unbiased. $0.002 USDC on Base. Free preview at /api/x402/x402-secure-random-preview.",
  params: {
    mode: { description: "int|float|hex|base64|dice" },
    count: { description: "draws, 1-100" },
    min: { description: "int lower bound" },
    max: { description: "int upper bound" },
    bits: { description: "hex bits, 8-256" },
    len: { description: "base64 length, 8-64" },
    sides: { description: "dice sides, 2-100" },
  },
  required: [],
  exampleQuery: { mode: "hex", bits: "64", count: "3" },
  outputSchema: { type: "object", properties: { values: { type: "array" }, "mode": { "type": "string" }, "count": { "type": "number" } }, required: ["values"] },
  outputExample: { mode: "hex", count: 3, values: ["3f9a1c7e5d2b8046", "a1e84f0c7b3d5926", "c74d09fe1b6a83d5"] },
  validate(q) {
    const mode = q?.mode && ["int", "float", "hex", "base64", "dice"].includes(q.mode) ? q.mode : "int";
    let count = 1;
    if (q?.count !== undefined && q?.count !== "") {
      count = Number(q.count);
      if (!Number.isInteger(count) || count < 1 || count > 100) return { ok: false, error: "bad_count" };
    }
    let min = 0, max = 100;
    if (q?.min !== undefined && q?.min !== "") min = Number(q.min);
    if (q?.max !== undefined && q?.max !== "") max = Number(q.max);
    if (mode === "int" && (!Number.isInteger(min) || !Number.isInteger(max) || min >= max || max - min > 2 ** 48))
      return { ok: false, error: "bad_range" };
    let bits = 32;
    if (mode === "hex" && q?.bits !== undefined && q?.bits !== "") {
      bits = Number(q.bits);
      if (!Number.isInteger(bits) || bits < 8 || bits > 256) return { ok: false, error: "bad_bits" };
    }
    let len = 16;
    if (mode === "base64" && q?.len !== undefined && q?.len !== "") {
      len = Number(q.len);
      if (!Number.isInteger(len) || len < 8 || len > 64) return { ok: false, error: "bad_len" };
    }
    let sides = 6;
    if (mode === "dice" && q?.sides !== undefined && q?.sides !== "") {
      sides = Number(q.sides);
      if (!Number.isInteger(sides) || sides < 2 || sides > 100) return { ok: false, error: "bad_sides" };
    }
    return { ok: true, value: { mode, count, min, max, bits, len, sides } };
  },
  async run(v) {
    const values = [];
    for (let i = 0; i < v.count; i++) {
      if (v.mode === "int") {
        const span = BigInt(v.max) - BigInt(v.min) + 1n;
        values.push((BigInt(v.min) + randBelow(span)).toString());
      } else if (v.mode === "float") {
        values.push(Number((crypto.randomBytes(6).readUIntBE(0, 6) / 2 ** 48).toFixed(8)));
      } else if (v.mode === "hex") {
        values.push(crypto.randomBytes(Math.ceil(v.bits / 8)).toString("hex").slice(0, v.bits / 4));
      } else if (v.mode === "base64") {
        values.push(crypto.randomBytes(v.len * 2).toString("base64url").slice(0, v.len));
      } else {
        values.push(Number(randBelow(BigInt(v.sides)) + 1n));
      }
    }
    return { ok: true, result: { mode: v.mode, count: v.count, values } };
  },
};

function randBelow(span) {
  if (span <= 256n) {
    const rejection = 256n - (256n % span);
    let b;
    do { b = BigInt(crypto.randomBytes(1)[0]); } while (b >= rejection);
    return b % span;
  }
  const bytes = Math.ceil(span.toString(2).length / 8);
  const limit = (1n << BigInt(bytes * 8)) - ((1n << BigInt(bytes * 8)) % span);
  let x;
  do { x = BigInt("0x" + crypto.randomBytes(bytes).toString("hex")); } while (x >= limit);
  return x % span;
}
