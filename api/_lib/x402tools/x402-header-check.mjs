// x402-header-check: inspect a URL's response headers and
// grade the security ones, keyless. Agents doing site QA,
// onboarding audits or hosting checks want the CSP/HSTS/
// X-Frame-Options picture without curl gymnastics. We return
// every response header plus a per-header security score.
// Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-header-check-preview.

const SECURITY_HEADERS = [
  ["strict-transport-security", "HSTS"],
  ["content-security-policy", "CSP"],
  ["x-frame-options", "frame protection"],
  ["x-content-type-options", "MIME protection"],
  ["referrer-policy", "referrer policy"],
  ["permissions-policy", "permissions policy"],
];

import { guardedFetch } from "../ssrf-guard.mjs";

export const headerCheckTool = {
  slug: "x402-header-check",
  path: "/api/x402/x402-header-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Header Check",
  tags: ["security", "qa", "web"],
  description:
    "HTTP response header inspection with a security grade, keyless: fetches any URL and returns all response headers plus a per-header score for HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and Permissions-Policy. Send url=https://example.com. $0.002 USDC on Base. Preview at /api/x402/x402-header-check-preview.",
  params: {
    url: { description: "URL to inspect, e.g. https://example.com" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: { type: "object", properties: { status: { type: "integer" }, "url": { "type": "string" }, "final_url": { "type": "string" }, "server": { "type": "string" }, "headers": { "type": "object" }, "security": { "type": "object" } }, required: ["status"] },
  outputExample: {
      "url": "https://sipiteno.com",
      "final_url": "https://sipiteno.com/",
      "status": 200,
      "server": "Vercel",
      "headers": {
        "access-control-allow-origin": "https://sipiteno.com",
        "age": "3090",
        "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        "content-disposition": "inline",
        "content-encoding": "br",
        "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://eu.i.posthog.com https://us.i.posthog.com https://eu-assets.i.posthog.com https://us-assets.i.posthog.com https://www.clarity.ms https://scripts.clarity.ms; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; connect-src 'self' https://*.supabase.co https://eu.i.posthog.com https://us.i.posthog.com https://eu-assets.i.posthog.com https://us-assets.i.posthog.com https://*.clarity.ms https://www.clarity.ms https://e.clarity.ms https://report.clarity.ms https://t.clarity.ms; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
        "content-type": "text/html; charset=utf-8",
        "cross-origin-embedder-policy": "credentialless",
        "cross-origin-opener-policy": "same-origin",
        "cross-origin-resource-policy": "same-site",
        "date": "Mon, 14 Dec 2026 12:49:44 GMT",
        "etag": "W/\"b28a1cbc9c66799cb458c7be2cc785b1\"",
        "last-modified": "Mon, 14 Dec 2026 11:58:14 GMT",
        "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
        "referrer-policy": "strict-origin-when-cross-origin",
        "server": "Vercel",
        "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
        "vary": "Origin",
        "x-content-type-options": "nosniff",
        "x-dns-prefetch-control": "on",
        "x-frame-options": "DENY",
        "x-vercel-cache": "HIT",
        "x-vercel-id": "fra1::d7brl-1797252584521-04ba3ed1304c"
      },
      "security": {
        "score": "6/6",
        "present": [
          "HSTS",
          "CSP",
          "frame protection",
          "MIME protection",
          "referrer policy",
          "permissions policy"
        ],
        "missing": []
      }
    },
  validate(q) {
    let u = String(q?.url ?? "").trim();
    if (!/^https?:\/\//.test(u)) u = "https://" + u;
    try { const p = new URL(u); if (!/^https?:$/.test(p.protocol)) throw new Error(); return { ok: true, value: { url: u } }; }
    catch { return { ok: false, error: "bad_url" }; }
  },
  async run(v) {
    try {
      const res = await guardedFetch(v.url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      const headers = {};
      res.headers.forEach((val, key) => { headers[key] = val; });
      const present = SECURITY_HEADERS.filter(([k]) => headers[k]).map(([, label]) => label);
      const missing = SECURITY_HEADERS.filter(([k]) => !headers[k]).map(([k]) => k);
      return {
        ok: true,
        result: {
          url: v.url,
          final_url: res.url,
          status: res.status,
          server: headers["server"] || null,
          headers,
          security: { score: `${present.length}/6`, present, missing },
        },
      };
    } catch (e) { return { ok: false, status: 502, error: "fetch_failed", body: { url: v.url } }; }
  },
};
