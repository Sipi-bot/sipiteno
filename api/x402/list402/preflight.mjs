import { withX402RequestLog } from "../../_lib/x402-request-log.mjs";
// GET /api/x402/list402/preflight?url=... (free)
// Checks a seller's x402 host: protocol 402, discoverable
// challenge, no duplicate payload, discovery file, and returns
// the ownership token line. No submissions happen here.

import { preflight } from "../../_lib/list402.mjs";

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const url = req.query && (Array.isArray(req.query.url) ? req.query.url[0] : req.query.url);
  if (!url) return res.status(400).json({ error: "bad_request", hint: "pass ?url=https://yourhost/api/your-paid-endpoint", note: "free, no payment" });
  try {
    const report = await preflight(url);
    const code = report.error === "bad_url" ? 400 : 200;
    return res.status(code).json({ service: "list402 preflight", free: true, ...report });
  } catch (e) {
    return res.status(502).json({ error: "preflight_unavailable", details: String(e && e.message || e).slice(0, 160) });
  }
}

export default withX402RequestLog(handler);
