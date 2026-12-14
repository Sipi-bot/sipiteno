// x402-secret-token: crypto-random tokens and ids, offline.
// Agents mint test credentials, correlation ids, nonces and
// API-key-like strings all the time. Send format= hex |
// base64url | groups (default hex), len= characters 8-128
// (default 32), count= tokens 1-20 (default 1), and optional
// prefix= a literal prefix such as sk_test_ (max 24 chars,
// counts toward len). Result is one string per token, drawn
// from node:crypto random bytes, no seed, no reuse. Bad
// formats or sizes are rejected. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-secret-token-preview.

import crypto from "node:crypto";

function gen(format, len) {
  if (format === "hex") return crypto.randomBytes(Math.ceil(len / 2)).toString("hex").slice(0, len);
  const bytes = crypto.randomBytes(len * 2);
  const b64 = bytes.toString("base64url").replace(/[-_]/g, (c) => (c === "-" ? "a" : "b"));
  return b64.slice(0, len);
}

export const secretTokenTool = {
  slug: "x402-secret-token",
  path: "/api/x402/x402-secret-token",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Secret Token",
  tags: ["security", "dev"],
  description:
    "Crypto-random tokens and ids, offline. Agents mint test credentials, correlation ids, nonces and API-key-like strings all the time. Send format= hex|base64url|groups (default hex), len= 8-128 characters (default 32), count= 1-20 tokens (default 1), and optional prefix= a literal prefix like sk_test_ (max 24 chars, counts toward len). Result is one string per token from node:crypto random bytes, no seed, no reuse. $0.002 USDC on Base. Preview at /api/x402/x402-secret-token-preview.",
  params: {
    format: { description: "hex | base64url | groups", example: "hex" },
    len: { description: "Characters per token (8-128)", example: "32" },
    count: { description: "Tokens per call (1-20)", example: "3" },
    prefix: { description: "Literal prefix, max 24 chars", example: "sk_test_" },
  },
  required: [],
  exampleQuery: { format: "hex", len: "32", count: "2" },
  outputSchema: { type: "object", properties: { tokens: { type: "array" }, "format": { "type": "string" } }, required: ["tokens"] },
  outputExample: {
      "format": "hex",
      "tokens": [
        "72be53caebdea8c4ded652bb52e2a26b",
        "4cf8bd2418a0e069710316e27a9f6e8f"
      ]
    },
  validate(q) {
    let format = "hex";
    if (q?.format !== undefined && q?.format !== "") {
      format = String(q.format).trim().toLowerCase();
      if (!["hex", "base64url", "groups"].includes(format)) return { ok: false, error: "bad_format" };
    }
    let len = 32;
    if (q?.len !== undefined && q?.len !== "") {
      len = Number(q.len);
      if (!Number.isInteger(len) || len < 8 || len > 128) return { ok: false, error: "bad_len" };
    }
    let count = 1;
    if (q?.count !== undefined && q?.count !== "") {
      count = Number(q.count);
      if (!Number.isInteger(count) || count < 1 || count > 20) return { ok: false, error: "bad_count" };
    }
    let prefix = "";
    if (q?.prefix !== undefined && q?.prefix !== "") {
      prefix = String(q.prefix);
      if (prefix.length > 24 || /[^A-Za-z0-9_.-]/.test(prefix)) return { ok: false, error: "bad_prefix" };
    }
    if (format === "groups") len = Math.min(len, 48);
    if (prefix.length >= len) return { ok: false, error: "prefix_too_long" };
    return { ok: true, value: { format, len, count, prefix } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || typeof v.len !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const body = Math.max(8, v.len - v.prefix.length);
    const tokens = [];
    for (let i = 0; i < v.count; i++) {
      let t = gen(v.format === "groups" ? "hex" : v.format, body);
      if (v.format === "groups") t = t.replace(/(.{4})/g, "$1-").replace(/-$/, "");
      tokens.push(v.prefix + t);
    }
    return { ok: true, result: { format: v.format, tokens } };
  },
};
