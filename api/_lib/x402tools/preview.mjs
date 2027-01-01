import { capFetchTimeout } from "./common.mjs";
import { wrapFetch } from "../ssrf-guard.mjs";
import { attachSellerNextSteps } from "../kristo-seller-next-step.mjs";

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
// Free listed endpoints must return complete values (o11 review 23 Dec:
// "return the complete values" - no …(truncated) notes or array-of-N stubs).
// Paid tools keep the truncated taste so the preview never replaces the call.

// Map declared aliases onto canonical param names before the params filter.
// Canonical values win when both the alias and the canonical name are present.
export function applyParamAliases(raw, aliases) {
  if (!raw || typeof raw !== "object") return raw || {};
  if (!aliases || typeof aliases !== "object") return raw;
  const out = { ...raw };
  for (const [alias, canonical] of Object.entries(aliases)) {
    if (!canonical || alias === canonical) continue;
    const aliasVal = out[alias];
    if (aliasVal === undefined || aliasVal === "") continue;
    const canonVal = out[canonical];
    if (canonVal === undefined || canonVal === "") out[canonical] = aliasVal;
  }
  return out;
}

export async function serveGenericPreview(tool, req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-API-Feedback", `https://sipiteno.com/api/x402-feedback?tool=${tool.slug}`);
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW);
  if (list.length >= RATE) return res.status(429).json({ ok: false, preview: true, charged: false, error: "preview_limit", limit: `${RATE} previews per hour per IP` });
  list.push(now); hits.set(ip, list);
  const raw = req.query || {};
  const sortedKeys = Object.keys(raw).sort();
  const pcacheKey = tool.slug + "?" + sortedKeys.map(k => k + "=" + String(raw[k])).sort().join("&");
  const cached = pcache.get(pcacheKey);
  if (cached && Date.now() - cached.at < PCACHE_TTL) {
    res.setHeader("X-Preview-Cache", "hit");
    return res.status(200).json(attachSellerNextSteps(cached.body, { slug: tool.slug, env: (deps && deps.env) || process.env }));
  }
  res.setHeader("X-Preview-Cache", "miss");
  const aliased = applyParamAliases(raw, tool.paramAliases);
  const keys = new Set(tool.params ? Object.keys(tool.params) : []);
  const q = Object.keys(aliased).length && keys.size
    ? Object.fromEntries(Object.entries(aliased).filter(([k]) => keys.has(k)))
    : aliased;
  // Vercel injects routing keys (tool, rail) into req.query; they are not caller params.
  const callerSentParams = Object.keys(raw).some((k) => k !== "tool" && k !== "rail");
  if (callerSentParams && keys.size > 0 && Object.keys(q).length === 0) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("CDN-Cache-Control", "no-store");
    res.setHeader("Vercel-CDN-Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(400).json({
      ok: false,
      preview: true,
      charged: false,
      error: "unknown_params",
      accepted_params: [...keys],
      example_query: tool.exampleQuery,
    });
  }
  const input = Object.keys(q).length ? q : { ...(tool.exampleQuery || {}) };
  const inputSource = Object.keys(q).length ? "caller" : "example";
  const v = typeof tool.validate === "function" ? tool.validate(input) : { ok: true, value: input };
  if (!v.ok) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("CDN-Cache-Control", "no-store");
    res.setHeader("Vercel-CDN-Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(v.status || 400).json({ ok: false, preview: true, error: v.error, hint: v.hint, charged: false, example_query: tool.exampleQuery });
  }
  // side-effect tools (sends, writes) must never run inside a free preview: validate only
  if (tool.sideEffects) {
    return res.status(200).json({
      ok: true,
      preview: true,
      charged: false,
      input_source: inputSource,
      decision: "validate-only preview: params accepted, side effect not run",
      result: { accepted_params: Object.keys(v.value || input) },
    });
  }
  let out;
  try {
    const previewFetch = capFetchTimeout((deps && deps.fetch) || globalThis.fetch);
    const guardPreview = ["x402-test-buy-readiness", "x402-translate", "weather-forecast"].includes(tool.slug);
    const runDeps = { fetch: guardPreview ? wrapFetch(previewFetch, deps && deps.lookup ? { lookup: deps.lookup } : {}) : previewFetch };
    if (deps && deps.lookup) runDeps.lookup = deps.lookup;
    out = await Promise.resolve(tool.run(v.value ?? input, runDeps));
  } catch (e) {
    out = { ok: false, error: String((e && e.message) || e).slice(0, 160) };
  }
  // Contract: run() returns { ok, result } (newer tools) or a flat result object
  // (legacy waves). A flat output with no error key is a successful run: the paid
  // route settles for both shapes, so the preview decision must say so.
  const ok = Boolean(out && (out.ok !== undefined ? out.ok : !(out && out.error)));
  if (!ok) {
    const err = (out && out.error) || "preview_failed";
    const status = previewErrorStatus(out, err);
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("CDN-Cache-Control", "no-store");
    res.setHeader("Vercel-CDN-Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(status).json({
      ok: false,
      preview: true,
      charged: false,
      error: err,
      hint: out && out.hint,
      note: (out && out.note) || "preview failed; nothing was charged",
      input_source: inputSource,
      feedback: `https://sipiteno.com/api/x402-feedback?tool=${tool.slug}`,
      ...(out && out.details ? { details: out.details } : {}),
    });
  }
  const resultSource = out && out.result !== undefined ? out.result : out;
  const body = {
    ok: true,
    preview: true,
    charged: false,
    input_source: inputSource,
    input_source_note: inputSource === "example"
      ? "no input supplied: this result grades the tool's own example, not your data; send your params for a real verdict"
      : "result computed from your supplied input",
    decision: "free preview: computed by the same code path as the live endpoint",
    result: tool.fullPreview ? resultSource : truncate(resultSource),
    feedback: `https://sipiteno.com/api/x402-feedback?tool=${tool.slug}`,
  };
  const withNext = attachSellerNextSteps(body, { slug: tool.slug, env: (deps && deps.env) || process.env });
  if (!pcache.has(pcacheKey)) {
    if (pcache.size >= PCACHE_MAX) { const firstKey = pcache.keys().next().value; pcache.delete(firstKey); }
    pcache.set(pcacheKey, { at: Date.now(), body: withNext });
  }
  return res.status(200).json(withNext);
}

function previewErrorStatus(out, err) {
  if (out && Number.isInteger(out.status) && out.status >= 400) return out.status;
  const e = String(err || "");
  if (/host_not_allowed|invalid_url|invalid_|missing_|only_http|credentials_in_url|non_default_port/.test(e)) return 400;
  if (/not_found|company_not_found/.test(e)) return 404;
  if (/unsupported/.test(e)) return 422;
  return 424;
}
