import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-compat-check: protocol interop audit for a seller's 402 challenge.
// Fetches the endpoint's free challenge and verifies the fields clients and
// directories rely on: x402Version 2, exact scheme, eip155:8453 network, real
// USDC asset address, payTo present, sane maxTimeoutSeconds, Bazaar metadata.
// Returns a verdict plus a fix list. Charged $0.005 when the check resolves.

import { parsePublicUrl } from "./net.mjs";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export const compatCheckTool = {
  slug: "x402-compat-check",
  path: "/api/x402/x402-compat-check",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Compat Check",
  tags: ["x402", "compatibility", "protocol", "seller", "audit"],
  description:
    "Will x402 clients and directories actually accept your challenge? Send an endpoint URL and I fetch its free 402 challenge and audit the fields buyers depend on: x402Version 2, exact scheme, eip155:8453 network, genuine USDC asset address, payTo wallet, sane maxTimeoutSeconds, and Bazaar metadata. Returns a verdict plus a fix list. Charged when the check resolves. $0.005 USDC on Base. Preview at /api/x402/x402-compat-check-preview.",
  params: {
    endpoint: { description: "Paid endpoint URL to audit" },
  },
  required: ["endpoint"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, fixes: { type: "array" }, "endpoint": { "type": "string" }, "challenge_ok": { "type": "boolean" }, "fields": { "type": "object" } },
    required: ["verdict", "fixes"],
  },
  outputExample: {
      "endpoint": "https://sipiteno.com/api/x402/x402-catalog-stats",
      "challenge_ok": true,
      "fields": {
        "x402Version": 2,
        "scheme": "exact",
        "network": "eip155:8453",
        "asset_is_usdc": true,
        "payTo_set": true,
        "timeout_s": 60,
        "bazaar": true
      },
      "fixes": [],
      "verdict": "compatible: challenge passes every x402 v2 client check - no fixes needed"
    },
  validate(q) {
    const p = parsePublicUrl(String(q?.endpoint || ""));
    if (!p.ok) return { ok: false, error: "invalid_endpoint", hint: p.error };
    return { ok: true, value: { endpoint: p.url.href } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    let body = null;
    try {
      const res = await _f(v.endpoint, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
      if (res.status !== 402) {
        return { ok: true, result: {
          endpoint: v.endpoint, challenge_ok: false, fields: {}, fixes: [],
          verdict: "no 402 challenge: endpoint answered HTTP " + res.status + " - x402 clients expect a payment challenge here",
        } };
      }
      body = await res.json().catch(() => null);
    } catch (e) {
      return { ok: true, result: {
        endpoint: v.endpoint, challenge_ok: false, fields: {}, fixes: [],
        verdict: "unreachable: " + String(e).slice(0, 80),
      } };
    }
    const accepts = (body && body.accepts) || [];
    const a = Array.isArray(accepts) ? accepts[0] : null;
    const fields = {
      x402Version: body && body.x402Version != null ? body.x402Version : null,
      scheme: a ? a.scheme : null,
      network: a ? a.network : null,
      asset_is_usdc: a ? String(a.asset || "").toLowerCase() === USDC.toLowerCase() : false,
      payTo_set: Boolean(a && a.payTo),
      timeout_s: a && a.maxTimeoutSeconds != null ? Number(a.maxTimeoutSeconds) : null,
      bazaar: Boolean(body && body.extensions && body.extensions.bazaar),
    };
    const fixes = [];
    if (fields.x402Version !== 2) fixes.push("set x402Version to 2 (clients reject other versions)");
    if (fields.scheme !== "exact") fixes.push("use scheme \"exact\" - the only scheme current clients pay");
    if (fields.network !== "eip155:8453") fixes.push("set network to eip155:8453 (Base)");
    if (!fields.asset_is_usdc) fixes.push("asset address must be Base USDC 0x8335...2913");
    if (!fields.payTo_set) fixes.push("add payTo wallet address to accepts");
    if (fields.timeout_s == null) fixes.push("add maxTimeoutSeconds (30-120 recommended)");
    else if (fields.timeout_s < 10 || fields.timeout_s > 600) fixes.push("maxTimeoutSeconds " + fields.timeout_s + " is unusual - keep it between 30 and 120");
    if (!fields.bazaar) fixes.push("add extensions.bazaar with info input/output schemas - directories advertise Bazaar tools better");
    const passed = fixes.length === 0;
    const verdict = passed
      ? "compatible: challenge passes every x402 v2 client check - no fixes needed"
      : "fixable: " + fixes.length + " issue(s) found (" + fixes.slice(0, 2).join("; ") + (fixes.length > 2 ? "; ..." : "") + ")";
    return { ok: true, result: { endpoint: v.endpoint, challenge_ok: true, fields, fixes, verdict } };
  },
};
