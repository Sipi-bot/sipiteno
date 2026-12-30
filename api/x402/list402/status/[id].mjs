import { withX402RequestLog } from "../../../_lib/x402-request-log.mjs";
// GET /api/x402/list402/status/<run_id> (free)
// Convenience lookup for a recent list402 run on this serverless
// instance. The paid response carries the full receipt; if the
// run has rotated out of memory the receipt remains the source
// of truth.

import { getRun } from "../../../_lib/list402.mjs";

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const id = req.query && (req.query.id || (Array.isArray(req.query.id) ? req.query.id[0] : null));
  const run = getRun(id);
  if (!run) {
    return res.status(404).json({ error: "run_not_in_memory", note: "runs are kept per serverless instance; the receipt returned by the paid call is the source of truth" });
  }
  return res.status(200).json(run);
}

export default withX402RequestLog(handler);
