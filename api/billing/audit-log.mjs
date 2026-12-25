// GET /api/billing/audit-log — Pro plan card-rail usage export.
import { stripeCheckoutConfigured, isProLevelPlan } from "../_lib/billing-config.mjs";
import { getBillingStore } from "../_lib/billing-store.mjs";
import { extractSipiKey, hashApiKey } from "../_lib/billing-keys.mjs";
import { setBillingCors, sendBillingUnconfigured } from "../_lib/billing-http.mjs";

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  setBillingCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!stripeCheckoutConfigured(env)) return sendBillingUnconfigured(res, env);

  const store = getBillingStore(env, deps);
  if (!store) {
    return res.status(503).json({ error: "billing_store_not_configured" });
  }
  const raw = extractSipiKey(req);
  if (!raw) return res.status(401).json({ error: "missing_api_key" });
  const rec = await store.getByHash(hashApiKey(raw));
  if (!rec || rec.status !== "active") return res.status(401).json({ error: "invalid_api_key" });
  if (!isProLevelPlan(rec.plan)) {
    return res.status(403).json({ error: "pro_plan_required", note: "Audit-log export is included in the Pro card plan and All-Access." });
  }
  const rows = await store.listAudit(rec.key_id, (req.query && req.query.limit) || 200);
  return res.status(200).json({
    ok: true,
    plan: rec.plan,
    quota_remaining: rec.quota_remaining,
    period_end: rec.period_end,
    entries: rows,
  });
}
