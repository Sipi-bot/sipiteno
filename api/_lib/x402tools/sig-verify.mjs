// Sig Verify: per-call wallet-signature verification, pure cryptography (offline ecrecover).
// Two modes: plain personal-signature check, or SIWE (sign-in with Ethereum) with domain and
// nonce binding. Agents use it to confirm a user or peer actually owns the wallet it claims.
// Charged on every well-formed check (deterministic result).

import { verifyMessage as _verifyMessage } from "viem";
import { parseSiweMessage as _parseSiwe } from "viem/siwe";

const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(String(s || "").trim());
const isSig = (s) => /^0x[0-9a-fA-F]+$/.test(String(s || "").trim()) && String(s).length >= 130 && String(s).length <= 134;

export const sigVerifyTool = {
  slug: "sig-verify",
  path: "/api/x402/sig-verify",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Sig Verify",
  tags: ["signature", "siwe", "wallet", "auth", "verification", "agents"],
  description:
    "Use when an agent or wallet claims an identity and you need proof that it signed a message. Per-call wallet-signature verification, pure cryptography, no chain calls: confirm a signature over a message really came from the claimed address, with optional SIWE binding (domain and nonce). Use it to authenticate an agent or user by wallet ownership. $0.005 USDC on Base. Free preview at /api/x402/sig-verify-preview.",
  params: {
    address: { description: "0x address claimed to have signed" },
    message: { description: "Exact signed message text" },
    signature: { description: "0x signature (65-byte personal_sign)" },
    domain: { description: "For SIWE messages: expected domain (optional)" },
    nonce: { description: "For SIWE messages: expected nonce (optional)" },
  },
  required: ["address", "message", "signature"],
  exampleQuery: { address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", message: "hello", signature: "0xf16ea9a3478698f695fd1401bfe27e9e4a7e8e3da94aa72b021125e31fa899cc573c48ea3fe1d4ab61a9db10c19032026e3ed2dbccba5a178235ac27f94504311c" },
  outputSchema: {
    type: "object",
    properties: { valid: { type: "boolean" }, "siwe": { "type": "boolean" }, "parsed_domain": { "type": ["string", "null"] }, "parsed_nonce": { "type": ["string", "null"] }, "parsed_address": { "type": ["string", "null"] }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["valid"],
  },
  outputExample: {
      "valid": true,
      "siwe": false,
      "parsed_domain": null,
      "parsed_nonce": null,
      "parsed_address": null,
      "source": "offline ecrecover (EIP-191), no chain call",
      "note": "valid means the signature over this exact message came from this address. siwe_checks bind the SIWE fields you passed. Charged on every well-formed check."
    },
  validate(q) {
    const a = String(q?.address ?? "").trim();
    if (!isAddress(a)) return { ok: false, error: "invalid_address", hint: "0x signer address" };
    const m = String(q?.message ?? "");
    if (!m) return { ok: false, error: "missing_message", hint: "exact signed message text" };
    const s = String(q?.signature ?? "").trim();
    if (!isSig(s)) return { ok: false, error: "invalid_signature", hint: "0x 65-byte personal_sign signature" };
    return {
      ok: true,
      value: {
        address: a,
        message: m,
        signature: s,
        domain: q?.domain ? String(q.domain).trim() : null,
        nonce: q?.nonce ? String(q.nonce).trim() : null,
      },
    };
  },
  async run(v, _deps) {
    let valid = false;
    try {
      valid = await _verifyMessage({ address: v.address, message: v.message, signature: v.signature });
    } catch (e) {
      // an invalid signature point (bad r/s/v) is a deterministic "not valid" answer, not an error
      valid = false;
    }
    const result = { valid, siwe: false, parsed_domain: null, parsed_nonce: null, parsed_address: null, source: "offline ecrecover (EIP-191), no chain call" };
    const looksSiwe = /wants you to sign in with your Ethereum account/i.test(v.message);
    if (valid && (looksSiwe || v.domain || v.nonce)) {
      try {
        const p = _parseSiwe(v.message);
        result.siwe = true;
        result.parsed_domain = p.domain || null;
        result.parsed_nonce = p.nonce || null;
        result.parsed_address = p.address || null;
        const checks = [];
        if (v.domain) checks.push({ check: "domain", pass: (p.domain || "").toLowerCase() === v.domain.toLowerCase() });
        if (v.nonce) checks.push({ check: "nonce", pass: p.nonce === v.nonce });
        result.siwe_checks = checks;
        result.siwe_valid = checks.every((c) => c.pass);
      } catch { /* not a parseable SIWE message */ }
    }
    result.note = "valid means the signature over this exact message came from this address. siwe_checks bind the SIWE fields you passed. Charged on every well-formed check.";
    return { ok: true, result };
  },
};
