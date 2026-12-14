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
  outputExample: {"status":200},
  validate(q) {
    let u = String(q?.url ?? "").trim();
    if (!/^https?:\/\//.test(u)) u = "https://" + u;
    try { const p = new URL(u); if (!/^https?:$/.test(p.protocol)) throw new Error(); return { ok: true, value: { url: u } }; }
    catch { return { ok: false, error: "bad_url" }; }
  },
  async run(v) {
    try {
      const res = await guardedFetch(v.url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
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
    } catch (e) { return { ok: true, result: { error: "fetch_failed", url: v.url } }; }
  },
};
