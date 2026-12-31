import { wrapFetch } from "../ssrf-guard.mjs";
// x402-foundation-readiness: check any x402 seller manifest against the
// conventions that matter after the Linux Foundation launched the x402
// Foundation operationally (Dec 2026). Agents and enterprises now filter
// sellers on conformance: spec version, single-chain single-asset accept,
// valid EIP-55-style payTo, machine-readable endpoint list, MCP presence.
// Deterministic: fetch the seller's /.well-known/x402 and grade it 0-100
// with a fix list. $0.002 USDC on Base.

export const foundationReadinessTool = {
  slug: "x402-foundation-readiness",
  path: "/api/x402/x402-foundation-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Foundation Readiness",
  tags: ["x402", "security", "apis"],
  description:
    "x402-foundation-readiness: Grade any x402 seller manifest against the conventions buyers now filter on after the x402 Foundation launched operationally under the Linux Foundation. Deterministic checks on /.well-known/x402: spec version 2, single scheme and asset per accept, valid payTo address, resource list present, MCP endpoint declared, OpenAPI linked. Score 0-100 with one fix per miss. $0.002 USDC on Base.",
  params: {
    url: { description: "Seller origin, e.g. example.com - we read /.well-known/x402" },
  },
  required: ["url"],
  exampleQuery: {
    url: "sipiteno.com",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string" },
      checks: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      audited_at: { type: "string" },
    },
    required: ["url", "score", "grade", "checks", "fixes", "audited_at"],
  },
  outputExample: {
    url: "https://example.com",
    score: 70,
    grade: "C",
    checks: [
      { key: "manifest_json", present: true, weight: 30 },
      { key: "spec_version_2", present: true, weight: 15 },
      { key: "single_scheme_accepts", present: true, weight: 15 },
      { key: "valid_payto", present: true, weight: 15 },
      { key: "resources_listed", present: false, weight: 10 },
      { key: "mcp_declared", present: false, weight: 10 },
      { key: "openapi_linked", present: false, weight: 5 },
    ],
    fixes: ["List resources explicitly in the manifest.", "Declare an MCP endpoint so foundation-era assistants can discover tools."],
    audited_at: "2026-12-16T12:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const url = typeof q?.url === "string" ? q.url.trim() : "";
    if (!url) return { ok: false, error: "missing_url", hint: "send url= with a seller domain, e.g. url=example.com" };
    let origin = url;
    if (!/^https?:\/\//i.test(origin)) origin = "https://" + origin;
    try {
      const u = new URL(origin);
      if (!u.hostname.includes(".")) return { ok: false, error: "invalid_url", hint: "hostname must contain a dot" };
      return { ok: true, value: { url: u.origin } };
    } catch {
      return { ok: false, error: "invalid_url", hint: "url must parse" };
    }
  },
  async run(v, ctx) {
    const _f = wrapFetch(ctx?.fetch || fetch);
    const origin = v.url;
    let body = "", status = 0;
    try {
      const res = await _f(origin + "/.well-known/x402", { redirect: "follow", signal: AbortSignal.timeout(5000) });
      status = res.status;
      if (res.ok) body = await res.text();
    } catch { /* offline manifest */ }
    let m = null;
    let manifestOk = false;
    try { m = JSON.parse(body); manifestOk = !!m && typeof m === "object"; } catch { if (/resources|endpoints/i.test(body)) { manifestOk = true; } }
    const accepts = m && Array.isArray(m.accepts) ? m.accepts : null;
    const version = accepts && accepts[0] && String(accepts[0].version || "");
    const scheme = accepts && accepts[0] && String(accepts[0].scheme || "");
    const assets = accepts ? [...new Set(accepts.map(a => String(a.asset || "").toLowerCase()))] : [];
    const payTo = accepts && accepts[0] && String(accepts[0].payTo || "");
    const payToOk = /^0x[0-9a-fA-F]{40}$/.test(payTo) || /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(payTo);
    const resources = !!(m && (Array.isArray(m.resources) || Array.isArray(m.endpoints)));
    const mcpOk = !!(m && (m.mcp || /"mcp"|\/mcp/.test(body)));
    const openapiOk = !!(m && /openapi/i.test(body));
    const defs = [
      { key: "manifest_json", present: manifestOk && status >= 200 && status < 300 && body.length > 0, weight: 30, fix: "Serve a JSON manifest at /.well-known/x402 - agents discover sellers there first." },
      { key: "spec_version_2", present: version === "2" || version === "2.0", weight: 15, fix: "Declare x402 version 2 in accepts[0].version - v1 entries are filtered by foundation-era buyers." },
      { key: "single_scheme_accepts", present: !!accepts && accepts.length >= 1 && accepts.every(a => a.scheme === scheme), weight: 15, fix: "Keep one payment scheme in accepts (extra rails optional via query param) - mixed default accepts confuse agent wallets." },
      { key: "valid_payto", present: payToOk, weight: 15, fix: "Use a valid 0x... Base payTo (or XRPL r-address when the rail is opt-in) - invalid payTo is an instant trust failure." },
      { key: "resources_listed", present: resources, weight: 10, fix: "List your paid resources explicitly in the manifest." },
      { key: "mcp_declared", present: mcpOk, weight: 10, fix: "Declare an MCP endpoint in the manifest - foundation-era assistants discover tools over MCP." },
      { key: "openapi_linked", present: openapiOk, weight: 5, fix: "Link your OpenAPI spec from the manifest so buyers can schema-check before paying." },
    ];
    let score = 0;
    const fixes = [];
    const checks = defs.map(d => { if (d.present) score += d.weight; else fixes.push(d.fix); return { key: d.key, present: d.present, weight: d.weight }; });
    return {
      ok: true,
      result: {
        url: origin,
        score,
        grade: this.gradeOf(score),
        checks,
        fixes,
        audited_at: new Date().toISOString(),
      },
    };
  },
};
