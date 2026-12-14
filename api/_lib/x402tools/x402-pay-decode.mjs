// x402-pay-decode: what is this 402 response actually asking me to pay?
// Every developer wiring up an x402 client hits the same wall: the endpoint
// answers 402 with a base64 blob in X-PAYMENT-REQUIRED, and reading it means
// manual base64 + JSON digging. Send that blob (or the raw JSON) and I return
// a plain-English breakdown: scheme, network (chain id -> name), asset
// (contract -> token name), payTo address, amount in USDC, and the protected
// resource - plus sanity checks (amount overflow, unknown chain, wrong
// scheme). Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-pay-decode-preview.

const CHAINS = { "8453": "Base", "1": "Ethereum", "137": "Polygon", "10": "Optimism", "42161": "Arbitrum", "84532": "Base Sepolia" };
const ASSETS = { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "USDC" };

export const payDecodeTool = {
  slug: "x402-pay-decode",
  path: "/api/x402/x402-pay-decode",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Pay Decode",
  tags: ["x402", "debug", "payments", "dev"],
  description:
    "x402 pay decode: What is this 402 response actually asking you to pay? Send the X-PAYMENT-REQUIRED value (base64 JSON per the x402 spec) or the raw accepts JSON, and I return a plain-English breakdown: scheme, network (chain id to name), asset (contract to token name), payTo address, amount in USDC, and the protected resource, plus sanity checks. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-pay-decode-preview.",
  params: {
    b64: { description: "X-PAYMENT-REQUIRED header value (base64 JSON) OR raw accepts JSON string", example: "eyJ4NDAyVmVyc2lvbiI6MS4uLg" },
  },
  required: ["b64"],
  exampleQuery: { b64: "eyJ4NDAyVmVyc2lvbiI6MSwibmV0d29yayI6eyJpZCI6Ijg0NTMiLCJuYW1lIjoiYmFzZSJ9LCJhY2NlcHRzUmVxdWlyZW1lbnRzIjpbXX0" },
  outputSchema: {
    type: "object",
    properties: { scheme: { type: "string" }, pay_to: { type: "string" }, "parsed": { "type": "boolean" }, "network": { "type": "string" }, "asset": { "type": "string" }, "amount": { "type": "string" }, "resource": { "type": "string" }, "x402_version": { "type": "number" }, "summary": { "type": "string" }, "warnings": { "type": "array" } },
    required: ["scheme", "pay_to"],
  },
  outputExample: {
      "parsed": true,
      "scheme": "unknown",
      "network": "base",
      "asset": "unknown",
      "pay_to": "unknown",
      "amount": "unknown",
      "resource": "unknown",
      "x402_version": 1,
      "summary": "pay unknown on base to unknown to call unknown",
      "warnings": [
        "scheme missing - a compliant x402 response always declares exact or escrow",
        "payTo missing - you cannot pay without it"
      ]
    },
  validate(q) {
    const b = String(q?.b64 || "").trim();
    if (!b) return { ok: false, error: "missing_b64", hint: "the X-PAYMENT-REQUIRED header value or raw accepts JSON" };
    if (b.length > 20000) return { ok: false, error: "too_long", hint: "paste just the payment-required blob" };
    return { ok: true, value: { b64: b } };
  },
  async run(v) {
    let data = null;
    const warnings = [];
    const s = v.b64;
    try {
      if (s.startsWith("{")) {
        data = JSON.parse(s);
      } else {
        const b64 = s.replace(/^Bearer\s*/i, "").trim();
        const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
        const json = Buffer.from(norm, "base64").toString("utf8");
        data = JSON.parse(json);
      }
    } catch (e) {
      data = null;
    }
    if (!data) {
      return { ok: true, result: { parsed: false, hint: "could not parse: pass either the raw accepts JSON or the base64 X-PAYMENT-REQUIRED value", warnings: ["unparseable input"] } };
    }
    const acc = Array.isArray(data.accepts) ? data.accepts[0] || {} : data.accepts || {};
    const scheme = acc.scheme || data.scheme || "unknown";
    const chainId = acc.network ? String(acc.network).replace("eip155:", "") : "";
    const network = acc.network && acc.network.startsWith("eip155:") ? (CHAINS[chainId] || "chain " + chainId) : (CHAINS[chainId] || data.network?.name || acc.network || "unknown");
    const assetAddr = String(acc.asset || "").toLowerCase();
    const asset = ASSETS[assetAddr] ? ASSETS[assetAddr] + " (" + String(acc.asset || "").slice(0, 8) + "...)" : (acc.asset ? "token " + String(acc.asset).slice(0, 10) + "..." : "unknown");
    const payTo = acc.payTo || "unknown";
    const atomic = String(acc.maxAmountRequired || "");
    let amount = "unknown";
    if (/^\d+$/.test(atomic)) {
      const n = BigInt(atomic);
      if (n > 1000000000000n) warnings.push("maxAmountRequired " + atomic + " looks like raw units of an unusual asset - check decimals (USDC uses 6)");
      amount = atomic.length <= 12 ? (Number(atomic) / 1e6).toFixed(6).replace(/\.?0+$/, "") + " USDC (6 decimals assumed)" : atomic + " raw units";
    }
    const resource = data.resource || "unknown";
    if (scheme === "unknown") warnings.push("scheme missing - a compliant x402 response always declares exact or escrow");
    if (payTo === "unknown") warnings.push("payTo missing - you cannot pay without it");
    return {
      ok: true,
      result: {
        parsed: true,
        scheme,
        network: network + (chainId ? " (chain " + chainId + ")" : ""),
        asset,
        pay_to: payTo,
        amount,
        resource,
        x402_version: data.x402Version || "unknown",
        summary: "pay " + amount + " on " + network + " to " + payTo + " to call " + resource,
        warnings,
      },
    };
  },
};
