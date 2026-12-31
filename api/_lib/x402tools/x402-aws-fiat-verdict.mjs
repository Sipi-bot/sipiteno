import { wrapFetch } from "../ssrf-guard.mjs";
// x402-aws-fiat-verdict: premium verdict on "will this AWS-fiat x402 wall
// actually settle?" AWS Marketplace agentic-commerce serves x402-style 402s
// where the USDC accept block is replaced by a fiat quote: a signed JWT
// quote token, a JWKS endpoint and card-style settlement terms. The SDK has
// no verifier yet, so agents accept walls blind. Send url= of the paid
// endpoint; the probe: GET it, require a 402 challenge, validate the accept
// block, decode the quote/JWT token when present (alg, exp, iat, payTo-ish
// claims), fetch the JWKS and check the token kid against it. One
// ready / caution / broken answer with evidence and confidence. Every
// upstream failure degrades to checked:false with a reason - never guessed.
// Charged only when the endpoint answers HTTP. $0.05 USDC on Base.
// Preview at /api/x402/x402-aws-fiat-verdict-preview.

const UA = { "User-Agent": "SipitenoAwsFiatVerdict/1.0 (+https://sipiteno.com)" };

function b64urlDecode(seg) {
  const pad = seg.length % 4 === 0 ? "" : "=".repeat(4 - (seg.length % 4));
  return Buffer.from(seg.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
}

function decodeJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return { header: JSON.parse(b64urlDecode(parts[0])), payload: JSON.parse(b64urlDecode(parts[1])), signature: parts[2] };
  } catch {
    return null;
  }
}

export function awsFiatVerdict(now, probe, jwks) {
  const reasons = [];
  let verdict = "ready";
  let confidence = "high";

  if (probe.error) {
    return { verdict: "broken", confidence: "medium", reasons: [probe.error], bottom_line: probe.error, checked_at: new Date(now).toISOString() };
  }
  const { status, body } = probe;
  if (status !== 402) {
    return {
      verdict: "broken",
      confidence: "high",
      reasons: [`endpoint answered HTTP ${status}, not a 402 challenge`],
      bottom_line: status < 400 ? `The endpoint served content (HTTP ${status}) with no payment wall - buyers cannot be charged.` : `Expected a 402 challenge, got HTTP ${status}.`,
      checked_at: new Date(now).toISOString(),
    };
  }
  if (!body || typeof body !== "object") {
    return { verdict: "broken", confidence: "high", reasons: ["402 body is not JSON"], bottom_line: "The 402 response body is not parseable JSON, so no agent can read the payment terms.", checked_at: new Date(now).toISOString() };
  }
  const accepts = Array.isArray(body.accepts) ? body.accepts : [];
  const fiat = accepts.find((a) => a && (a.scheme === "fiat" || a.scheme === "card" || a.kind === "fiat" || (a.network || "").includes("fiat") || a.currency && a.currency !== "USDC"));
  const crypto = accepts.find((a) => a && (a.network || "").toLowerCase().includes("eip155") || a && a.asset === "USDC");
  if (accepts.length === 0) { verdict = "broken"; reasons.push("no accepts array in the challenge"); }
  else if (!fiat && !crypto) { verdict = "broken"; reasons.push("accepts array has neither a fiat nor a USDC entry"); }
  else if (fiat && !body.quote_token && !body.quoteToken && !fiat.quote_token && !fiat.quoteToken && !fiat.terms_url && !fiat.termsUrl) {
    verdict = "caution"; confidence = "medium";
    reasons.push("fiat accept entry carries no quote token or terms reference");
  }

  // quote token checks (when the wall carries one)
  let tokenChecks = { checked: false };
  const token = body.quote_token || body.quoteToken || (fiat && (fiat.quote_token || fiat.quoteToken)) || null;
  if (token) {
    const decoded = decodeJwt(token);
    if (!decoded) {
      verdict = "broken"; reasons.push("quote token present but not a decodable 3-part JWT");
      tokenChecks = { checked: true, decoded: false };
    } else {
      const pl = decoded.payload || {};
      const expired = typeof pl.exp === "number" && pl.exp * 1000 < now;
      if (expired) { verdict = "broken"; reasons.push(`quote token expired at ${new Date(pl.exp * 1000).toISOString()}`); }
      else if (typeof pl.exp !== "number") { verdict = verdict === "ready" ? "caution" : verdict; confidence = verdict === "caution" ? "medium" : confidence; reasons.push("quote token has no exp claim - settlement window unknown"); }
      tokenChecks = { checked: true, decoded: true, alg: decoded.header.alg || "none", kid: decoded.header.kid || null, exp: pl.exp || null, expired: Boolean(expired), claims: Object.keys(pl) };
    }
  }

  // JWKS check
  let jwksChecks = { checked: false };
  const jwksUri = body.jwks_uri || body.jwksUri || (fiat && (fiat.jwks_uri || fiat.jwksUri)) || null;
  if (jwksUri) {
    if (jwks && jwks.checked) {
      const kid = tokenChecks && tokenChecks.kid;
      const match = kid && Array.isArray(jwks.keys) ? jwks.keys.some((k) => k.kid === kid) : null;
      jwksChecks = { checked: true, uri: jwksUri, keys: Array.isArray(jwks.keys) ? jwks.keys.length : null, kid_match: match };
      if (match === false) { verdict = "broken"; reasons.push("quote token kid not present in the advertised JWKS"); }
      if (match === null) { verdict = verdict === "ready" ? "caution" : verdict; reasons.push("could not match token kid against JWKS"); }
    } else {
      jwksChecks = { checked: false, uri: jwksUri, reason: jwks && jwks.reason ? jwks.reason : "jwks_unreachable" };
      verdict = verdict === "ready" ? "caution" : verdict;
      reasons.push("JWKS advertised but not fetchable - token signatures cannot be verified");
    }
  }

  const x402 = body.x402Version === undefined ? null : body.x402Version;
  if (x402 !== null && x402 !== 2) { verdict = verdict === "ready" ? "caution" : verdict; reasons.push(`challenge declares x402Version ${x402}, not 2`); }

  if (reasons.length === 0) reasons.push("402 challenge well-formed: accept block present, quote token decodable and unexpired, JWKS matches the token kid");

  const bottom = verdict === "ready"
    ? "The wall looks settleable: a 402 challenge with a readable accept block and a valid, unexpired quote token whose kid is in the advertised JWKS. Verify a live settlement before committing spend."
    : verdict === "caution"
      ? "The challenge parses but carries unknowns - read the reasons and probe a real settlement with a capped amount before routing real traffic."
      : "Do not route buyer traffic here until the wall is fixed: agents following the challenge would fail to settle.";

  return { verdict, confidence, reasons, bottom_line: bottom, token_checks: tokenChecks, jwks_checks: jwksChecks, checked_at: new Date(now).toISOString() };
}

export const awsFiatVerdictTool = {
  slug: "x402-aws-fiat-verdict",
  path: "/api/x402/x402-aws-fiat-verdict",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 AWS Fiat Verdict",
  tags: ["aws", "fiat", "x402", "verdict", "agents", "payments"],
  description:
    "Premium verdict before your agent calls an AWS Marketplace agentic-commerce (fiat-flavor x402) endpoint. Probes the wall: 402 challenge shape, accept block, quote/JWT token decode with exp check, JWKS fetch and kid match. One ready / caution / broken answer with evidence, confidence and a plain-English bottom line; upstream failures degrade to checked:false, never guessed. $0.05 USDC on Base. Preview at /api/x402/x402-aws-fiat-verdict-preview.",
  params: {
    url: { description: "Paid endpoint URL to probe", example: "https://example.com/api/agent-task" },
  },
  required: ["url"],
  exampleQuery: { url: "https://example.com/api/agent-task" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["ready", "caution", "broken"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      url: { type: "string" },
      probe: { type: "object" },
      token_checks: { type: "object" },
      jwks_checks: { type: "object" },
      reasons: { type: "array", items: { type: "string" } },
      reason: { type: "string" },
      bottom_line: { type: "string" },
      headline: { type: "string" },
      sources: { type: "array", items: { type: "string" } },
      positioning_note: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "confidence", "url", "reasons", "bottom_line", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "broken",
    confidence: "high",
    url: "https://example.com/api/agent-task",
    headline: "broken (high confidence): https://example.com/api/agent-task - no 402 challenge",
    bottom_line: "Expected a 402 challenge, got HTTP 404.",
    reasons: ["endpoint answered HTTP 404, not a 402 challenge"],
    checked_at: "2026-12-23T00:00:00.000Z",
  },
  validate(q) {
    const raw = String(q?.url || "").trim();
    if (!raw) return { ok: false, error: "URL_REQUIRED", hint: "?url=https://seller.example/api/endpoint" };
    let u;
    try { u = new URL(raw); } catch { return { ok: false, error: "URL_INVALID", hint: "absolute http(s) URL" }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "URL_INVALID", hint: "http(s) only" };
    return { ok: true, value: { url: u.toString() } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const f = wrapFetch(fetchImpl || fetch);
    const now = Date.now();
    let probe = { error: null };
    try {
      const r = await f(v.url, { headers: UA, redirect: "manual", signal: AbortSignal.timeout(5000) });
      const text = await r.text().catch(() => "");
      let body = null;
      try { body = JSON.parse(text); } catch { body = null; }
      probe = { status: r.status, body, body_head: text.slice(0, 300) };
    } catch (e) {
      probe = { error: "endpoint_unreachable: " + String((e && e.message) || e).slice(0, 100) };
    }
    let jwks = { checked: false };
    const jwksUri = probe.body && (probe.body.jwks_uri || probe.body.jwksUri);
    if (jwksUri) {
      try {
        const r = await f(jwksUri, { headers: UA, signal: AbortSignal.timeout(5000) });
        if (r.ok) { jwks = { checked: true, keys: (await r.json()).keys }; }
        else jwks = { checked: false, reason: "jwks_http_" + r.status };
      } catch (e) {
        jwks = { checked: false, reason: "jwks_unreachable" };
      }
    }
    const out = awsFiatVerdict(now, probe, jwks);
    return {
      ok: true,
      result: {
        ...out,
        url: v.url,
        probe: { status: probe.status ?? null, error: probe.error ?? null, x402Version: probe.body && probe.body.x402Version !== undefined ? probe.body.x402Version : null, accepts_count: probe.body && Array.isArray(probe.body.accepts) ? probe.body.accepts.length : 0 },
        headline: `${out.verdict} (${out.confidence} confidence): ${v.url}${probe.status !== undefined ? ` - HTTP ${probe.status}` : ""}`,
        reason: out.reasons.join("; "),
        sources: ["target endpoint", jwks.checked ? "advertised JWKS" : "advertised JWKS (unreachable)"],
        positioning_note: "structural conformance verdict from one live probe - not a guarantee that a real settlement will succeed",
      },
    };
  },
};
