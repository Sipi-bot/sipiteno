// GET /api/key/balance — remaining prepaid millicents or subscription quota.
import { extractSipiKey, hashApiKey, publicKeyRecord } from "../_lib/billing-keys.mjs";
import { getBillingStore } from "../_lib/billing-store.mjs";
import { isPrepaidRecord } from "../_lib/billing-config.mjs";
import { setBillingCors } from "../_lib/billing-http.mjs";
import { prepaidTopupHint } from "../_lib/billing-prepaid.mjs";

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  setBillingCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const raw = extractSipiKey(req);
  if (!raw) return res.status(401).json({ error: "missing_api_key", hint: "Send Authorization: Bearer sipi_... or X-API-Key: sipi_..." });
  const store = getBillingStore(env, deps);
  if (!store) {
    return res.status(503).json({
      error: "billing_store_not_configured",
      note: "Set SOS_SUPABASE_URL / SOS_SUPABASE_KEY / SOS_DB_KEY, or KV_REST_API_URL + KV_REST_API_TOKEN.",
    });
  }
  let rec;
  try { rec = await store.getByHash(hashApiKey(raw)); } catch {
    return res.status(503).json({ error: "billing_store_unavailable" });
  }
  if (!rec) return res.status(401).json({ error: "invalid_api_key" });
  const usage = typeof store.listAudit === "function" ? await store.listAudit(rec.key_id, 20).catch(() => []) : [];
  const prepaid = isPrepaidRecord(rec);
  return res.status(200).json({
    ...publicKeyRecord(rec),
    credits_remaining_usd: prepaid ? Number(rec.credits_remaining_millicents || 0) / 1000 : null,
    recent_usage: usage,
    topup: prepaid ? prepaidTopupHint() : null,
  });
}
