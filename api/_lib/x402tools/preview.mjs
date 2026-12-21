// Generic free preview for x402 tools: GET /api/x402/<tool>-preview?param=value
// Runs the tool's own example (or caller-supplied GET params) through its real
// run(), returns a truncated taste. No payment, nothing stored, rate limited.
// Long strings are cut and arrays sliced so the preview shows shape, not value
// big enough to replace a paid call (especially page-read).
const PREVIEW_LIMITS = { maxArr: 5, maxStr: 160 };
const hits = new Map();
// Audit fix #3 (22 Dec): preview response cache. Previews are the sales
// surface; repeat probes of the same slug+input re-run every upstream stage
// (~5s). TTL cache per serverless instance cuts warm repeat latency.
const PCACHE_TTL = 600e3, PCACHE_MAX = 500;
const pcache = new Map();
const RATE = 30; // previews per hour per IP across all generic previews
const WINDOW = 3600e3;

function truncate(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (value.length <= PREVIEW_LIMITS.maxStr) return value;
    return value.slice(0, PREVIEW_LIMITS.maxStr) + "…(truncated)";
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return { _note: `array of ${value.length}`, first: value.slice(0, PREVIEW_LIMITS.maxArr).map((v) => truncate(v, depth + 1)) };
  if (depth > 3) return "(deep object truncated)";
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = truncate(v, depth + 1);
  return out;
}

export async function serveGenericPreview(tool, req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-API-Feedback", `https://sipiteno.com/api/x402-feedback?tool=${tool.slug}`);
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW);
  if (list.length >= RATE) return res.status(429).json({ error: "preview_limit", limit: `${RATE} previews per hour per IP`, paid: tool.path, charged: false });
  list.push(now); hits.set(ip, list);
  const raw = req.query || {};
  const sortedKeys = Object.keys(raw).sort();
  const pcacheKey = tool.slug + "?" + sortedKeys.map(k => k + "=" + String(raw[k])).sort().join("&");
  const cached = pcache.get(pcacheKey);
  if (cached && Date.now() - cached.at < PCACHE_TTL) {
    res.setHeader("X-Preview-Cache", "hit");
    return res.status(200).json(cached.body);
  }
  res.setHeader("X-Preview-Cache", "miss");
  const keys = new Set(tool.params ? Object.keys(tool.params) : []);
  const q = Object.keys(raw).length && keys.size
    ? Object.fromEntries(Object.entries(raw).filter(([k]) => keys.has(k)))
    : raw;
  const input = Object.keys(q).length ? q : { ...(tool.exampleQuery || {}) };
  const inputSource = Object.keys(q).length ? "caller" : "example";
  const v = typeof tool.validate === "function" ? tool.validate(input) : { ok: true, value: input };
  if (!v.ok) {
    return res.status(400).json({ preview: true, charged: false, error: v.error, hint: v.hint, paid_endpoint: tool.path, example_query: tool.exampleQuery });
  }
  // side-effect tools (sends, writes) must never run inside a free preview: validate only
  if (tool.sideEffects) {
    return res.status(200).json({
      preview: true,
      charged: false,
      would_charge: true,
      decision: `validate-only preview: params accepted, the paid call performs a real send for $${tool.priceLabel}`,
      result: { accepted_params: Object.keys(v.value), charged_on_success: true },
      paid_endpoint: tool.path,
      full_call: tool.method === "POST" ? `POST ${tool.path} JSON ${JSON.stringify(tool.exampleQuery || {})}` : `GET ${tool.path}?${new URLSearchParams(tool.exampleQuery || {}).toString()}`,
    });
  }
  let out;
  try {
    out = await Promise.resolve(tool.run(v.value, { fetch: globalThis.fetch }));
  } catch (e) {
    out = { ok: false, error: String((e && e.message) || e).slice(0, 160) };
  }
  // Contract: run() returns { ok, result } (newer tools) or a flat result object
  // (legacy waves). A flat output with no error key is a successful run: the paid
  // route settles for both shapes, so the preview decision must say so.
  const ok = Boolean(out && (out.ok !== undefined ? out.ok : !(out && out.error)));
  const resultSource = ok ? (out && out.result !== undefined ? out.result : out) : (out && (out.body || out.error)) || out;
  const body = {
    preview: true,
    charged: false,
    would_charge: ok,
    input_source: inputSource,
    input_source_note: inputSource === "example"
      ? "no input supplied: this result grades the tool's own example, not your data; send your params for a real verdict"
      : "result computed from your supplied input",
    decision: ok ? `paid call would settle $${tool.priceLabel}` : `paid call would NOT be charged: ${(out && out.error) || "error"}`,
    result: truncate(resultSource),
    feedback: `https://sipiteno.com/api/x402-feedback?tool=${tool.slug}`,
    paid_endpoint: tool.path,
    full_call: tool.method === "POST" ? `POST ${tool.path} JSON ${JSON.stringify(tool.exampleQuery || {})}` : `GET ${tool.path}?${new URLSearchParams(tool.exampleQuery || {}).toString()}`,
  };
  if (ok && !pcache.has(pcacheKey)) {
    if (pcache.size >= PCACHE_MAX) { const firstKey = pcache.keys().next().value; pcache.delete(firstKey); }
    pcache.set(pcacheKey, { at: Date.now(), body });
  }
  return res.status(200).json(body);
}
