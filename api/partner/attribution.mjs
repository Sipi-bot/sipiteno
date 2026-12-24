// GET /api/partner/attribution?partner=<id>&month=YYYY-MM
// Auth: Authorization Bearer token from PARTNER_REPORT_TOKENS JSON map.
import { parseReferral } from "../_lib/referral.mjs";
import { partnerSummary, partnerTokenOk } from "../_lib/attribution.mjs";

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!String(env.PARTNER_REPORT_TOKENS || "").trim()) {
    return res.status(503).json({ error: "partner_reports_not_configured" });
  }
  const q = req.query || {};
  const partner = parseReferral({ headers: { "x-sipi-referral": q.partner } });
  const month = String(q.month || "");
  if (!partner || !/^\d{4}-\d{2}$/.test(month)) {
    return res.status(400).json({ error: "invalid_query", hint: "partner=<id>&month=YYYY-MM" });
  }
  if (!partnerTokenOk(req, partner, env)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const summary = await partnerSummary({ partner, month, env, fetch: fetchImpl });
  if (!summary.ok) return res.status(400).json(summary);
  return res.status(200).json(summary);
}
