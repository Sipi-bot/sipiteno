// x402 paid endpoint: AI-agent store check ($0.05 per call, Base USDC).
// 402 challenge -> verify via facilitator -> run the check -> settle -> return the product.
// Accepts the x402 v2 PAYMENT-SIGNATURE header and the legacy v1 X-PAYMENT header.
// The buyer is charged (settle) only after the check has produced a result.
const DEFAULT_DOMAIN = "mudwtr.com";

export default async function handler(req, res) {
  const PAY_TO = (process.env.SIPI_X402_PAY_TO_WALLET || "").trim();
  const PRICE_CENTS = 5;
  const PUBLIC_URL = "https://sipiteno.com";
  const FACILITATOR = (process.env.AGENTMAIL_X402_FACILITATOR || "https://facilitator.payai.network").replace(/\/$/, "");
  const RESOURCE_URL = PUBLIC_URL + "/api/x402-store-check";
  const BASE_CHAIN = "eip155:8453";
  const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

  // Paid responses must never be cached by the CDN or a client.
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("Vary", "PAYMENT-SIGNATURE, X-PAYMENT, Origin");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,PAYMENT-SIGNATURE,X-PAYMENT");
  res.setHeader("Access-Control-Expose-Headers", "PAYMENT-REQUIRED,PAYMENT-RESPONSE,X-PAYMENT-RESPONSE");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (!PAY_TO) return res.status(503).json({ error: "not_configured" });

  const rawDomain = String(req.query.domain || "").trim().toLowerCase();
  const domainDefaulted = !rawDomain;
  const domain = rawDomain || DEFAULT_DOMAIN;
  const domainValid = /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain);

  const requirements = {
    scheme: "exact",
    network: BASE_CHAIN,
    amount: String(PRICE_CENTS * 10000),
    asset: USDC_BASE,
    payTo: PAY_TO,
    maxTimeoutSeconds: 60,
    extra: { name: "USD Coin", version: "2" },
  };

  const challenge = {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: RESOURCE_URL,
      description: "AI-agent store check via Shopify /api/mcp (cutoff + returns probes), $0.05 per call, Base USDC",
      mimeType: "application/json",
      serviceName: "Sipiteno Store Check",
      tags: ["shopify", "ai-agents", "ecommerce", "store-check", "x402"],
    },
    accepts: [requirements],
    extensions: {
      bazaar: {
        info: {
          input: { type: "http", method: "GET", queryParams: { domain: { type: "string", description: "Store domain to check (defaults to mudwtr.com if omitted)", example: DEFAULT_DOMAIN } } },
          output: { type: "object", format: "application/json" },
        },
        schema: {
          type: "object",
          properties: {
            input: {
              type: "object",
              properties: { queryParams: { type: "object", properties: { domain: { type: "string" } } } },
              required: ["queryParams"],
            },
            output: {
              type: "object",
              properties: {
                example: {
                  domain: DEFAULT_DOMAIN,
                  questions: [{ key: "cutoff", verdict: "missing" }],
                  x402: { paid: true, amount: "0.05", currency: "USDC", network: BASE_CHAIN },
                },
              },
            },
          },
          required: ["input", "output"],
        },
      },
    },
  };

  function paymentRequired(error, extra = {}) {
    const body = { ...challenge, error, ...extra };
    res.setHeader("PAYMENT-REQUIRED", Buffer.from(JSON.stringify(body)).toString("base64"));
    return res.status(402).json(body);
  }

  const paymentHeader = req.headers["payment-signature"] || req.headers["x-payment"] || "";
  if (!paymentHeader) return paymentRequired("Payment required");

  // Reject a bad domain before touching the payment, so nobody is charged for it.
  if (!domainValid) {
    return res.status(400).json({ error: "invalid_domain", example: "/api/x402-store-check?domain=mudwtr.com", note: "no payment was taken" });
  }

  // Decode the payment payload (base64 JSON, or raw JSON for legacy clients).
  let payload;
  try {
    const h = String(paymentHeader).trim();
    payload = h.startsWith("{") ? JSON.parse(h) : JSON.parse(Buffer.from(h, "base64").toString("utf-8"));
  } catch {
    return paymentRequired("invalid_payment_signature");
  }
  if (!payload || typeof payload !== "object") return paymentRequired("invalid_payment_signature");

  async function facilitator(endpoint) {
    try {
      const r = await fetch(FACILITATOR + "/" + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "sipiteno-x402/2.0" },
        body: JSON.stringify({ x402Version: payload.x402Version || 2, paymentPayload: payload, paymentRequirements: requirements }),
        signal: AbortSignal.timeout(25000),
      });
      const text = await r.text();
      try { return JSON.parse(text); } catch { return { transportError: "facilitator_http_" + r.status, detail: text.slice(0, 400) }; }
    } catch (e) {
      return { transportError: "facilitator_unavailable", detail: String(e && e.message || e).slice(0, 200) };
    }
  }

  const verified = await facilitator("verify");
  if (!verified.isValid) {
    return paymentRequired(verified.invalidReason || verified.transportError || "payment_verification_failed", {
      detail: verified.invalidMessage || verified.detail || undefined,
    });
  }

  // Run the check before settling: if the backend fails, the buyer is not charged.
  let result = null;
  try {
    const backend = await fetch(`https://store-check.fly.dev/api/check?domain=${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(30000) });
    if (backend.ok) result = await backend.json().catch(() => null);
  } catch { result = null; }
  if (!result || typeof result !== "object" || !Array.isArray(result.questions)) {
    return res.status(502).json({ error: "store_check_unavailable", note: "no payment was taken; please retry" });
  }

  const settled = await facilitator("settle");
  if (!settled.success) {
    return paymentRequired(settled.errorReason || settled.transportError || "payment_settlement_failed", {
      detail: settled.errorMessage || settled.detail || undefined,
    });
  }

  const receipt = Buffer.from(JSON.stringify({
    success: true,
    transaction: settled.transaction || null,
    network: settled.network || BASE_CHAIN,
    payer: settled.payer || verified.payer || null,
  })).toString("base64");
  res.setHeader("PAYMENT-RESPONSE", receipt);
  res.setHeader("X-PAYMENT-RESPONSE", receipt);
  return res.status(200).json({
    ...result,
    ...(domainDefaulted ? { domain_defaulted: true, note: "no ?domain= given, checked the example store mudwtr.com" } : {}),
    x402: { paid: true, amount: "0.05", currency: "USDC", network: BASE_CHAIN, service: "sipiteno store-check", transaction: settled.transaction || null },
  });
}
