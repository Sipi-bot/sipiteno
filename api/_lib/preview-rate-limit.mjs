// In-memory per-instance sliding-window rate limit for free preview endpoints.
// Dampers scraping/free-proxy abuse; across instances the cap multiplies, which is
// the accepted tradeoff vs a DB round-trip on every preview.
const WINDOW_MS = 5 * 60 * 1000;
const CAP = 120;
const HITS = new Map();

function sweep(now) {
  if (HITS.size > 5000) {
    for (const [k, v] of HITS) {
      if (v.every((t) => now - t >= WINDOW_MS)) HITS.delete(k);
    }
  }
}

export function previewRateLimit(req, res) {
  const ip = String((req.headers && req.headers["x-forwarded-for"]) || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const arr = (HITS.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  HITS.set(ip, arr);
  sweep(now);
  res.setHeader("X-RateLimit-Limit", String(CAP));
  res.setHeader("X-RateLimit-Remaining", String(Math.max(0, CAP - arr.length)));
  if (arr.length > CAP) {
    res.setHeader("Retry-After", String(Math.ceil(WINDOW_MS / 1000)));
    res.status(429).json({ error: "preview_rate_limited", retry_after_s: Math.ceil(WINDOW_MS / 1000) });
    return false;
  }
  return true;
}

export function _resetPreviewRateLimit() { HITS.clear(); }
