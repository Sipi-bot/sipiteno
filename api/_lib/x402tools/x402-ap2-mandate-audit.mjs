// x402-ap2-mandate-audit: grade an AP2 (Agent Payments Protocol, Google)
// Checkout Mandate structure - the verifiable credential a shopping agent
// hands a merchant as cryptographic proof the user authorized this purchase.
// Grounded in the public AP2 spec v0.2 (ap2-protocol.org):
//   closed mandate: vct 'mandate.checkout' (numeric version suffix allowed),
//     checkout_jwt (base64url merchant-signed JWT), checkout_hash
//     (base64url sha-256 of the checkout_jwt string unless _sd_alg says
//     otherwise), optional iat/exp (unix ints)
//   open mandate: vct 'mandate.checkout.open' + suffix, constraints[]
//     (checkout.allowed_merchants with allowed[], checkout.line_items with
//     id/acceptable_items/quantity)
//   receipt: status Success|Error, iss, iat, reference; error iff Error,
//     order_id iff Success
// mode=mandate (default) or receipt. The hash binding of a closed mandate
// is RECOMPUTED (sha-256 over the checkout_jwt string, base64url) so a
// tampered or mismatched mandate is caught deterministically.
// $0.002 on Base. Preview at /api/x402/x402-ap2-mandate-audit-preview.

import { createHash } from "node:crypto";

const B64URL_RE = /^[A-Za-z0-9_-]{4,}={0,2}$/;
const CLOSED_VCT_RE = /^mandate\.checkout(\.\d+)?$/;
const OPEN_VCT_RE = /^mandate\.checkout\.open(\.\d+)?$/;
const KNOWN_CONSTRAINTS = ["checkout.allowed_merchants", "checkout.line_items"];

function b64url(s) {
  return createHash("sha256").update(String(s)).digest("base64url");
}

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    return JSON.parse(String(x ?? ""));
  } catch {
    return null;
  }
}

function jwtParts(jwt) {
  const parts = String(jwt).split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!header || typeof header !== "object" || !payload || typeof payload !== "object") return null;
    return { header, payload };
  } catch {
    return null;
  }
}

export function auditAp2Mandate(input) {
  let m = maybeParse(input);
  if (!m || typeof m !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse the mandate JSON"], flags: { parsed: false }, notes: [] };
  }
  const flags = { parsed: true };
  const missing = [];
  const notes = [];

  const vct = String(m.vct || "").trim();
  const isClosed = CLOSED_VCT_RE.test(vct);
  const isOpen = OPEN_VCT_RE.test(vct);
  flags.vct_recognized = isClosed || isOpen;
  flags.mandate_kind = isClosed ? "closed" : isOpen ? "open" : "unknown";
  if (!flags.vct_recognized) {
    missing.push(`vct must be "mandate.checkout" (+optional numeric version suffix) for a closed mandate, or "mandate.checkout.open"+suffix for an open one; got ${vct || "(none)"}`);
  }

  const jwt = String(m.checkout_jwt || "").trim();
  const jwtPartsRaw = jwt.split(".");
  flags.checkout_jwt_present = jwtPartsRaw.length === 3 && jwtPartsRaw.every((p) => /^[A-Za-z0-9_-]{1,}={0,2}$/.test(p));
  if (!flags.checkout_jwt_present) missing.push("checkout_jwt must be a base64url-encoded merchant-signed JWT (three dot-separated parts)");
  const parts = flags.checkout_jwt_present ? jwtParts(jwt) : null;
  if (flags.checkout_jwt_present && !parts) missing.push("checkout_jwt header or payload does not decode to a JSON object");
  const alg = String(parts?.header?.alg || "").trim();
  if (alg) {
    if (/^Ed/i.test(alg)) {
      notes.push(`checkout JWT alg is ${alg}: the spec REQUIRES a non-deterministic signature scheme (e.g. ECDSA) instead of Ed25519, so the checkout-hash rainbow-table protection holds`);
      flags.jwt_alg_nondeterministic = false;
    } else {
      flags.jwt_alg_nondeterministic = true;
      notes.push(`checkout JWT alg: ${alg}`);
    }
  } else {
    flags.jwt_alg_nondeterministic = true;
  }

  const hash = String(m.checkout_hash || "").trim();
  if (isClosed) {
    flags.checkout_hash_present = hash.length > 0 && B64URL_RE.test(hash);
    if (!flags.checkout_hash_present) missing.push("checkout_hash (base64url sha-256 of the checkout_jwt string) is required on a closed mandate");
    if (flags.checkout_hash_present && flags.checkout_jwt_present) {
      const recomputed = b64url(jwt);
      flags.hash_binding_valid = hash === recomputed;
      if (!flags.hash_binding_valid) missing.push("checkout_hash does not match sha-256(checkout_jwt): the mandate is tampered or bound to a different checkout");
    }
  }

  for (const k of ["iat", "exp"]) {
    const v = m[k];
    flags[`${k}_valid`] = v === undefined || (Number.isInteger(v) && v > 0);
    if (!flags[`${k}_valid`]) missing.push(`${k} must be a Unix epoch integer when present`);
  }
  if (Number.isInteger(m.iat) && Number.isInteger(m.exp) && m.exp <= m.iat) {
    flags.exp_after_iat = false;
    missing.push("exp must be after iat");
  } else {
    flags.exp_after_iat = true;
  }
  if (Number.isInteger(m.exp)) {
    flags.not_expired = m.exp > Math.floor(Date.now() / 1000);
    if (!flags.not_expired) missing.push("mandate expired (exp is in the past)");
  } else {
    flags.not_expired = isClosed; // open mandates SHOULD carry exp; closed may omit
    if (isOpen) notes.push("spec RECOMMENDS a minimal exp on open mandates; none present");
  }

  const constraints = Array.isArray(m.constraints) ? m.constraints.filter((c) => c && typeof c === "object") : [];
  if (isOpen) {
    flags.constraints_present = constraints.length > 0;
    if (!flags.constraints_present) missing.push("open mandates carry constraints[] (checkout.allowed_merchants, checkout.line_items)");
    constraints.forEach((c, i) => {
      const t = String(c.type || "").trim();
      if (!KNOWN_CONSTRAINTS.includes(t)) {
        notes.push(`constraints[${i}].type "${t}" is not one this audit knows (${KNOWN_CONSTRAINTS.join(", ")}) - skipped`);
        return;
      }
      if (t === "checkout.allowed_merchants") {
        const allowed = Array.isArray(c.allowed) ? c.allowed : [];
        if (allowed.length === 0) missing.push(`constraints[${i}] (allowed_merchants): allowed[] must contain at least one merchant object`);
      }
      if (t === "checkout.line_items") {
        const items = Array.isArray(c.items) ? c.items : [];
        if (items.length === 0) missing.push(`constraints[${i}] (line_items): items[] must not be empty`);
        items.forEach((it, j) => {
          if (!it.id) missing.push(`constraints[${i}].items[${j}].id is required`);
          if (!Array.isArray(it.acceptable_items) || it.acceptable_items.length === 0) missing.push(`constraints[${i}].items[${j}].acceptable_items must list at least one acceptable item`);
          if (!Number.isInteger(it.quantity) || it.quantity <= 0) missing.push(`constraints[${i}].items[${j}].quantity must be a positive integer`);
        });
      }
    });
  }

  const signals = new Map(Object.entries(flags));
  const total = signals.size || 1;
  const passed = [...signals.values()].filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const hardFail = !flags.vct_recognized || !flags.checkout_jwt_present || (isClosed && flags.checkout_hash_present === false) || flags.hash_binding_valid === false;
  const verdict = hardFail ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing, notes };
}

export function auditAp2Receipt(input) {
  let r = maybeParse(input);
  if (!r || typeof r !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse the receipt JSON"], flags: { parsed: false } };
  }
  const flags = { parsed: true };
  const missing = [];
  const status = String(r.status || "").trim();
  flags.status_valid = status === "Success" || status === "Error";
  if (!flags.status_valid) missing.push(`status must be Success or Error; got ${status || "(none)"}`);
  flags.iss_present = typeof r.iss === "string" && r.iss.length > 0;
  if (!flags.iss_present) missing.push("iss: receipt issuer is required");
  flags.iat_valid = Number.isInteger(r.iat) && r.iat > 0;
  if (!flags.iat_valid) missing.push("iat must be a Unix epoch integer");
  flags.reference_present = typeof r.reference === "string" && r.reference.length > 0;
  if (!flags.reference_present) missing.push("reference: hash of the closed mandate this receipt binds to is required");
  if (status === "Error") {
    flags.error_iff = typeof r.error === "string" && r.error.length > 0;
    if (!flags.error_iff) missing.push("error code is required when status is Error");
  } else if (status === "Success") {
    flags.order_iff = r.order_id === undefined || typeof r.order_id === "string";
    if (!flags.order_iff) missing.push("order_id must be a string when present on a Success receipt");
  }
  const total = Object.keys(flags).length || 1;
  const passed = Object.values(flags).filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const verdict = !flags.status_valid || !flags.iss_present ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing, notes: [] };
}

export const ap2MandateAuditTool = {
  slug: "x402-ap2-mandate-audit",
  path: "/api/x402/x402-ap2-mandate-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno AP2 Mandate Audit",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-ap2-mandate-audit: grade an AP2 Checkout Mandate or receipt, the verifiable credential a shopping agent hands a merchant in the Agent Payments Protocol (Google). mode=mandate checks vct (mandate.checkout / mandate.checkout.open), the base64url checkout_jwt, and RECOMPUTES the sha-256 hash binding of a closed mandate to catch tampering; mode=receipt checks status, iss, iat, reference, and the error/order_id rules. Verdict plus a named fix list. $0.002 on Base.",
  params: {
    mode: { description: "mandate (default) or receipt" },
    mandate: { description: "mode=mandate: the Checkout Mandate object (JSON string or object)" },
    receipt: { description: "mode=receipt: the Checkout Receipt object (JSON string or object)" },
  },
  required: [],
  exampleQuery: {"mandate": "{\"vct\":\"mandate.checkout\",\"checkout_jwt\":\"eyJhbGciOiJFUzI1NiIsInR5cCI6ImV4YW1wbGUrc2Qtand0Iiwia2lkIjoibWVyY2hhbnQta2V5LTEifQ.eyJpc3MiOiJtZXJjaGFudC5leGFtcGxlIiwibGluZV9pdGVtcyI6W3siaWQiOiJza3VfMSIsInF1YW50aXR5IjoxfV19.MEUCIQsig\",\"checkout_hash\":\"S4Go-I-ld90fp6tPFZ2Xospz5wnzg6geAyjvNI629Bw\",\"iat\":1797199995,\"exp\":1797203595}"},
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, score: { type: "object" }, "flags": { "type": "object" }, "missing": { "type": "array" }, "notes": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "mandate",
      "verdict": "partial",
      "score": {
        "passed": 10,
        "total": 11,
        "ratio": 0.909
      },
      "flags": {
        "parsed": true,
        "vct_recognized": true,
        "mandate_kind": "closed",
        "checkout_jwt_present": true,
        "jwt_alg_nondeterministic": true,
        "checkout_hash_present": true,
        "hash_binding_valid": true,
        "iat_valid": true,
        "exp_valid": true,
        "exp_after_iat": true,
        "not_expired": false
      },
      "missing": [
        "mandate expired (exp is in the past)"
      ],
      "notes": [
        "checkout JWT alg: ES256"
      ],
      "fix_list": [
        "mandate expired (exp is in the past)"
      ],
      "headline": "AP2 mandate (closed): partial (10/11 signals; 1 fix(es))",
      "action": "bring it to conformance: mandate expired (exp is in the past)",
      "source_note": "graded against the public AP2 v0.2 specification (https://ap2-protocol.org/ap2/specification/, Checkout Mandate + Receipt schemas; AP2 is Google's Agent Payments Protocol, an extension for A2A and UCP)",
      "context_note": "mode=mandate grades the Checkout Mandate (hash binding recomputed for closed mandates); mode=receipt grades the Checkout Receipt",
      "money_note": "one 0.002 USDC audit tells a merchant whether an agent's proof of authorization actually binds to its checkout"
    },
  validate(q) {
    const mode = String(q?.mode || "mandate").toLowerCase();
    if (!["mandate", "receipt"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    const raw = mode === "receipt" ? q?.receipt : q?.mandate;
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: mode === "receipt" ? "RECEIPT_REQUIRED" : "MANDATE_REQUIRED" };
    if (!maybeParse(raw)) return { ok: false, error: "BAD_JSON_INPUT" };
    return { ok: true, value: { mode, [mode]: raw } };
  },
  async run(v) {
    const mode = v.mode;
    const r = mode === "receipt" ? auditAp2Receipt(v.receipt) : auditAp2Mandate(v.mandate);
    const kind = r.flags?.mandate_kind ? ` (${r.flags.mandate_kind})` : "";
    return {
      ok: true,
      result: {
        mode,
        verdict: r.verdict,
        score: r.score,
        flags: r.flags,
        missing: r.missing,
        notes: r.notes,
        fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: meets the AP2 v0.2 checks we run"],
        headline: `AP2 ${mode}${kind}: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
        action:
          r.verdict === "conforms"
            ? "structure verifies; re-audit after any mandate edit - the hash binding changes every time"
            : `bring it to conformance: ${r.missing.slice(0, 3).join("; ")}`,
        source_note: "graded against the public AP2 v0.2 specification (https://ap2-protocol.org/ap2/specification/, Checkout Mandate + Receipt schemas; AP2 is Google's Agent Payments Protocol, an extension for A2A and UCP)",
        context_note: "mode=mandate grades the Checkout Mandate (hash binding recomputed for closed mandates); mode=receipt grades the Checkout Receipt",
        money_note: "one 0.002 USDC audit tells a merchant whether an agent's proof of authorization actually binds to its checkout",
      },
    };
  },
};
