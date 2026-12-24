// GET /.well-known/sipiteno-receipt-key.json (rewritten here).
// Fail-closed: 503 when RECEIPT_SIGNING_KEY is unset or invalid.
import { wellKnownKeyBody, receiptsConfigured } from "./_lib/receipts.mjs";

export default function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const body = wellKnownKeyBody(env);
  if (!receiptsConfigured(env)) return res.status(503).json(body);
  return res.status(200).json(body);
}
