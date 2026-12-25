import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-facilitator-check: health probe for x402 facilitators. Sellers route
// verify/settle through a facilitator; if it is slow or down, paid calls fail
// even when the API is fine. Given a facilitator base URL (or a known name),
// we probe its verify endpoint (free POST with an empty payload, expecting a
// structured rejection) and report reachability, latency, and a verdict:
// healthy / degraded / down. Charged $0.005 when the check resolves.

const KNOWN = {
  cdp: "https://api.cdp.coinbase.com/platform/v2/x402",
  payai: "https://facilitator.payai.network",
};

export const facilitatorCheckTool = {
  slug: "x402-facilitator-check",
  path: "/api/x402/x402-facilitator-check",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Facilitator Check",
  tags: ["x402", "facilitator", "health", "seller", "base"],
  description:
    "x402 facilitator check: Is your x402 facilitator actually working before your buyers hit it? Send a facilitator base URL (or cdp / payai) and I probe its verify endpoint free (no real payment payloads): reachability, response latency, whether it answers with structured JSON, and a plain verdict: healthy / degraded / down. Charged when the check resolves. $0.005 USDC on Base. Preview at /api/x402/x402-facilitator-check-preview.",
  params: {
    facilitator: { description: "Base URL or known name: cdp, payai" },
  },
  required: ["facilitator"],
  exampleQuery: { facilitator: "payai" },
  outputSchema: {
    type: "object",
    properties: { reachable: { type: "boolean" }, verdict: { type: "string" }, "facilitator": { "type": "string" }, "verify_status": { "type": "number" }, "latency_ms": { "type": "number" }, "structured_json": { "type": "boolean" } },
    required: ["reachable", "verdict"],
  },
  outputExample: {
    facilitator: "https://facilitator.payai.network",
    reachable: true, verify_status: 400, latency_ms: 140, structured_json: true,
    verdict: "healthy: verify answered structured JSON in 140 ms - safe to route buyers through it",
  },
  validate(q) {
    const raw = String(q?.facilitator || "").trim().toLowerCase();
    if (!raw) return { ok: false, error: "missing_facilitator", hint: "cdp, payai, or a base URL" };
    let url = KNOWN[raw];
    if (!url) {
      if (!/^https?:\/\/[^\s]+$/.test(raw)) return { ok: false, error: "invalid_facilitator", hint: "cdp, payai, or https://facilitator.example.com" };
      url = raw.replace(/\/$/, "");
    }
    return { ok: true, value: { facilitator: url } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const out = { facilitator: v.facilitator, reachable: false, verify_status: null, latency_ms: null, structured_json: false, verdict: "" };
    const t0 = Date.now();
    try {
      const res = await _f(v.facilitator + "/verify", { signal: AbortSignal.timeout(5000),
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({}),
        redirect: "manual",
      });
      out.latency_ms = Date.now() - t0;
      out.verify_status = res.status;
      out.reachable = res.status > 0;
      const text = await res.text();
      try { JSON.parse(text); out.structured_json = true; } catch {}
    } catch {
      out.latency_ms = Date.now() - t0;
    }
    if (!out.reachable) out.verdict = "down: verify unreachable (" + out.latency_ms + " ms) - buyers will fail before reaching your API; switch or fix the facilitator";
    else if (!out.structured_json) out.verdict = "degraded: verify reachable but answered non-JSON (status " + out.verify_status + ") - may not be an x402 facilitator";
    else if (out.latency_ms <= 800) out.verdict = "healthy: verify answered structured JSON in " + out.latency_ms + " ms - safe to route buyers through it";
    else out.verdict = "degraded: verify answered in " + out.latency_ms + " ms - slow facilitators inflate every paid call's latency";
    return { ok: true, result: out };
  },
};
