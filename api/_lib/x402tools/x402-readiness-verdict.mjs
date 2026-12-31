// x402-readiness-verdict: Lighthouse-style audit for x402 seller endpoints.
// Input: ?url=<absolute https URL of a seller endpoint>. The auditor does a bare
// GET on the url and scores the x402 wall it finds there, criterion by criterion,
// ONLY against the response that was actually fetched: 402 on bare GET, x402 v2,
// sane amount, 0x payTo, exactly one WWW-Authenticate method=tempo challenge,
// valid JSON challenge shape, and preview discipline (-preview urls must answer
// 200 charged:false would_charge:true). Anything that cannot be fetched is
// reported as verdict "unverifiable" with low confidence - never guessed.
// Positioning: a launch-readiness audit for sellers who just put a paid endpoint
// up and get zero agent traffic because the wall is broken or undiscoverable.
// Free preview at /api/x402/x402-readiness-verdict-preview.
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";

const UA = "SipitenoReadinessVerdict/1.0 (+https://sipiteno.com)";
const FETCH_TIMEOUT = 5000;
const MAX_BYTES = 400000;
const MAX_HOPS = 4;
// Sane micro-USDC band for a per-call x402 price (Maryan spec, 20 Dec 2026; floor widened 1000 micro-USDC by Maryan 22 Dec 2026 - sub-cent walls pass, market 71.5% charges <= $0.01).
const MIN_AMOUNT_ATOMIC = 1000;
const MAX_AMOUNT_ATOMIC = 1000000;
const PAYTO_RE = /^0x[0-9a-fA-F]{40}$/;
const MAX_PAYMENT_REQUIRED_BYTES = 65536;
const MAX_EVIDENCE_CHARS = 200;
const MAX_JSON_DEPTH = 32;

function isPreviewUrl(u) {
  return /-preview\/?(\?|$|#)/.test(String(u || ""));
}

// Fetch the url bare (no payment header) with the SSRF guard applied to every
// redirect hop. Never throws; failures come back as a reason on the record.
export async function fetchWall(rawUrl, fetchImpl) {
  const f = fetchImpl || fetch;
  const rec = {
    url: String(rawUrl).slice(0, 500),
    reachable: false,
    status: null,
    final_url: null,
    content_type: null,
    bytes: 0,
    www_authenticate_count: 0,
    www_authenticate: null,
    body_text: "",
    body_json: null,
    reason: null,
  };
  try {
    let current = await assertPublicHttpUrl(rawUrl);
    let r;
    for (let hop = 0; ; hop++) {
      r = await f(current, {
        headers: { "User-Agent": UA, Accept: "application/json,*/*;q=0.5" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
        redirect: "manual",
      });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < MAX_HOPS) {
        try { await r.body?.cancel(); } catch {}
        current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString());
        continue;
      }
      break;
    }
    rec.status = r.status;
    rec.reachable = true;
    rec.final_url = String(current).slice(0, 500);
    rec.content_type = (r.headers.get("content-type") || "").split(";")[0] || null;
    // undici combines repeated headers with ", "; challenge blobs never contain
    // ", Payment " (same split heuristic as api/_lib/x402-tempo.mjs B2(a)).
    const wa = r.headers.get("www-authenticate");
    if (wa) {
      rec.www_authenticate = wa.slice(0, 400);
      rec.www_authenticate_count = String(wa).split(/,\s*Payment\s+/).length;
    }
    // Browser-agent readiness (upgrade, 22 Dec 2026): the 21 Dec 2026 public
    // sweep of 260 live endpoints (dev.to/younanix) found the biggest readiness
    // leak is browser agents not being able to read the challenge: 118/260
    // missing Access-Control-Allow-Origin, 136 not exposing a PAYMENT-REQUIRED
    // header. Capture both so the verdict can score them.
    const pr = r.headers.get("payment-required") || r.headers.get("x-payment-required");
    // Keep the whole header (bounded): x402 v2 carries the base64 JSON payment
    // requirements here, and Agorean-style walls put them ONLY here (30 Dec 2026).
    // A 200-char slice cut the base64 mid-way and made it undecodable.
    if (pr) {
      const prBytes = Buffer.byteLength(pr, "utf8");
      if (prBytes > MAX_PAYMENT_REQUIRED_BYTES) {
        // Oversized: reject the whole header and flag it; never score a truncated prefix.
        rec.payment_required = null;
        rec.payment_required_overflow = { bytes: prBytes, limit: MAX_PAYMENT_REQUIRED_BYTES };
      } else {
        rec.payment_required = pr;
      }
    }
    const acao = r.headers.get("access-control-allow-origin");
    if (acao) rec.access_control_allow_origin = acao.slice(0, 100);
    const buf = await r.arrayBuffer();
    rec.bytes = buf.byteLength;
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, MAX_BYTES));
    rec.body_text = text.slice(0, 20000);
    try { rec.body_json = JSON.parse(text); } catch { rec.body_json = null; }
  } catch (e) {
    const msg = String((e && e.message) || e);
    rec.reason = msg.includes("timeout") || msg.includes("abort") ? "timeout"
      : msg.includes("dns") ? "dns_failed"
      : /private|blocked/i.test(msg) ? "url_blocked_by_ssrf_guard"
      : msg.includes("invalid_url") ? "invalid_url"
      : "fetch_failed";
    rec.reason = rec.reason.slice(0, 60);
  }
  return rec;
}

function crit(id, ok, evidence, note) {
  return note === undefined ? { id, ok, evidence } : { id, ok, evidence, note };
}

// Evidence hygiene: decoded seller content is untrusted. Render scalars only,
// strip control and bidirectional characters, neutralise angle brackets so raw
// "<script>" is never echoed, and cap at MAX_EVIDENCE_CHARS.
const UNSAFE_EVIDENCE_RE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
function sanitizeEvidence(s) {
  return s.replace(UNSAFE_EVIDENCE_RE, "").replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

// The cap includes the truncation suffix; never cut between the halves of a surrogate pair.
function capEvidence(s, max = MAX_EVIDENCE_CHARS) {
  if (s.length <= max) return s;
  const suffix = "...(truncated)".slice(0, Math.max(0, max));
  let end = Math.max(0, max - suffix.length);
  if (end > 0) {
    const code = s.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end--;
  }
  return s.slice(0, end) + suffix;
}

// Raw response-header echoes keep their unquoted form but get the same sanitizing.
function evidenceText(v, max) {
  if (typeof v !== "string") return "[non-string]";
  return capEvidence(sanitizeEvidence(v.slice(0, max * 2)), max);
}

// Stable JSON: object keys sorted. Callers pass depth-checked values; the depth
// limit here also protects evidence rendering from unvalidated input.
function stableJson(v, depth = 0) {
  if (v === null || typeof v !== "object") {
    const out = JSON.stringify(v);
    return out === undefined ? "null" : out;
  }
  if (depth > 32) return '"[too deep]"';
  if (Array.isArray(v)) return "[" + v.map((x) => stableJson(x, depth + 1)).join(",") + "]";
  return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableJson(v[k], depth + 1)).join(",") + "}";
}

export function evidenceValue(v, max = MAX_EVIDENCE_CHARS) {
  let s;
  if (v === undefined) s = "undefined";
  else if (v === null) s = "null";
  else if (typeof v === "string") s = JSON.stringify(v);
  else if (typeof v === "number" || typeof v === "boolean") s = String(v);
  else if (Array.isArray(v)) s = "[array]";
  else if (typeof v === "object") s = "[object]";
  else s = "[" + typeof v + "]";
  return capEvidence(sanitizeEvidence(s), max);
}

function conflictValue(v) {
  if (v && typeof v === "object") return capEvidence(sanitizeEvidence(stableJson(v)), 200);
  return evidenceValue(v, 80);
}

function isScalar(v) {
  return v === null || ["string", "number", "boolean"].includes(typeof v);
}

// Iterative depth check (no recursion, so hostile nesting cannot overflow the stack).
function jsonDepthWithin(root, max) {
  const stack = [[root, 1]];
  while (stack.length) {
    const [v, d] = stack.pop();
    if (v && typeof v === "object") {
      if (d > max) return false;
      for (const k of Object.keys(v)) stack.push([v[k], d + 1]);
    }
  }
  return true;
}

// Payment fields must be scalars. Returns an error string or null.
function validateChallengeFields(ch) {
  if (!jsonDepthWithin(ch, MAX_JSON_DEPTH)) return "JSON nesting deeper than " + MAX_JSON_DEPTH;
  if (ch.x402Version !== undefined && !isScalar(ch.x402Version)) return "x402Version is not a scalar";
  if (ch.resource !== undefined && ch.resource !== null) {
    if (typeof ch.resource === "string") { /* v1 resource URL */ }
    else if (typeof ch.resource !== "object" || Array.isArray(ch.resource)) return "resource is not an object";
    else for (const k of ["url", "description", "mimeType"]) {
      if (ch.resource[k] !== undefined && !isScalar(ch.resource[k])) return "resource." + k + " is not a scalar";
    }
  }
  if (ch.accepts !== undefined) {
    if (!Array.isArray(ch.accepts)) return "accepts is not an array";
    for (let i = 0; i < ch.accepts.length; i++) {
      const a = ch.accepts[i];
      if (!a || typeof a !== "object" || Array.isArray(a)) return "accepts[" + i + "] is not an object";
      for (const k of ["scheme", "network", "amount", "maxAmountRequired", "asset", "payTo", "maxTimeoutSeconds"]) {
        if (a[k] !== undefined && !isScalar(a[k])) return "accepts[" + i + "]." + k + " is not a scalar";
      }
      if (a.extra !== undefined && a.extra !== null) {
        if (typeof a.extra !== "object" || Array.isArray(a.extra)) return "accepts[" + i + "].extra is not an object";
        for (const k of ["name", "version"]) {
          if (a.extra[k] !== undefined && !isScalar(a.extra[k])) return "accepts[" + i + "].extra." + k + " is not a scalar";
        }
      }
    }
  }
  if (ch.extra !== undefined && ch.extra !== null && (typeof ch.extra !== "object" || Array.isArray(ch.extra))) return "extra is not an object";
  if (ch.extra && ch.extra.quoteToken !== undefined && !isScalar(ch.extra.quoteToken)) return "extra.quoteToken is not a scalar";
  return null;
}

// Decode an x402 v2 PAYMENT-REQUIRED header value: base64 (or base64url) JSON.
// Tolerant of surrounding whitespace, missing padding and the base64url alphabet.
// Never throws: junk comes back as { ok: false, error }.
// ok:true means the header decoded to a JSON object; resolveChallenge then checks
// that it is a usable challenge (non-empty accepts[], scalar payment fields).
export function decodePaymentRequiredHeader(raw, { overflow = null } = {}) {
  if (overflow) return { present: true, ok: false, value: null, error: "header is " + overflow.bytes + " bytes, over the " + overflow.limit + "-byte cap" };
  try {
    if (raw === undefined || raw === null) return { present: false, ok: false, value: null, error: null };
    if (typeof raw !== "string") return { present: true, ok: false, value: null, error: "header value is not a string" };
    if (raw.trim() === "") return { present: false, ok: false, value: null, error: null };
    const bytes = Buffer.byteLength(raw, "utf8");
    if (bytes > MAX_PAYMENT_REQUIRED_BYTES) return { present: true, ok: false, value: null, error: "header is " + bytes + " bytes, over the " + MAX_PAYMENT_REQUIRED_BYTES + "-byte cap" };
    const trimmed = raw.trim();
    let text;
    if (trimmed.startsWith("{")) {
      // Nonstandard tolerance: raw JSON. Parse as-is; whitespace inside strings is significant.
      text = trimmed;
    } else {
      // Fetch joins repeated headers with ", "; base64 never contains a comma.
      if (trimmed.includes(",")) return { present: true, ok: false, value: null, error: "multiple comma-joined PAYMENT-REQUIRED header values" };
      const s0 = trimmed.replace(/\s+/g, "");
      if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s0)) return { present: true, ok: false, value: null, error: "not base64" };
      const s = s0.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
      if (s.length % 4 === 1) return { present: true, ok: false, value: null, error: "invalid base64 length" };
      text = Buffer.from(s, "base64").toString("utf8");
    }
    let v;
    try { v = JSON.parse(text); } catch { return { present: true, ok: false, value: null, error: trimmed.startsWith("{") ? "header JSON does not parse" : "decoded value is not JSON" }; }
    if (!v || typeof v !== "object" || Array.isArray(v)) return { present: true, ok: false, value: null, error: "decoded JSON is not an object" };
    return { present: true, ok: true, value: v, error: null };
  } catch {
    return { present: true, ok: false, value: null, error: "header could not be decoded" };
  }
}

// --- consistency comparison -------------------------------------------------
// accepts ORDER MATTERS: accepts[0] is the option this verdict scores, and a
// client may pick by order, so options are compared index by index.
// Case: asset and payTo are lowercased only when they are EVM 0x hex values;
// Solana base58 (and any other non-0x string) stays case-sensitive.
// Numbers: a canonical decimal string and the same number compare equal ("10000" == 10000), compared exactly with BigInt for integers.
const EVM_HEX_RE = /^0x[0-9a-fA-F]+$/;
function normHex(v) {
  return typeof v === "string" && EVM_HEX_RE.test(v) ? v.toLowerCase() : v ?? null;
}
function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

// Canonical amounts only: integers as 0 or digits without a leading zero.
// AWS fiat prices may also carry a decimal fraction. Noncanonical strings
// (leading zeros, whitespace, exponents) are never equal to a canonical amount.
function canonicalDecimal(v, allowFraction = false) {
  let s;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return null;
    if (Number.isInteger(v)) return BigInt(v).toString();
    s = String(v);
    if (/e/i.test(s)) {
      // Expand small exponents such as 1e-7 into plain decimal notation.
      const fixed = v.toFixed(100);
      s = fixed.replace(/0+$/, "").replace(/\.$/, "");
    }
  } else if (typeof v === "string") {
    s = v;
  } else {
    return null;
  }
  if (/^(0|[1-9][0-9]*)$/.test(s)) return BigInt(s).toString();
  if (allowFraction && /^(0|[1-9][0-9]*)\.[0-9]+$/.test(s)) return s;
  return null;
}

function normResource(r) {
  if (r === undefined || r === null) return null;
  if (typeof r === "string") return { url: r, description: null, mimeType: null };
  if (isPlainObject(r)) return { url: r.url ?? null, description: r.description ?? null, mimeType: r.mimeType ?? null };
  return r;
}

function sameValue(a, b) {
  if ((a && typeof a === "object") || (b && typeof b === "object")) {
    if (!jsonDepthWithin(a, MAX_JSON_DEPTH) || !jsonDepthWithin(b, MAX_JSON_DEPTH)) return false;
    return stableJson(a ?? null) === stableJson(b ?? null) && a !== undefined && b !== undefined;
  }
  return a === b;
}

function sameAmount(a, b, allowFraction = false) {
  const x = a ?? null;
  const y = b ?? null;
  const cx = canonicalDecimal(x, allowFraction);
  const cy = canonicalDecimal(y, allowFraction);
  if (cx !== null || cy !== null) return cx !== null && cy !== null && cx === cy;
  return sameValue(x, y);
}

function isFiatOption(ch, a) {
  return (typeof a.network === "string" && a.network.startsWith("aws:")) ||
    (typeof a.asset === "string" && a.asset.startsWith("iso4217:")) ||
    a.payTo === "urn:x402:agentic-commerce:see-quote" ||
    (isPlainObject(ch.extra) && typeof ch.extra.quoteToken === "string" && ch.extra.quoteToken.length > 0);
}

// Only the fields that differ, each with its option index.
export function diffTerms(headerChallenge, bodyChallenge) {
  const diffs = [];
  // Both channels must pass the same validation before any field is compared.
  const headerError = validateChallengeFields(headerChallenge);
  const bodyError = validateChallengeFields(bodyChallenge);
  if (headerError) diffs.push({ field: "header", header: "invalid x402 challenge: " + headerError, body: bodyError ? "invalid x402 challenge: " + bodyError : "valid x402 challenge" });
  else if (bodyError) diffs.push({ field: "body", header: "valid x402 challenge", body: "invalid x402 challenge: " + bodyError });
  if (diffs.length) return diffs;

  const h = headerChallenge;
  const b = bodyChallenge;
  const add = (field, hv, bv) => { if (!sameValue(hv, bv)) diffs.push({ field, header: hv ?? null, body: bv ?? null }); };
  const addDiff = (field, hv, bv) => diffs.push({ field, header: hv ?? null, body: bv ?? null });
  const addAmount = (field, hv, bv, allowFraction = false) => { if (!sameAmount(hv, bv, allowFraction)) addDiff(field, hv, bv); };
  const addExtra = (prefix, he, be) => {
    const a = isPlainObject(he) ? he : {};
    const c = isPlainObject(be) ? be : {};
    const keys = [...new Set([...Object.keys(a), ...Object.keys(c)])].sort();
    for (const k of keys) {
      const inA = Object.prototype.hasOwnProperty.call(a, k);
      const inC = Object.prototype.hasOwnProperty.call(c, k);
      const same = inA && inC ? sameValue(a[k], c[k]) : inA === inC;
      // Preserve the earlier equivalence of a missing name/version and an explicit null.
      const nullable = (k === "name" || k === "version") && (a[k] ?? null) === null && (c[k] ?? null) === null;
      if (!same && !(nullable)) {
        const label = /^[A-Za-z0-9_$-]{1,60}$/.test(k) ? "." + k : "[" + evidenceValue(k, 60) + "]";
        addDiff(prefix + label, inA ? a[k] : null, inC ? c[k] : null);
      }
    }
  };

  add("x402Version", h.x402Version, b.x402Version);
  const hr = normResource(h.resource);
  const br = normResource(b.resource);
  if (!sameValue(hr, br)) diffs.push({ field: "resource", header: hr, body: br });

  const ha = Array.isArray(h.accepts) ? h.accepts : [];
  const ba = Array.isArray(b.accepts) ? b.accepts : [];
  if (ha.length !== ba.length) diffs.push({ field: "accepts.length", header: ha.length, body: ba.length });
  const n = Math.min(ha.length, ba.length);
  for (let i = 0; i < n; i++) {
    const x = ha[i];
    const y = ba[i];
    const pre = "accepts[" + i + "]";
    add(pre + ".scheme", x.scheme, y.scheme);
    add(pre + ".network",
      typeof x.network === "string" ? x.network.toLowerCase() : x.network,
      typeof y.network === "string" ? y.network.toLowerCase() : y.network);
    const fiat = isFiatOption(h, x) && isFiatOption(b, y);
    addAmount(pre + ".amount", x.amount ?? x.maxAmountRequired, y.amount ?? y.maxAmountRequired, fiat);
    // a redundant maxAmountRequired is compared only when both sides carry it
    if (x.maxAmountRequired != null && y.maxAmountRequired != null) {
      addAmount(pre + ".maxAmountRequired", x.maxAmountRequired, y.maxAmountRequired, fiat);
    }
    add(pre + ".asset", normHex(x.asset), normHex(y.asset));
    add(pre + ".payTo", normHex(x.payTo), normHex(y.payTo));
    addAmount(pre + ".maxTimeoutSeconds", x.maxTimeoutSeconds, y.maxTimeoutSeconds);
    addExtra(pre + ".extra", x.extra, y.extra);
  }
  addExtra("extra", h.extra, b.extra);
  return diffs;
}

// Merge the two x402 challenge channels of one 402 response:
//   - PAYMENT-REQUIRED header (x402 v2, base64 JSON)
//   - JSON body (x402 v1 style, and v2 servers that mirror the challenge)
// A channel counts as a challenge only when it has a non-empty accepts array
// and scalar payment fields.
// Precedence is HEADER-FIRST, matching @x402/core: when the header carries a
// usable challenge it is the one scored, even if the body differs. A difference
// is reported by the challenge_header_body_consistent criterion, and a header
// that is present but unusable is reported by payment_required_header_valid.
export function resolveChallenge(wall) {
  const hdr = decodePaymentRequiredHeader(wall.payment_required, { overflow: wall.payment_required_overflow || null });
  let headerError = null;
  let headerChallenge = null;
  if (hdr.present) {
    if (!hdr.ok) headerError = hdr.error;
    else if (!challengeShapeOk(hdr.value)) headerError = Array.isArray(hdr.value.accepts) ? "accepts array is empty" : "no accepts array";
    else headerError = validateChallengeFields(hdr.value);
    if (!headerError) headerChallenge = hdr.value;
  }
  const body = wall.body_json;
  const bodyChallenge = challengeShapeOk(body) ? body : null;
  let diffs = null;
  if (headerChallenge && bodyChallenge) diffs = diffTerms(headerChallenge, bodyChallenge);
  const challenge = headerChallenge || bodyChallenge;
  const source = headerChallenge && bodyChallenge ? "header+body" : headerChallenge ? "header" : bodyChallenge ? "body" : null;
  return {
    challenge, source, header: hdr, headerChallenge, bodyChallenge,
    headerPresent: hdr.present,
    headerError: hdr.present && headerError ? headerError : null,
    conflict: diffs && diffs.length ? diffs : null,
  };
}

function challengeShapeOk(body) {
  return Boolean(
    body && typeof body === "object" && !Array.isArray(body) &&
    body.accepts && Array.isArray(body.accepts) && body.accepts.length > 0
  );
}

// Pure verdict composition - unit-tested offline. wall is a fetchWall record.
export function readinessVerdict({ url }, wall, now = Date.now()) {
  const preview = isPreviewUrl(url) || isPreviewUrl(wall.final_url || "");
  const criteria = [];
  const notes = [];
  let flavor = null;

  if (!wall.reachable || wall.status === null) {
    return {
      verdict: "unverifiable",
      score: 0,
      criteria: [crit("http_fetch", null, wall.reason ? `fetch failed: ${wall.reason}` : "no response", "nothing was fetched, so no criterion could be checked")],
      confidence: "low",
      url: wall.url,
      final_url: wall.final_url,
      http_status: null,
      preview_checked: preview,
      headline: `unverifiable (low confidence, score 0/100): endpoint could not be fetched (${wall.reason || "no response"})`,
      notes: `The endpoint could not be fetched (${wall.reason || "no response"}): no criterion was checked and nothing is claimed. Fix reachability (DNS, TLS, firewall) and re-run. This is an independent wall audit, not formal verification.`,
      positioning_note: "independent x402 wall audit from one bare GET - not formal verification, not a security audit of the seller's business",
      checked_at: new Date(now).toISOString(),
    };
  }

  if (preview) {
    // Preview discipline (spec criterion 7): 200 + charged:false + would_charge:true.
    const body = wall.body_json;
    const chargedOk = Boolean(body && typeof body === "object" && body.charged === false);
    const wouldOk = Boolean(body && typeof body === "object" && body.would_charge === true);
    const ev = `HTTP ${wall.status}; body charged=${body && typeof body === "object" && "charged" in body ? JSON.stringify(body.charged) : "absent"}, would_charge=${body && typeof body === "object" && "would_charge" in body ? JSON.stringify(body.would_charge) : "absent"}`;
    criteria.push(crit("preview_discipline", wall.status === 200 && chargedOk && wouldOk, ev,
      wall.status === 200 && chargedOk && wouldOk
        ? "preview answered 200 with charged:false and would_charge:true as required"
        : "a -preview url must answer HTTP 200 with charged:false and would_charge:true so agents can taste the output for free"));
    notes.push("url is a preview endpoint: scored on preview discipline (200 + charged:false + would_charge:true), the 402-wall criteria do not apply to a preview.");
  } else {
    // 1. bare GET answers 402
    criteria.push(crit("http_status_402", wall.status === 402,
      `bare GET answered HTTP ${wall.status}`,
      wall.status === 402
        ? "the wall answers 402 on a bare GET as the x402 protocol requires"
        : `bare GET answered HTTP ${wall.status}, not 402 - agents see no payment challenge and the endpoint is not machine-payable`));

    const body = wall.body_json;
    const is402 = wall.status === 402;
    const resolved = is402 ? resolveChallenge(wall) : null;
    if (!is402) {
      notes.push(`response was HTTP ${wall.status}, not a 402 challenge: challenge-shape criteria (x402Version, amount, payTo, WWW-Authenticate, challenge body) were not checked - they are defined against a 402 response only.`);
    } else if (wall.body_json === null && !resolved.challenge) {
      for (const id of ["x402_version_2", "amount_sane", "pay_to_address", "challenge_body_json"]) {
        criteria.push(crit(id, null, `HTTP 402 but the body is not valid JSON (${wall.content_type || "unknown content-type"}; ${(wall.body_text || "").slice(0, 60) || "empty body"})`, "challenge-shape criteria could not be checked without a JSON body"));
      }
      notes.push("402 body is not valid JSON, so challenge-shape criteria are unverifiable - never guessed.");
    } else {
      // flavor detection: AWS fiat walls (aws:* networks, sentinel payTo, iso4217 assets, quote tokens) vs crypto walls
      // Challenge source is header-first: the decoded PAYMENT-REQUIRED header when
      // it carries a usable challenge, otherwise the JSON body.
      const selected = resolved.challenge || body;
      const ch = selected && typeof selected === "object" ? selected : {};
      const src = resolved.headerChallenge ? "PAYMENT-REQUIRED header" : "body";
      const acc0 = Array.isArray(ch.accepts) && ch.accepts[0] && typeof ch.accepts[0] === "object" && !Array.isArray(ch.accepts[0]) ? ch.accepts[0] : {};
      const netStr = typeof acc0.network === "string" ? acc0.network : "";
      const payToStr = typeof acc0.payTo === "string" ? acc0.payTo : "";
      const assetStr = typeof acc0.asset === "string" ? acc0.asset : "";
      const hasQuoteToken = Boolean(ch.extra && typeof ch.extra === "object" && typeof ch.extra.quoteToken === "string" && ch.extra.quoteToken.length > 0);
      const isAwsFiat = netStr.startsWith("aws:") || payToStr === "urn:x402:agentic-commerce:see-quote" || assetStr.startsWith("iso4217:") || hasQuoteToken;
      flavor = isAwsFiat ? "aws-fiat" : "crypto";
      if (isAwsFiat) notes.push("aws-fiat flavor detected (aws:* network, sentinel payTo, iso4217 asset or quote token): scored against the AWS Marketplace agentic-commerce wall shape (fiat amount, iso4217 asset, sentinel payTo, decodable quote token) instead of crypto micro-USDC criteria.");

      // 2. x402Version present and === 2
      const ver = ch.x402Version;
      criteria.push(crit("x402_version_2", ver === 2,
        `${src} x402Version=${evidenceValue(ver)}`,
        ver === 2 ? "challenge declares x402 v2" : "x402Version must be present and equal to 2 for x402 v2 agents to recognise the wall"));

      if (isAwsFiat) {
        // 3-f. fiat amount: positive decimal + iso4217 currency asset (AWS agentic-commerce shape)
        const amtRaw = acc0.amount;
        const amtNum = amtRaw !== undefined && amtRaw !== null && amtRaw !== "" && isScalar(amtRaw) ? Number(amtRaw) : NaN;
        const amtOk = Number.isFinite(amtNum) && amtNum > 0;
        const curOk = /^iso4217:[A-Z]{3}$/.test(assetStr);
        criteria.push(crit("fiat_amount", amtOk && curOk,
          `accepts[0].amount=${evidenceValue(amtRaw ?? null)}, accepts[0].asset=${evidenceValue(assetStr)}`,
          amtOk && curOk
            ? `fiat price ${amtNum} ${assetStr.replace("iso4217:", "")} is well-formed for the AWS agentic-commerce scheme`
            : "an AWS fiat wall must carry a positive decimal amount and an iso4217:<CURRENCY> asset in accepts[0] - without them agents cannot price the call in dollars"));
        // 4-f. payTo sentinel (urn:x402:agentic-commerce:see-quote) or product reference - never a 0x address
        const sentinelOk = typeof payToStr === "string" && payToStr.length > 0 && !/^0x[0-9a-fA-F]{40}$/.test(payToStr);
        criteria.push(crit("fiat_pay_to", sentinelOk,
          `accepts[0].payTo=${payToStr ? evidenceValue(payToStr.slice(0, 60)) : "absent"}`,
          sentinelOk
            ? `fiat walls route settlement through a sentinel/product reference (${payToStr === "urn:x402:agentic-commerce:see-quote" ? "the documented sentinel URN" : "product reference"}), not a wallet address`
            : "an AWS fiat wall needs a sentinel or product-reference payTo (urn:x402:agentic-commerce:see-quote); a 0x wallet address here means a crypto wall mislabelled as fiat"));
        // extra: seller-signed quote token decodable (JWT, price present) - signed trust, not verified here
        let qtPrice = null;
        let qtCur = null;
        let qtOk = false;
        if (hasQuoteToken) {
          const parts = ch.extra.quoteToken.split(".");
          if (parts.length === 3) {
            try {
              const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
              if (payload && payload.price && payload.price.amount !== undefined &&
                  isScalar(payload.price.amount) &&
                  (payload.price.currency === undefined || isScalar(payload.price.currency))) {
                qtOk = true; qtPrice = payload.price.amount; qtCur = payload.price.currency;
              }
            } catch { qtOk = false; }
          }
        }
        criteria.push(crit("aws_quote_token", qtOk,
          hasQuoteToken ? `extra.quoteToken present, decodable JWT, signed price=${evidenceValue(qtPrice)} ${qtCur === undefined || qtCur === null || qtCur === "" ? "" : evidenceText(String(qtCur), MAX_EVIDENCE_CHARS)}` : "extra.quoteToken absent",
          qtOk
            ? "seller-signed quote token is present and decodes with a price - AWS buyers read the price from the quote, not from accepts[0]"
            : "no decodable quote token with a price in extra.quoteToken: AWS agentic buyers obtain the price from the seller-signed quote, so a missing or malformed quote breaks the fiat flow"));
      } else {
      // 3. amount present and sane integer in the 5k-1M micro-USDC band
      const amtRaw = Array.isArray(ch.accepts) && ch.accepts[0] && typeof ch.accepts[0] === "object" ? ch.accepts[0].amount : undefined;
      const amt = isScalar(amtRaw) ? Number(amtRaw) : NaN;
      const amtPresent = amtRaw !== undefined && amtRaw !== null && amtRaw !== "";
      const amtInt = amtPresent && Number.isInteger(amt);
      const amtInBand = amtInt && amt >= MIN_AMOUNT_ATOMIC && amt <= MAX_AMOUNT_ATOMIC;
      criteria.push(crit("amount_sane", amtInBand,
        `accepts[0].amount=${evidenceValue(amtRaw)} (${amtPresent && amtInt ? `${amt} micro-USDC = $${(amt / 1e6).toFixed(2)}` : "not an integer"})`,
        !amtPresent ? "no amount in accepts[0] - agents cannot price the call"
        : !amtInt ? "amount is not an integer in micro-USDC"
        : !amtInBand ? `amount ${amt} is outside the sane 5000-1000000 micro-USDC band ($0.005-$1.00) - flagged, reported anyway`
        : `amount ${amt} micro-USDC ($${(amt / 1e6).toFixed(2)}) is inside the sane band`));

      // 4. payTo present, 0x + 40 hex chars
      const payTo = Array.isArray(ch.accepts) && ch.accepts[0] && typeof ch.accepts[0] === "object" ? ch.accepts[0].payTo : undefined;
      criteria.push(crit("pay_to_address", typeof payTo === "string" && PAYTO_RE.test(payTo),
        `accepts[0].payTo=${payTo === undefined ? "absent" : evidenceValue(typeof payTo === "string" ? payTo.slice(0, 44) : payTo)}`,
        typeof payTo === "string" && PAYTO_RE.test(payTo)
          ? "payTo is a well-formed 0x address (40 hex chars)"
          : "payTo must be present and a 0x address with exactly 40 hex chars - without it the payment has nowhere to settle"));
      }

      // 6. a valid JSON challenge shape, in the body or in the PAYMENT-REQUIRED header
      if (resolved.source === "header") {
        criteria.push(crit("challenge_body_json", true,
          `content-type=${wall.content_type || "unknown"}; body carries no accepts array; PAYMENT-REQUIRED header decodes to JSON with x402Version=${evidenceValue(ch.x402Version ?? null)} and accepts array length=${ch.accepts.length}`,
          "the x402 v2 challenge (x402Version + non-empty accepts array) is carried in the PAYMENT-REQUIRED header"));
      } else {
        criteria.push(crit("challenge_body_json", challengeShapeOk(body),
          `content-type=${wall.content_type || "unknown"}; body parses as JSON with x402Version=${body && typeof body === "object" ? evidenceValue(body.x402Version ?? null) : "null"} and accepts array length=${body && typeof body === "object" && Array.isArray(body.accepts) ? body.accepts.length : "none"}`,
          challengeShapeOk(body) ? "402 body is valid JSON with an accepts array - a standard x402 v2 challenge" : "402 body must be valid JSON challenge shape (x402Version + non-empty accepts array), or the PAYMENT-REQUIRED header must carry it"));
      }

      // 6b. header vs body consistency - only when BOTH channels carry a challenge.
      if (resolved.headerChallenge && resolved.bodyChallenge) {
        const cf = resolved.conflict;
        criteria.push(crit("challenge_header_body_consistent", !cf,
          cf
            ? "PAYMENT-REQUIRED header and JSON body disagree on: " + cf.slice(0, 20).map((d) => `${d.field} header=${d.field === "resource" || d.field.includes("extra") ? conflictValue(d.header) : evidenceValue(d.header, 80)} body=${d.field === "resource" || d.field.includes("extra") ? conflictValue(d.body) : evidenceValue(d.body, 80)}`).join("; ") + (cf.length > 20 ? `; and ${cf.length - 20} more` : "")
            : "PAYMENT-REQUIRED header and JSON body carry the same x402Version, resource and accepts terms (options compared in order)",
          cf
            ? "the PAYMENT-REQUIRED header and the JSON body advertise different payment terms - agents reading different channels would pay different amounts or payees; make them identical"
            : "header and body challenges agree"));
      }
    }

    // 6c. P1 (QA 30 Dec 2026): a PAYMENT-REQUIRED header that is present but not a
    // usable challenge breaks standard x402 v2 clients, which read the header first.
    // One failing criterion, with the decoder error. Header absent: not applicable.
    if (is402 && resolved && resolved.headerPresent && resolved.headerError) {
      criteria.push(crit("payment_required_header_valid", false,
        `PAYMENT-REQUIRED header present but not a usable x402 challenge: ${evidenceValue(resolved.headerError)}`,
        "a present PAYMENT-REQUIRED header must decode to an x402 challenge with a non-empty accepts array and scalar payment fields - x402 v2 clients read this header first and fail when it is unusable, even if the body carries a challenge"));
    }

    // 5. exactly one WWW-Authenticate header, method=tempo (decidable on any response)
    const cnt = wall.www_authenticate_count;
    const wa = wall.www_authenticate || "";
    const tempo = wa.includes('method="tempo"') || /method=tempo/i.test(wa);
    criteria.push(crit("www_authenticate_single_tempo", cnt === 1 && tempo,
      `WWW-Authenticate header count=${cnt}${cnt > 0 ? `, value starts "${evidenceText(wa, 80)}"` : ""}`,
      cnt === 0 ? "no WWW-Authenticate header" + (is402 ? " on a 402 - MPP/tempo agents cannot discover the challenge" : "")
      : cnt > 1 ? `${cnt} WWW-Authenticate challenges found - exactly one is required; duplicates confuse agent payment logic` + (tempo ? "; method=tempo present" : "; method=\"tempo\" not found in the header")
      : tempo ? "exactly one WWW-Authenticate header with method=\"tempo\""
          : "exactly one WWW-Authenticate header, but it does not declare method=\"tempo\""));

    if (is402) {
      // 7. price readable by ANY agent class: a PAYMENT-REQUIRED (or
      // X-PAYMENT-REQUIRED) response header, or the full challenge in the JSON
      // body. Server-side agents read the body; browser-hosted agents may only
      // see headers, and the 21 Dec 2026 sweep found 136/260 live endpoints do
      // not expose the header. ok only when at least one channel carries the
      // challenge.
      const prHdr = Boolean(wall.payment_required);
      const bodyChallenge = challengeShapeOk(body);
      criteria.push(crit("payment_price_readable", prHdr || bodyChallenge,
        `PAYMENT-REQUIRED header ${prHdr ? `present (${evidenceValue(typeof wall.payment_required === "string" ? wall.payment_required.slice(0, 60) : wall.payment_required, 60)})` : wall.payment_required_overflow ? "present but over the size cap" : "absent"}; body challenge ${bodyChallenge ? "readable JSON" : wall.body_json === null ? "not JSON" : "missing accepts array"}`,
        prHdr || bodyChallenge
          ? "the challenge price is readable through the PAYMENT-REQUIRED header or the JSON body"
          : "no PAYMENT-REQUIRED header and no readable JSON challenge: header-only agents (and many browser-hosted agents) cannot see the price at all"));

      // 8. CORS on the challenge: browser-hosted agent buyers (extensions,
      // copilots, in-page agents) cannot read a cross-origin 402 body without
      // Access-Control-Allow-Origin - the single biggest readiness leak in the
      // 21 Dec 2026 sweep (118/260 live endpoints missing it). Server-side
      // agents are unaffected, but browser buyers are a real segment.
      const acao = Boolean(wall.access_control_allow_origin);
      criteria.push(crit("cors_challenge_readable", acao,
        `Access-Control-Allow-Origin ${acao ? `present (${evidenceText(wall.access_control_allow_origin, 40)})` : "absent"} on the challenge response`,
        acao
          ? "browser-hosted agents can read the cross-origin challenge"
          : "no Access-Control-Allow-Origin on the 402: browser-hosted agent buyers cannot read the challenge body - server-side agents still work, browser buyers bounce"));
    }
  }

  const decided = criteria.filter((c) => c.ok === true || c.ok === false);
  const passed = decided.filter((c) => c.ok === true).length;
  const failed = decided.length - passed;
  const undecided = criteria.filter((c) => c.ok === null).length;
  const score = decided.length ? Math.round((passed / decided.length) * 100) : 0;
  // Honest rule: a wall is only "pass" when every applicable criterion was decidable
  // and passed. Undecided criteria block a pass - readiness is never assumed.
  const verdict = decided.length === 0 ? "unverifiable" : failed === 0 && undecided === 0 ? "pass" : "fail";
  const confidence = verdict === "unverifiable" ? "low" : decided.length === criteria.length && decided.length >= 4 ? "high" : "medium";

  if (verdict === "pass") notes.push(`${passed}/${decided.length} decided criteria pass with score ${score}/100: the wall looks machine-payable to a standard x402 v2 agent.`);
  else if (verdict === "fail") notes.push(`${failed} of ${decided.length} decided criteria failed${undecided ? `, ${undecided} criterion(s) unverifiable - readiness is not confirmed` : ""} (score ${score}/100): fix the failed criteria below - broken walls are the main reason a paid endpoint gets zero agent traffic.`);
  else notes.push("no criterion could be decided from the fetched response.");

  return {
    verdict,
    score,
    flavor,
    criteria,
    confidence,
    url: wall.url,
    final_url: wall.final_url,
    http_status: wall.status,
    preview_checked: preview,
    headline: `${verdict} (${confidence} confidence, score ${score}/100): ${passed}/${decided.length} wall criteria passed on a bare GET${failed ? `, ${failed} failed` : ""}`,
    notes: notes.filter(Boolean).join(" "),
    positioning_note: "independent x402 wall audit from one bare GET of the url - not formal verification, not a security audit, and no claim beyond the fetched response",
    checked_at: new Date(now).toISOString(),
  };
}

export const readinessVerdictTool = {
  slug: "x402-readiness-verdict",
  path: "/api/x402/x402-readiness-verdict",
  priceAtomic: 250000,
  priceLabel: "0.25",
  serviceName: "Sipiteno x402 Readiness Verdict",
  tags: ["x402", "readiness", "launch", "audit", "402", "wall", "seller", "agents", "monetization", "verdict"],
  description:
    "Lighthouse-style audit of an x402 seller endpoint: a bare GET is scored against the wall - 402, x402Version 2, sane amount, 0x payTo, one WWW-Authenticate method=tempo, valid JSON shape, preview discipline, browser-agent readiness (PAYMENT-REQUIRED/body challenge, CORS). Flavor-aware: crypto walls score micro-USDC criteria; AWS Marketplace fiat walls (aws:*) score fiat criteria. Unfetchable = unverifiable, never guessed. $0.25 USDC on Base. Free preview: /api/x402/x402-readiness-verdict-preview.",
  params: {
    url: { type: "string", description: "Absolute https URL of the seller endpoint to audit, e.g. https://seller.com/api/x402/my-tool (append -preview to audit preview discipline instead)." },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-gas-verdict" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pass", "fail", "unverifiable"] },
      score: { type: "integer" },
      flavor: { type: "string", enum: ["crypto", "aws-fiat", null], description: "crypto = standard x402 crypto wall; aws-fiat = AWS Marketplace agentic-commerce fiat wall (aws:* network, sentinel payTo, quote token)" },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      criteria: { type: "array", items: { type: "object" } },
      url: { type: "string" }, final_url: { type: ["string", "null"] }, http_status: { type: ["integer", "null"] },
      preview_checked: { type: "boolean" },
      headline: { type: "string" }, notes: { type: "string" }, positioning_note: { type: "string" },
      method_note: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "score", "confidence", "criteria", "headline", "notes", "checked_at"],
  },
  outputExample: {
    verdict: "pass", score: 100, confidence: "high",
    criteria: [
      { id: "http_status_402", ok: true, evidence: "bare GET answered HTTP 402" },
      { id: "x402_version_2", ok: true, evidence: "body x402Version=2" },
      { id: "amount_sane", ok: true, evidence: "accepts[0].amount=\"100000\" (100000 micro-USDC = $0.10)" },
      { id: "pay_to_address", ok: true, evidence: "accepts[0].payTo=\"0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2\"" },
      { id: "www_authenticate_single_tempo", ok: true, evidence: "WWW-Authenticate header count=1, method=\"tempo\"" },
      { id: "challenge_body_json", ok: true, evidence: "body parses as JSON with accepts array length=1" },
      { id: "payment_price_readable", ok: true, evidence: "PAYMENT-REQUIRED header absent; body challenge readable JSON" },
      { id: "cors_challenge_readable", ok: true, evidence: "Access-Control-Allow-Origin present (*)" },
    ],
    headline: "pass (high confidence, score 100/100): 8/8 wall criteria passed on a bare GET",
    notes: "8/8 decided criteria pass with score 100/100: the wall looks machine-payable to a standard x402 v2 agent.",
    checked_at: "2026-12-20T10:00:00.000Z",
  },
  validate(v) {
    const url = String(v.url || "").trim();
    if (!url) return { ok: false, error: "URL_REQUIRED (?url=https://seller.com/api/x402/your-tool)" };
    if (url.length > 500) return { ok: false, error: "URL_TOO_LONG (max 500 chars)" };
    if (!/^https:\/\//i.test(url)) return { ok: false, error: "URL_INVALID - must be an absolute https:// URL of the seller endpoint" };
    try { new URL(url); } catch { return { ok: false, error: "URL_INVALID - could not parse as an absolute URL" }; }
    return { ok: true, value: { url } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const wall = await fetchWall(q.url, fetchImpl);
    const verdict = readinessVerdict(q, wall);
    return {
      ok: true,
      result: {
        ...verdict,
        method_note: "one bare GET (no payment header), SSRF-guarded through every redirect hop; criteria are scored only against that fetched response - a criterion with ok:null was not decidable and is never guessed",
      },
    };
  },
};
