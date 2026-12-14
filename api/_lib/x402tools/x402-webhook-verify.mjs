// x402-webhook-verify: verify HMAC webhook signatures offline,
// timing-safe. Agents that receive webhooks must authenticate
// them before trusting the payload. Send provider= stripe,
// github, shopify or slack, secret= the signing secret,
// payload= the raw body, and the provider's signature header
// value: sig= for stripe (t=...,v1=...), github (sha256=...),
// shopify (base64), slack (v0:t=...,v0=...). Optional
// tolerance= max seconds for stripe/slack timestamps (default
// 300). Result tells valid or invalid plus the recomputed
// digest so a mismatch is debuggable. Wrong providers are
// rejected. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-webhook-verify-preview.

import crypto from "node:crypto";

function timingSafeEq(a, b) {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function expectedFor(provider, secret, payload, timestamp) {
  if (provider === "stripe") {
    return crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  }
  if (provider === "github") {
    return "sha256=" + crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  }
  if (provider === "shopify") {
    return crypto.createHmac("sha256", secret).update(payload, "utf8").digest("base64");
  }
  if (provider === "slack") {
    return crypto.createHmac("sha256", secret).update(`v0:${timestamp}:${payload}`, "utf8").digest("hex");
  }
  return null;
}

function parseSig(provider, sig) {
  const s = String(sig ?? "").trim();
  if (provider === "stripe") {
    const parts = {};
    for (const kv of s.split(",")) {
      const i = kv.indexOf("=");
      if (i > 0) parts[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
    }
    const ts = parts.t ?? "";
    const v1 = parts.v1 ?? "";
    if (!ts || !v1) return null;
    return { timestamp: ts, received: v1 };
  }
  if (provider === "slack") {
    const m = s.match(/^v0:t=([^,]+),v0=([0-9a-f]+)$/i);
    if (!m) return null;
    return { timestamp: m[1], received: m[2] };
  }
  return { timestamp: null, received: s };
}

export const webhookVerifyTool = {
  slug: "x402-webhook-verify",
  path: "/api/x402/x402-webhook-verify",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Webhook Verify",
  tags: ["security", "dev"],
  description:
    "Verify HMAC webhook signatures offline, timing-safe, for Stripe, GitHub, Shopify and Slack. Agents receiving webhooks must authenticate them before trusting the payload. Send provider=, secret=, payload= the raw body and sig= the signature header (stripe t=,v1=; github sha256=; shopify base64; slack v0:t=,v0=). tolerance= seconds for timestamped providers, default 300. Result says valid plus the recomputed digest for debugging. $0.002 USDC on Base. Preview at /api/x402/x402-webhook-verify.",
  params: {
    provider: { description: "stripe | github | shopify | slack", example: "stripe" },
    secret: { description: "Signing secret", example: "whsec_test" },
    payload: { description: "Raw request body", example: '{"id":"evt_1"}' },
    sig: { description: "Signature header value", example: "t=1700000000,v1=abc" },
    tolerance: { description: "Max age seconds (stripe/slack)", example: "300" },
  },
  required: ["provider", "secret", "payload", "sig"],
  exampleQuery: { provider: "github", secret: "whsec_k", payload: "hello", sig: "sha256=ed062bccdd01c342966e8dfc464c30860272e6180000bfb40df1ab8865fa2ed0" },
  outputSchema: { type: "object", properties: {
    "expected_digest": {"type":"string","nullable":true},
    "received": {"type":"string","nullable":true}, valid: { type: "boolean" }, "provider": { "type": "string" }, "reason": { "type": "string" }, "age_seconds": { "type": "number" } }, required: ["valid"] },
  outputExample: {
      "provider": "github",
      "valid": true,
      "expected_digest": "sha256=ed062bccdd01c342966e8dfc464c30860272e6180000bfb40df1ab8865fa2ed0",
      "received": "sha256=ed062bccdd01c342966e8dfc464c30860272e6180000bfb40df1ab8865fa2ed0"
    },
  validate(q) {
    const provider = String(q?.provider ?? "").trim().toLowerCase();
    if (!["stripe", "github", "shopify", "slack"].includes(provider)) return { ok: false, error: "bad_provider" };
    const secret = String(q?.secret ?? "");
    if (!secret) return { ok: false, error: "missing_secret" };
    const payload = String(q?.payload ?? "");
    if (!payload) return { ok: false, error: "missing_payload" };
    if (payload.length > 200000) return { ok: false, error: "payload_too_long" };
    const sig = String(q?.sig ?? "").trim();
    if (!sig) return { ok: false, error: "missing_sig" };
    let tolerance = 300;
    if (q?.tolerance !== undefined && q?.tolerance !== "") {
      tolerance = Number(q.tolerance);
      if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 86400) return { ok: false, error: "bad_tolerance" };
    }
    return { ok: true, value: { provider, secret, payload, sig, tolerance } };
  },
  async run(v) {
    const parsed = parseSig(v.provider, v.sig);
    if (!parsed) return { ok: true, result: { provider: v.provider, valid: false, reason: "unparseable_signature" } };
    if (parsed.timestamp !== null && (v.provider === "stripe" || v.provider === "slack")) {
      const age = Math.abs(Math.floor(Date.now() / 1000) - Number(parsed.timestamp));
      if (age > v.tolerance) return { ok: true, result: { provider: v.provider, valid: false, reason: "timestamp_out_of_tolerance", age_seconds: age } };
    }
    const expected = expectedFor(v.provider, v.secret, v.payload, parsed.timestamp);
    const valid = timingSafeEq(parsed.received.toLowerCase(), expected.toLowerCase());
    return { ok: true, result: { provider: v.provider, valid, expected_digest: expected, received: parsed.received } };
  },
};
