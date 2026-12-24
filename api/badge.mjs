// GET /badge/<domain>.svg and /api/badge?domain=...
// Dynamic shields-style SVG for an x402 seller host. Cached 1h. Does not
// change paid discovery counts or existing x402 routes.
import { parsePublicUrl } from "./_lib/x402tools/net.mjs";
import { preflightTool } from "./_lib/x402tools/preflight.mjs";

const CACHE_MS = 3600e3;
const cache = new Map();

export function scoreFromVerdict(verdict, flags) {
  const n = Array.isArray(flags) ? flags.length : 0;
  const v = String(verdict || "").toLowerCase();
  if (v === "allow" || v === "pass") return Math.max(80, 100 - n * 4);
  if (v === "warn") return Math.max(50, 75 - n * 5);
  if (v === "block" || v === "fail") return Math.max(10, 40 - n * 5);
  return 0;
}

export function badgeColor(score) {
  if (score >= 80) return "#2ea44f";
  if (score >= 50) return "#d97706";
  return "#dc2626";
}

function xml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderBadge({ label = "Sipiteno", message, color }) {
  const left = xml(label);
  const right = xml(message);
  const leftW = Math.max(62, left.length * 7 + 12);
  const rightW = Math.max(70, right.length * 7 + 12);
  const width = leftW + rightW;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${left}: ${right}">` +
    `<title>${left}: ${right}</title>` +
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
    `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>` +
    `<g clip-path="url(#r)">` +
    `<rect width="${leftW}" height="20" fill="#0f172a"/>` +
    `<rect x="${leftW}" width="${rightW}" height="20" fill="${color}"/>` +
    `<rect width="${width}" height="20" fill="url(#s)"/>` +
    `</g>` +
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">` +
    `<text x="${leftW / 2}" y="14">${left}</text>` +
    `<text x="${leftW + rightW / 2}" y="14">${right}</text>` +
    `</g></svg>`
  );
}

export function targetUrl(raw) {
  let value = String(raw || "").trim();
  if (!value) return { ok: false, error: "missing_domain" };
  value = decodeURIComponent(value).replace(/\.svg$/i, "");
  if (!/^https?:\/\//i.test(value)) value = "https://" + value.replace(/^\/+/, "");
  const parsed = parsePublicUrl(value);
  if (!parsed.ok) return parsed;
  return { ok: true, url: parsed.url.origin + "/" };
}

function queryValue(req, key) {
  const q = req.query || {};
  const v = q[key];
  return Array.isArray(v) ? v[0] : v;
}

function sendSvg(res, svg, status = 200) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
  res.setHeader("CDN-Cache-Control", "public, max-age=3600");
  res.setHeader("Vercel-CDN-Cache-Control", "public, max-age=3600");
  return res.status(status).send(svg);
}

export default async function handler(req, res, deps = {}) {
  if (String(req.method || "GET").toUpperCase() === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(204).end();
  }
  const raw = queryValue(req, "file") || queryValue(req, "domain") || queryValue(req, "url") || "";
  const target = targetUrl(raw);
  if (!target.ok) {
    return sendSvg(res, renderBadge({ message: "invalid domain", color: "#6b7280" }));
  }
  const hit = cache.get(target.url);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.setHeader("X-Badge-Cache", "hit");
    return sendSvg(res, hit.svg);
  }
  let verdict = "block";
  let flags = ["unreachable"];
  try {
    const run = deps.run || ((input) => preflightTool.run(input, { fetch: deps.fetch || fetch, lookup: deps.lookup }));
    const out = await run({ url: target.url, maxUsd: 1, method: null });
    if (out && out.ok && out.result) {
      verdict = out.result.verdict;
      flags = out.result.flags || [];
    } else if (out && out.error) {
      flags = [String(out.error)];
    }
  } catch (err) {
    flags = [String((err && err.message) || err).slice(0, 40)];
  }
  const score = scoreFromVerdict(verdict, flags);
  const svg = renderBadge({
    message: `x402 Verified · ${score}/100`,
    color: badgeColor(score),
  });
  cache.set(target.url, { at: Date.now(), svg });
  res.setHeader("X-Badge-Cache", "miss");
  return sendSvg(res, svg);
}

export function _clearBadgeCache() {
  cache.clear();
}
