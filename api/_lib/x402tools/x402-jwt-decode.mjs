// x402-jwt-decode: decode a JWT and tell an agent what matters.
// Agents live on JWTs (service tokens, API sessions) and constantly need
// "what is in this token and when does it die" without a library or a key.
// Send the JWT and I split header/payload, humanize iat/nbf/exp into real
// dates and time-left, flag expired / not-yet-valid / short-lived tokens,
// and optionally pull one claim. Signature is NOT verified (no key here);
// the result is labeled unverified so it is safe for debugging, not auth.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-jwt-decode-preview.

export const jwtDecodeTool = {
  slug: "x402-jwt-decode",
  path: "/api/x402/x402-jwt-decode",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 JWT Decode",
  tags: ["auth", "security", "dev", "debug"],
  description:
    "Decode a JWT and tell an agent what matters: header, payload, iat/nbf/exp as real dates with time remaining, expired / not-yet-valid / short-lived flags, and an optional claim picker via claim=name. Signature is NOT verified (offline, no key); results are labeled unverified, for debugging not auth. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-jwt-decode-preview.",
  params: {
    jwt: { description: "JWT token (compact JWS form)", example: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTEiLCJleHAiOjk5OTk5OTk5OTl9.x" },
    claim: { description: "Optional: return just this claim from the payload", example: "exp" },
  },
  required: ["jwt"],
  exampleQuery: { jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTEiLCJleHAiOjk5OTk5OTk5OTl9.x" },
  outputSchema: {
    type: "object",
    properties: { header: { type: "object" }, payload: { type: "object" }, "times": { "type": "object" }, "flags": { "type": "object" }, "signature_verified": { "type": "boolean" }, "warnings": { "type": "array" } },
    required: ["header", "payload"],
  },
  outputExample: {
      "header": {
        "alg": "HS256"
      },
      "payload": {
        "sub": "u-1",
        "exp": 9999999999
      },
      "times": {
        "issued_at": null,
        "not_before": null,
        "expires_at": "2286-11-20T17:46:39Z",
        "seconds_left": 8202749240,
        "human_left": "94939 days 5 hours"
      },
      "flags": {
        "expired": false,
        "not_yet_valid": false,
        "short_lived": false,
        "algorithm": "HS256"
      },
      "signature_verified": false,
      "warnings": [
        "signature NOT verified: offline decode only, do not use for auth decisions"
      ]
    },
  validate(q) {
    const jwt = String(q?.jwt || "").trim();
    const claim = String(q?.claim || "").trim();
    if (!jwt) return { ok: false, error: "missing_jwt" };
    if (jwt.length > 8000) return { ok: false, error: "too_long", hint: "up to 8000 chars" };
    return { ok: true, value: { jwt, claim } };
  },
  async run(v) {
    const b64u = (s) => JSON.parse(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const parts = v.jwt.split(".");
    if (parts.length < 2) return { ok: true, result: { error: "invalid_jwt", hint: "expected header.payload[.signature]", warnings: ["found " + parts.length + " segment(s), need at least 2"] } };
    let header, payload;
    const warnings = ["signature NOT verified: offline decode only, do not use for auth decisions"];
    try { header = b64u(parts[0]); } catch { return { ok: true, result: { error: "invalid_header", warnings } }; }
    try { payload = b64u(parts[1]); } catch { return { ok: true, result: { error: "invalid_payload", header, warnings } }; }
    const now = Math.floor(Date.now() / 1000);
    const humanLeft = (s) => {
      if (s <= 0) return "expired";
      const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
      const bits = [d && d + " days", h && h + " hours", m && m + " minutes"].filter(Boolean);
      return bits.slice(0, 2).join(" ") || s + " seconds";
    };
    const times = {
      issued_at: payload.iat ? new Date(payload.iat * 1000).toISOString().replace(".000Z", "Z") : null,
      not_before: payload.nbf ? new Date(payload.nbf * 1000).toISOString().replace(".000Z", "Z") : null,
      expires_at: payload.exp ? new Date(payload.exp * 1000).toISOString().replace(".000Z", "Z") : null,
      seconds_left: payload.exp ? payload.exp - now : null,
      human_left: payload.exp ? humanLeft(payload.exp - now) : null,
    };
    const flags = {
      expired: payload.exp ? payload.exp < now : null,
      not_yet_valid: payload.nbf ? payload.nbf > now : false,
      short_lived: payload.exp && payload.iat ? payload.exp - payload.iat <= 600 : false,
      algorithm: header.alg || null,
    };
    if (flags.expired) warnings.push("token is EXPIRED");
    if (flags.short_lived) warnings.push("token is short-lived (<=10 min lifetime)");
    const result = { header, payload, times, flags, signature_verified: false, warnings };
    if (v.claim) {
      const val = payload[v.claim];
      if (val === undefined) return { ok: true, result: { ...result, value: null, warnings: [...warnings, "claim '" + v.claim + "' not found in payload"] } };
      result.value = typeof val === "object" ? JSON.stringify(val) : val;
    }
    return { ok: true, result };
  },
};
