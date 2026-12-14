// x402-hash: sha-256, sha-384, sha-512 and md5 digests plus
// HMAC signatures, all offline. Agents sign webhooks, verify
// downloads and fingerprint payloads. Send text= the input,
// algo= one of sha256, sha384, sha512, md5 (default sha256),
// and optional key= for HMAC output. out= hex (default) or
// base64. Wrong algo names are rejected, so a silent mismatch
// never happens. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-hash-preview.

import crypto from "node:crypto";

export const hashTool = {
  slug: "x402-hash",
  path: "/api/x402/x402-hash",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Hash",
  tags: ["security", "data"],
  description:
    "sha-256, sha-384, sha-512 and md5 digests plus HMAC signatures, all offline. Agents sign webhooks, verify downloads and fingerprint payloads. Send text= the input, algo= sha256, sha384, sha512 or md5 (default sha256), optional key= for HMAC output, out= hex (default) or base64. Wrong algo names are rejected so a silent mismatch never happens. $0.002 USDC on Base. Preview at /api/x402/x402-hash-preview.",
  params: {
    text: { description: "Input to digest", example: "hello" },
    algo: { description: "sha256 | sha384 | sha512 | md5", example: "sha256" },
    key: { description: "HMAC key (optional)", example: "whsec123" },
    out: { description: "hex | base64", example: "hex" },
  },
  required: ["text"],
  exampleQuery: { text: "hello", algo: "sha256" },
  outputSchema: { type: "object", properties: { digest: { type: "string" }, "algo": { "type": "string" }, "hmac": { "type": "boolean" }, "encoding": { "type": "string" } }, required: ["digest"] },
  outputExample: {
      "algo": "sha256",
      "hmac": false,
      "encoding": "hex",
      "digest": "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text) return { ok: false, error: "missing_text" };
    if (text.length > 100000) return { ok: false, error: "too_long" };
    const ALGOS = { sha256: "sha256", sha384: "sha384", sha512: "sha512", md5: "md5" };
    const algo = String(q?.algo ?? "sha256").trim().toLowerCase().replace(/[-_\s]/g, "");
    if (!ALGOS[algo]) return { ok: false, error: "bad_algo" };
    const key = q?.key === undefined || q?.key === null || String(q.key) === "" ? null : String(q.key);
    const out = String(q?.out ?? "hex").trim().toLowerCase() === "base64" ? "base64" : "hex";
    return { ok: true, value: { text, algo: ALGOS[algo], key, out } };
  },
  async run(v) {
    let digest;
    if (v.key) digest = crypto.createHmac(v.algo, v.key).update(v.text, "utf8").digest(v.out);
    else digest = crypto.createHash(v.algo).update(v.text, "utf8").digest(v.out);
    return { ok: true, result: { algo: v.algo, hmac: !!v.key, encoding: v.out, digest } };
  },
};
