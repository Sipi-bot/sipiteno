// Public receipt verification. POST JSON { receipt } or GET ?receipt=<base64 json>.
// Fail-closed when RECEIPT_SIGNING_KEY is unset.
import { verifyReceipt, receiptsConfigured } from "../_lib/receipts.mjs";

function parseReceipt(req) {
  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { return null; }
    }
    if (body && body.receipt) return body.receipt;
    return body;
  }
  const q = req.query || {};
  const raw = q.receipt || q.r;
  if (!raw) return null;
  const text = String(raw);
  try {
    if (text.trim().startsWith("{")) return JSON.parse(text);
    return JSON.parse(Buffer.from(text, "base64").toString("utf8"));
  } catch {
    try { return JSON.parse(Buffer.from(text, "base64url").toString("utf8")); } catch { return null; }
  }
}

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!receiptsConfigured(env)) {
    return res.status(503).json({ ok: false, error: "receipts_not_configured" });
  }
  const receipt = parseReceipt(req);
  if (!receipt) return res.status(400).json({ ok: false, error: "missing_receipt" });
  const result = verifyReceipt(receipt, env);
  return res.status(result.ok ? 200 : 400).json(result);
}
