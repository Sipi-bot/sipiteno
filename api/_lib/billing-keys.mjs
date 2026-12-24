// Sipiteno card-rail API keys. Plaintext keys are never stored or logged.
import crypto from "node:crypto";
import { KEY_PREFIX } from "./billing-config.mjs";

export function hashApiKey(raw) {
  return crypto.createHash("sha256").update(String(raw), "utf8").digest("hex");
}

export function generateApiKey() {
  return KEY_PREFIX + crypto.randomBytes(24).toString("base64url");
}

export function generateKeyId() {
  return "kid_" + crypto.randomBytes(8).toString("hex");
}

export function extractSipiKey(req) {
  const h = req && req.headers ? (req.headers.authorization || req.headers.Authorization || "") : "";
  const m = String(h).match(/^Bearer\s+(\S+)/i);
  if (!m) return null;
  const key = m[1].trim();
  if (!key.startsWith(KEY_PREFIX) || key.length < KEY_PREFIX.length + 16) return null;
  return key;
}

export function publicKeyRecord(rec) {
  if (!rec) return null;
  return {
    key_id: rec.key_id,
    plan: rec.plan,
    quota_limit: rec.quota_limit,
    quota_remaining: rec.quota_remaining,
    period_start: rec.period_start,
    period_end: rec.period_end,
    status: rec.status,
    audit_log_export: rec.plan === "pro",
  };
}
