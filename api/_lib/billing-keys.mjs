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

function normalizeSipiKey(raw) {
  const key = String(raw || "").trim();
  if (!key.startsWith(KEY_PREFIX) || key.length < KEY_PREFIX.length + 16) return null;
  return key;
}

export function extractSipiKey(req) {
  const headers = req && req.headers ? req.headers : {};
  const h = headers.authorization || headers.Authorization || "";
  const m = String(h).match(/^Bearer\s+(\S+)/i);
  if (m) {
    const fromBearer = normalizeSipiKey(m[1]);
    if (fromBearer) return fromBearer;
  }
  const headerKey = headers["x-api-key"] || headers["X-API-Key"] || headers["X-Api-Key"];
  return normalizeSipiKey(headerKey);
}

export function publicKeyRecord(rec) {
  if (!rec) return null;
  return {
    key_id: rec.key_id,
    plan: rec.plan,
    plan_type: rec.plan_type || (rec.plan === "credits_49" ? "prepaid_calls" : rec.plan === "prepaid_10" || rec.plan === "prepaid_29" ? "prepaid" : "subscription"),
    quota_limit: rec.quota_limit,
    quota_remaining: rec.quota_remaining,
    credits_remaining_millicents: rec.credits_remaining_millicents == null ? null : Number(rec.credits_remaining_millicents),
    period_start: rec.period_start,
    period_end: rec.period_end,
    status: rec.status,
    audit_log_export: rec.plan === "pro" || rec.plan === "all_access_annual",
  };
}
