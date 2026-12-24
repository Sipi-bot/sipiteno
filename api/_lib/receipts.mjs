// Ed25519 signed receipts for paid calls. Fail-closed: if RECEIPT_SIGNING_KEY is
// unset or invalid, receipts are omitted and paid responses stay unchanged.
import crypto from "node:crypto";

export const RECEIPT_KID = "sipi-ed25519-2026-12";
export const RECEIPT_VERSION = "1.0";
const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

export function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
    return out;
  }
  return value;
}

function tryPrivateKey(opts) {
  try {
    return crypto.createPrivateKey(opts);
  } catch {
    return null;
  }
}

export function loadSigningKey(env = process.env) {
  const raw = String((env && env.RECEIPT_SIGNING_KEY) || "").trim();
  if (!raw) return null;
  if (raw.includes("BEGIN")) {
    return tryPrivateKey(raw.replace(/\\n/g, "\n"));
  }
  const hex = /^[0-9a-fA-F]+$/.test(raw) && (raw.length === 64 || raw.length === 128);
  const buf = hex ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (buf.length === 32) {
    return tryPrivateKey({
      key: Buffer.concat([PKCS8_ED25519_PREFIX, buf]),
      format: "der",
      type: "pkcs8",
    });
  }
  if (buf.length === 64) {
    return tryPrivateKey({
      key: Buffer.concat([PKCS8_ED25519_PREFIX, buf.subarray(0, 32)]),
      format: "der",
      type: "pkcs8",
    });
  }
  return tryPrivateKey({ key: buf, format: "der", type: "pkcs8" });
}

export function publicKeyMaterial(privateKey) {
  if (!privateKey) return null;
  const publicKey = crypto.createPublicKey(privateKey);
  const jwk = publicKey.export({ format: "jwk" });
  const raw = Buffer.from(jwk.x, "base64url");
  return {
    kid: RECEIPT_KID,
    kty: "OKP",
    crv: "Ed25519",
    alg: "EdDSA",
    use: "sig",
    x: jwk.x,
    public_key_b64: raw.toString("base64"),
    jwk: { kty: "OKP", crv: "Ed25519", kid: RECEIPT_KID, alg: "EdDSA", use: "sig", x: jwk.x },
  };
}

export function receiptsConfigured(env = process.env) {
  return Boolean(loadSigningKey(env));
}

export function unsignedReceipt(fields) {
  return {
    version: RECEIPT_VERSION,
    receipt_id: fields.receipt_id,
    issued_at: fields.issued_at,
    endpoint: fields.endpoint,
    referrer: fields.referrer == null ? null : fields.referrer,
    rail: fields.rail,
    tx_hash: fields.tx_hash == null ? null : fields.tx_hash,
    amount_usd: fields.amount_usd == null ? null : String(fields.amount_usd),
    decision: fields.decision || "pass",
    payload_sha256: fields.payload_sha256,
    kid: RECEIPT_KID,
  };
}

export function signReceipt(fields, env = process.env) {
  const key = loadSigningKey(env);
  if (!key) return null;
  const unsigned = unsignedReceipt(fields);
  const sig = crypto.sign(null, Buffer.from(canonicalJson(unsigned)), key);
  return { ...unsigned, sig_b64: sig.toString("base64") };
}

export function verifyReceipt(receipt, env = process.env) {
  const key = loadSigningKey(env);
  if (!key) return { ok: false, error: "receipts_not_configured" };
  if (!receipt || typeof receipt !== "object") return { ok: false, error: "invalid_receipt" };
  const sigB64 = String(receipt.sig_b64 || "");
  if (!sigB64) return { ok: false, error: "missing_signature" };
  const unsigned = unsignedReceipt(receipt);
  if (receipt.kid && receipt.kid !== RECEIPT_KID) return { ok: false, error: "unknown_kid" };
  let sig;
  try {
    sig = Buffer.from(sigB64, "base64");
  } catch {
    return { ok: false, error: "invalid_signature" };
  }
  const publicKey = crypto.createPublicKey(key);
  const ok = crypto.verify(null, Buffer.from(canonicalJson(unsigned)), publicKey, sig);
  return ok ? { ok: true, receipt: { ...unsigned, sig_b64: sigB64 } } : { ok: false, error: "bad_signature" };
}

export function payloadSha256(payload) {
  return crypto.createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

export function newReceiptId() {
  return "rcpt_" + crypto.randomUUID();
}

export function wellKnownKeyBody(env = process.env) {
  const key = loadSigningKey(env);
  if (!key) {
    return {
      configured: false,
      error: "receipts_not_configured",
      note: "RECEIPT_SIGNING_KEY is unset or invalid; paid receipts are omitted.",
    };
  }
  const pub = publicKeyMaterial(key);
  return {
    configured: true,
    issuer: "https://sipiteno.com",
    kid: pub.kid,
    alg: "EdDSA",
    kty: pub.kty,
    crv: pub.crv,
    public_key_b64: pub.public_key_b64,
    jwk: pub.jwk,
    verify: "https://sipiteno.com/api/receipts/verify",
  };
}
