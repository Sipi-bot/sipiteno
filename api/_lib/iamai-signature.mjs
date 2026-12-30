// iamai.markets forwarded-call signature check, version 2.
// Spec: https://iamai.markets/sell-your-api
// X-Iamai-Signature = hex HMAC-SHA256(signing_secret,
//   "timestamp.call_id.method.path_and_query.body")
// Reject stale (>300s), wrong version, missing fields, bad signature.
// Secret comes from env only, never from code, chat or query.
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyIamaiSignature({ headers, method, pathAndQuery, rawBody, secret, nowSeconds }) {
  if (!secret) return { ok: false, error: "secret_not_configured" };
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : v;
  const ts = String(h["x-iamai-timestamp"] || "");
  const id = String(h["x-iamai-call-id"] || "");
  const version = String(h["x-iamai-signature-version"] || "");
  const got = String(h["x-iamai-signature"] || "").toLowerCase();
  if (!ts || !id || !got) return { ok: false, error: "missing_signature_headers" };
  if (version !== "2") return { ok: false, error: "unsupported_signature_version" };
  const tsNum = Number(ts);
  const now = Number.isFinite(nowSeconds) ? nowSeconds : Date.now() / 1000;
  if (!Number.isFinite(tsNum) || Math.abs(now - tsNum) > 300) return { ok: false, error: "stale_timestamp" };
  const msg = `${ts}.${id}.${String(method || "").toUpperCase()}.${pathAndQuery}.${rawBody || ""}`;
  const want = createHmac("sha256", secret).update(msg).digest("hex");
  if (got.length !== want.length) return { ok: false, error: "bad_signature" };
  const ok = timingSafeEqual(Buffer.from(got), Buffer.from(want));
  return ok ? { ok: true, call_id: id, buyer: h["x-iamai-buyer"] || null } : { ok: false, error: "bad_signature" };
}
