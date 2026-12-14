// x402-check-endpoint: pre-payment safety check for any x402
// endpoint, offline except the probe. Agents ask for this
// constantly: before paying a seller you want to know the
// challenge is real. We GET the endpoint without paying and
// parse the payment request: does it answer 402, is the
// challenge valid base64 JSON, is the scheme exact, is the
// network base, is the payTo address well-formed, and is the
// price sane. Flags: no_challenge, bad_challenge, unknown
// network, malformed payTo, price above $1, or an endpoint
// that answers 200 without charging. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-check-endpoint-preview.

import { createRequire } from "node:module";
const require2 = createRequire(import.meta.url);

const NETWORKS = { "base": "eip155:8453", "base-sepolia": "eip155:84532", "ethereum": "eip155:1", "polygon": "eip155:137", "solana": "solana" };
const CHAINS = new Set(Object.values(NETWORKS));

import { guardedFetch } from "../ssrf-guard.mjs";

export const checkEndpointTool = {
  slug: "x402-check-endpoint",
  path: "/api/x402/x402-check-endpoint",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Endpoint Check",
  tags: ["x402", "security", "dev"],
  description:
    "Pre-payment safety check for any x402 endpoint. We GET the endpoint without paying and grade the payment request: 402 answered, challenge valid base64 JSON, scheme exact, network base, payTo well-formed, price sane. Flags malformed payTo, unknown network, price above $1, or an endpoint answering 200 without charging. Send url=. $0.002 USDC on Base. Preview at /api/x402/x402-check-endpoint-preview.",
  params: {
    url: { description: "x402 endpoint to probe", example: "https://example.com/api/paid" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-hash" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "url": { "type": "string" }, "status": { "type": "number" }, "checks": { "type": "object" }, "flags": { "type": "array" } }, required: ["verdict"] },
  outputExample: {
      "url": "https://sipiteno.com/api/x402/x402-hash",
      "verdict": "looks-sound",
      "status": 402,
      "checks": {
        "status_402": true,
        "header_found": true,
        "header_name": "payment-required",
        "challenge_parsed": true,
        "scheme": "exact",
        "network": "eip155:8453",
        "payTo": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
        "amount": "2000",
        "amount_usd": 0.002
      },
      "flags": []
    },
  validate(q) {
    let url = String(q?.url || "").trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: "bad_url", hint: "must be http(s)" };
    if (url.length > 500) return { ok: false, error: "url_too_long" };
    return { ok: true, value: { url } };
  },
  async run(v) {
    let res, proto = { get: (n) => res.headers.get(n) };
    try {
      res = await guardedFetch(v.url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
    } catch (e) {
      return { ok: true, result: { url: v.url, verdict: "unreachable", flags: ["network_error:" + String(e.message).slice(0, 40)] } };
    }
    const status = res.status;
    if (status !== 402) {
      return { ok: true, result: { url: v.url, verdict: "not-x402", status, flags: status < 400 ? ["answers_without_charge"] : ["http_" + status] } };
    }
    const flags = [];
    const hdrNames = ["x-payment-required", "payment-required"];
    let raw = null, via = null;
    for (const h of hdrNames) {
      const val = res.headers.get(h);
      if (val) { raw = val; via = h; break; }
    }
    if (!raw) { flags.push("no_payment_header"); }
    let challenge = null;
    if (raw) {
      try {
        const jsonish = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
        challenge = JSON.parse(jsonish);
      } catch { flags.push("bad_challenge_encoding"); }
    }
    const checks = { status_402: true, header_found: !!raw, header_name: via, challenge_parsed: !!challenge };
    let accepts = null;
    if (challenge) {
      accepts = (challenge.accepts && challenge.accepts[0]) || null;
      if (!accepts) flags.push("no_accepts_block");
      else {
        checks.scheme = accepts.scheme;
        checks.network = accepts.network;
        checks.payTo = accepts.payTo;
        checks.amount = accepts.amount || accepts.maxAmountRequired || null;
        if (accepts.scheme && accepts.scheme !== "exact") flags.push("scheme_not_exact:" + accepts.scheme);
        if (accepts.network && !NETWORKS[accepts.network] && !CHAINS.has(accepts.network) && !String(accepts.network).startsWith("eip155:")) flags.push("unknown_network:" + accepts.network);
        const payTo = accepts.payTo || "";
        if (!/^0x[a-fA-F0-9]{40}$/.test(payTo) && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(payTo)) flags.push("malformed_payTo");
        let usd = null;
        if (accepts.amount && /^\d+$/.test(String(accepts.amount))) usd = Number(accepts.amount) / 1e6;
        else if (accepts.maxAmountRequired && /^\d+\.\d+$/.test(String(accepts.maxAmountRequired))) usd = Number(accepts.maxAmountRequired);
        checks.amount_usd = usd;
        if (usd !== null && usd > 1) flags.push("price_above_1usd:" + usd);
        if (usd === 0) flags.push("zero_price");
      }
      if (!challenge.x402Version && !challenge.x402_version) flags.push("missing_version");
    }
    const verdict = flags.length === 0 ? "looks-sound" : (flags.some((f) => f.startsWith("no_") || f.startsWith("bad_")) ? "risky" : "caution");
    return { ok: true, result: { url: v.url, verdict, status, checks, flags } };
  },
};
