// x402-cf-gateway-audit: audit a x402 v2 payment-requirements payload
// (the decoded PAYMENT-REQUIRED value, or the raw accepts JSON) against the
// open x402 v2 protocol AND the conventions Cloudflare's Monetization
// Gateway documents (developers.cloudflare.com/monetization-gateway):
//   - x402Version must be 2
//   - resource.url must be https
//   - accepts[] entries: scheme exact|upto, network in CAIP-2 form,
//     asset identifier, amount as a positive atomic-units string,
//     payTo as an EVM address, maxTimeoutSeconds a positive integer
//   - scheme=upto (variable pricing) raises a settlement warning: the
//     origin must validate the PAYMENT-CONTEXT JWT and report the actual
//     charge in PAYMENT-SETTLEMENT (Cloudflare-specific origin duties)
// Verdict conforms/partial/non_conformant + named fix list.
// $0.002 on Base. Preview at /api/x402/x402-cf-gateway-audit-preview.

import { Buffer } from "node:buffer";

const EVM_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const CAIP2_RE = /^[a-z][-a-z0-9]{0,30}:[-a-zA-Z0-9]{1,64}$/;
const KNOWN_NETWORKS = {
  "eip155:1": "Ethereum mainnet",
  "eip155:8453": "Base mainnet",
  "eip155:84532": "Base Sepolia",
  "eip155:4217": "chain id 4217 (Tempo family)",
  "solana:mainnet": "Solana mainnet",
};
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    return JSON.parse(String(x ?? ""));
  } catch {
    return null;
  }
}

function decodeB64(s) {
  try {
    return JSON.parse(Buffer.from(String(s).trim(), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

function amountOk(a) {
  return typeof a === "string" && /^\d{1,30}$/.test(a) && BigInt(a) > 0n;
}

export function auditCfGatewayPayload(input) {
  let raw = input;
  let decodedFrom = "json";
  if (typeof input === "string") {
    const s = String(input).trim();
    raw = maybeParse(s);
    if (!raw) {
      raw = decodeB64(s);
      decodedFrom = raw ? "base64" : decodedFrom;
    }
  }
  if (!raw || typeof raw !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["decode the payload: pass the base64 PAYMENT-REQUIRED value or the raw JSON"], flags: { parsed: false }, network_notes: [], settlement_notes: [] };
  }
  const flags = { parsed: true, decoded_from: decodedFrom };
  const missing = [];
  const network_notes = [];
  const settlement_notes = [];

  const version = raw.x402Version;
  flags.version_is_2 = version === 2 || version === "2";
  if (!flags.version_is_2) missing.push(`x402Version must be 2 for Monetization Gateway; got ${JSON.stringify(version ?? null)}`);

  const res = raw.resource && typeof raw.resource === "object" ? raw.resource : null;
  flags.resource_present = !!res;
  const resUrl = String(res?.url || "").trim();
  flags.resource_url_https = resUrl.startsWith("https://");
  if (!flags.resource_url_https) missing.push(`resource.url must be an https URL; got ${resUrl || "(none)"}`);
  flags.resource_described = !!(res?.description || res?.mimeType);
  if (!flags.resource_described) settlement_notes.push("add resource.description and mimeType so paying agents know what they bought");

  const accepts = Array.isArray(raw.accepts) ? raw.accepts.filter((a) => a && typeof a === "object") : [];
  flags.accepts_present = accepts.length > 0;
  if (!flags.accepts_present) missing.push("accepts[] must list at least one payment option");

  accepts.forEach((a, i) => {
    const scheme = String(a.scheme || "").trim();
    if (scheme !== "exact" && scheme !== "upto") {
      missing.push(`accepts[${i}].scheme must be "exact" (fixed price) or "upto" (variable price); got ${scheme || "(none)"}`);
    }
    const network = String(a.network || "").trim();
    if (!CAIP2_RE.test(network)) {
      missing.push(`accepts[${i}].network must be CAIP-2 (namespace:reference, e.g. eip155:8453); got ${network || "(none)"}`);
    } else if (KNOWN_NETWORKS[network]) {
      network_notes.push(`accepts[${i}]: ${network} = ${KNOWN_NETWORKS[network]}`);
    } else {
      network_notes.push(`accepts[${i}]: ${network} is well-formed CAIP-2 but not in our known list - double-check it`);
    }
    if (!a.asset || typeof a.asset !== "string") missing.push(`accepts[${i}].asset identifier is required`);
    else if (String(a.asset).toLowerCase() === BASE_USDC) network_notes.push(`accepts[${i}]: asset is native USDC on Base`);
    if (!amountOk(a.amount)) missing.push(`accepts[${i}].amount must be a positive atomic-units number as a string (no decimals); got ${JSON.stringify(a.amount ?? null)}`);
    const payTo = String(a.payTo || "").trim();
    if (!EVM_ADDR_RE.test(payTo)) missing.push(`accepts[${i}].payTo must be an EVM address 0x + 40 hex; got ${payTo || "(none)"}`);
    const t = Number(a.maxTimeoutSeconds);
    if (!Number.isInteger(t) || t <= 0) missing.push(`accepts[${i}].maxTimeoutSeconds must be a positive integer; got ${JSON.stringify(a.maxTimeoutSeconds ?? null)}`);
    if (scheme === "upto") {
      settlement_notes.push(`accepts[${i}] uses "upto" (variable pricing): your origin MUST validate the signed PAYMENT-CONTEXT JWT before serving and return the actual charge in PAYMENT-SETTLEMENT, or the gateway cannot settle correctly`);
    }
  });
  if (accepts.length > 0 && !missing.some((m) => m.startsWith("accepts[0]"))) flags.first_accept_clean = true;

  const signals = new Map(Object.entries(flags));
  const total = signals.size || 1;
  const passed = [...signals.values()].filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const hardFail = !flags.version_is_2 || !flags.resource_url_https || !flags.accepts_present;
  const verdict = hardFail ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing, network_notes, settlement_notes };
}

export const cfGatewayAuditTool = {
  slug: "x402-cf-gateway-audit",
  path: "/api/x402/x402-cf-gateway-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CF Gateway Audit",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-cf-gateway-audit: audit a x402 v2 payment-requirements payload against the open x402 v2 protocol and the conventions Cloudflare's Monetization Gateway documents. Checks x402Version=2, https resource URL, accepts entries (scheme exact/upto, CAIP-2 network, atomic-units amount, EVM payTo, maxTimeoutSeconds), and raises the variable-pricing settlement duty: origin must validate PAYMENT-CONTEXT and report PAYMENT-SETTLEMENT. Pass base64 PAYMENT-REQUIRED or raw JSON. $0.002 on Base.",
  params: {
    payload: { description: "the base64 PAYMENT-REQUIRED header value or the decoded JSON object" },
  },
  required: [],
  exampleQuery: {"payload": "eyJ4NDAyVmVyc2lvbiI6MiwicmVzb3VyY2UiOnsidXJsIjoiaHR0cHM6Ly9hcGkuZXhhbXBsZS5jb20vcHJlbWl1bS1kYXRhIiwiZGVzY3JpcHRpb24iOiJQcmVtaXVtIGRhdGEiLCJtaW1lVHlwZSI6ImFwcGxpY2F0aW9uL2pzb24ifSwiYWNjZXB0cyI6W3sic2NoZW1lIjoiZXhhY3QiLCJuZXR3b3JrIjoiZWlwMTU1Ojg0NTMiLCJhc3NldCI6IjB4ODMzNTg5ZkNENmVEYjZFMDhmNGM3QzMyRDRmNzFiNTRiZEEwMjkxMyIsImFtb3VudCI6IjI1MDAwIiwicGF5VG8iOiIweGUzMGY5Y2Y4OGQ4QWE4OWI3MjY1Njg1MzE4YTdhYjA4NUQ4ZTRiODUiLCJtYXhUaW1lb3V0U2Vjb25kcyI6MzYwMCwiZXh0cmEiOnt9fV19"},
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "object" }, "flags": { "type": "object" }, "missing": { "type": "array" }, "network_notes": { "type": "array" }, "settlement_notes": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "conforms",
      "score": {
        "passed": 8,
        "total": 8,
        "ratio": 1
      },
      "flags": {
        "parsed": true,
        "decoded_from": "base64",
        "version_is_2": true,
        "resource_present": true,
        "resource_url_https": true,
        "resource_described": true,
        "accepts_present": true,
        "first_accept_clean": true
      },
      "missing": [],
      "network_notes": [
        "accepts[0]: eip155:8453 = Base mainnet",
        "accepts[0]: asset is native USDC on Base"
      ],
      "settlement_notes": [],
      "fix_list": [
        "no fixes needed: payload meets the x402 v2 checks and Cloudflare Monetization Gateway conventions we run"
      ],
      "headline": "x402 v2 / CF gateway: conforms (8/8 signals)",
      "action": "payload is clean for the gateway flow; re-audit after any pricing change",
      "source_note": "checked against the x402 v2 flow documented for Cloudflare Monetization Gateway: https://developers.cloudflare.com/monetization-gateway/x402/ (gateway in closed beta)",
      "context_note": "decode a 402 for a paying agent with x402-pay-decode; audit seller-side payload health here",
      "money_note": "one 0.002 USDC audit finds why an agent cannot pay you before they churn"
    },
  validate(q) {
    const raw = q?.payload;
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: "PAYLOAD_REQUIRED" };
    if (String(raw).length > 8000) return { ok: false, error: "PAYLOAD_TOO_LONG" };
    return { ok: true, value: { payload: raw } };
  },
  async run(v) {
    const r = auditCfGatewayPayload(v.payload);
    return {
      ok: true,
      result: {
        verdict: r.verdict,
        score: r.score,
        flags: r.flags,
        missing: r.missing,
        network_notes: r.network_notes,
        settlement_notes: r.settlement_notes,
        fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: payload meets the x402 v2 checks and Cloudflare Monetization Gateway conventions we run"],
        headline: `x402 v2 / CF gateway: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
        action:
          r.verdict === "conforms"
            ? "payload is clean for the gateway flow; re-audit after any pricing change"
            : `bring the payload to conformance: ${r.missing.slice(0, 3).join("; ")}`,
        source_note: "checked against the x402 v2 flow documented for Cloudflare Monetization Gateway: https://developers.cloudflare.com/monetization-gateway/x402/ (gateway in closed beta)",
        context_note: "decode a 402 for a paying agent with x402-pay-decode; audit seller-side payload health here",
        money_note: "one 0.002 USDC audit finds why an agent cannot pay you before they churn",
      },
    };
  },
};
