// x402 paid endpoint: AI-agent store check ($0.05 per call, Base USDC).
// 402 challenge -> verify via facilitator -> run the check -> settle only on a real result -> return the product.
// Accepts the x402 v2 PAYMENT-SIGNATURE header and the legacy v1 X-PAYMENT header.
// Facilitator: the Coinbase CDP facilitator (Bazaar discovery) when CDP_API_KEY_ID / CDP_API_KEY_SECRET
// are set; otherwise the previous facilitator (AGENTMAIL_X402_FACILITATOR or facilitator.payai.network).
// The buyer is charged (settle) only when the store was actually reached; if the store endpoint is
// unreachable or the backend fails, the route returns an error and never calls settle.
import crypto from "node:crypto";
import { verifyBaseSettlement, sendSettlementProofError, recordSettlementProofFailure, replayStoreUnavailable, sendReplayStoreUnavailable, sendVerifyRateLimited, reserveReplaySlot, releaseReplaySlot, markReplayDelivered, sendReplayAlreadyUsed, keepReservationForReconciliation, beginReplaySettlement, markReplaySettlementStarted } from "./_lib/settlement-transfer-proof.mjs";
import { isRealResult, storeCheckWouldCharge } from "./_lib/store-check-result.mjs";
import { logCall, isHealthProbe } from "./_lib/call-log.mjs";
import { sanitizeInnerPaymentPayload, innerSchemeForRequirements } from "./_lib/x402-inner-payload.mjs";
import { tempoChallengeFor, verifyTempoPayment, precheckTempoPayment, hasTempoCredential } from "./_lib/x402-tempo.mjs";
import { attachPaidReceipt } from "./_lib/paid-receipt.mjs";
import { attributionEcho, attributionResponseHeaders } from "./_lib/referral.mjs";
import { settleOutcomeUncertain, settlementTransaction } from "./_lib/x402-paid.mjs";
import { slimChallengeHeader, CELO_CHAIN, USDC_CELO, CELO_FACILITATOR, basePayaiWindowActive } from "./_lib/x402-paid.mjs";
import { runAgenticHealth, isValidStoreDomain, AUDIT_DEADLINE_MS } from "./_lib/store-agentic-health.mjs";

const DEFAULT_DOMAIN = "mudwtr.com";
const CDP_FACILITATOR = "https://api.cdp.coinbase.com/platform/v2/x402";

// Real paid output for ?domain=mudwtr.com (backend store-check v2, 3 Dec 2026), used as the Bazaar output example.
const OUTPUT_EXAMPLE = {
  domain: "mudwtr.com",
  checked_at: "2026-12-03 08:11 UTC",
  questions: [
    {
      key: "cutoff",
      question: "What is the last day to order for delivery before Christmas?",
      answer: "No Christmas / holiday order cutoff date is stated in the shipping policy or FAQ. What an AI agent can quote today: \"Basic shipping is free for subscriptions in the US only.\"",
      verdict: "missing",
      source_url: "https://mudwtr.com/policies/shipping-policy",
      found: false,
    },
    {
      key: "returns",
      question: "What is your return window in days?",
      answer: "MUD\\WTR does not offer refunds for ANY REASON on orders placed more than 30 days from original purchase date.",
      verdict: "present",
      source_url: "https://mudwtr.com/policies/refund-policy",
      found: true,
      window_days: 30,
    },
  ],
  score: 1,
  verdict_label: "Half-ready - one critical answer is missing",
  x402: { paid: true, amount: "0.05", currency: "USDC", network: "eip155:8453", service: "sipiteno store-check", transaction: null },
};

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

// CDP API JWT (same claims/header as @coinbase/cdp-sdk generateJwt): ES256 PEM key or base64 Ed25519 key.
export function cdpJwt(keyId, keySecret, method, host, path) {
  const now = Math.floor(Date.now() / 1000);
  const secret = String(keySecret).replace(/\\n/g, "\n").trim();
  const isPem = secret.includes("BEGIN");
  const header = { alg: isPem ? "ES256" : "EdDSA", kid: keyId, typ: "JWT", nonce: crypto.randomBytes(16).toString("hex") };
  const claims = { sub: keyId, iss: "cdp", uris: [`${method} ${host}${path}`], iat: now, nbf: now, exp: now + 120 };
  const signingInput = b64url(JSON.stringify(header)) + "." + b64url(JSON.stringify(claims));
  let sig;
  if (isPem) {
    const key = crypto.createPrivateKey(secret);
    sig = crypto.sign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
  } else {
    const raw = Buffer.from(secret, "base64");
    if (raw.length !== 64) throw new Error("invalid_cdp_key_format");
    const key = crypto.createPrivateKey({
      key: { kty: "OKP", crv: "Ed25519", d: b64url(raw.subarray(0, 32)), x: b64url(raw.subarray(32)) },
      format: "jwk",
    });
    sig = crypto.sign(null, Buffer.from(signingInput), key);
  }
  return signingInput + "." + b64url(sig);
}

export { isRealResult };

function unreachableBody(result, domain) {
  const r = result && typeof result === "object" ? result : {};
  const questions = Array.isArray(r.questions) ? r.questions : [];
  return {
    error: "store_unreachable",
    charged: false,
    note: "neither the store's Shopify agent endpoint nor real store content on its public homepage could be reached, so no payment was taken",
    domain: r.domain || domain,
    checked_at: r.checked_at || null,
    details: questions.map((q) => ({ key: q?.key, answer: q?.answer })),
  };
}


// Kept for existing callers/tests: delegates to the shared rule in store-check-result.mjs.
export function storeReached(backend, agentic) {
  return storeCheckWouldCharge(backend, agentic);
}
export { storeCheckWouldCharge };

export function mergeStoreResult(domain, backend, agentic, backendMeta = null) {
  const base = backend && typeof backend === "object" && Array.isArray(backend.questions)
    ? { ...backend }
    : { domain, checked_at: null, questions: [], score: null, verdict_label: "Shopify agent endpoint check unavailable" };
  if (!isRealResult(backend) && Array.isArray(base.questions)) {
    if (backendMeta && backendMeta.answered === false) {
      base.shopify_agent_endpoint = "unavailable";
      base.shopify_agent_endpoint_note = "the Shopify check backend did not answer, so the Shopify /api/mcp questions could not be checked; the agentic health checklist below is the result for this store";
    } else {
      base.shopify_agent_endpoint = "not_available";
      base.shopify_agent_endpoint_note = "the store's Shopify /api/mcp endpoint did not answer; the agentic health checklist below is the result for this store";
    }
  }
  if (agentic && agentic.reachable && agentic.report) base.agentic_health = agentic.report;
  else base.agentic_health = { status: "unavailable", error: (agentic && agentic.error) || null, note: "the public homepage could not be read as store content, so the WooCommerce-style checklist was not scored" };
  if (!(agentic && agentic.reachable && agentic.report)) base.partial = true;
  else if (agentic.report.partial) base.partial = true;
  return base;
}

async function loadChecks(fetchImpl, domain, deps) {
  const deadlineAt = Date.now() + (deps.auditDeadlineMs || AUDIT_DEADLINE_MS);
  let backend = null;
  let backendStatus = 0;
  const backendP = (async () => {
    try {
      const budget = Math.max(1, Math.min(5000, deadlineAt - Date.now()));
      const r = await fetchImpl(`https://store-check.fly.dev/api/check?domain=${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(budget) });
      backendStatus = r.status;
      if (r.ok) backend = await r.json().catch(() => null);
    } catch { backend = null; }
  })();
  const healthP = runAgenticHealth(domain, { fetch: fetchImpl, lookup: deps.lookup, deadlineAt }).catch((e) => ({ reachable: false, error: String((e && e.message) || e).slice(0, 80) }));
  const [, health] = await Promise.all([backendP, healthP]);
  return { backend, backendStatus, health, backendAnswered: Boolean(backend && typeof backend === "object") };
}

export default async function handler(req, res, deps = {}) {
  const requestStartedAt = deps.requestStartedAt ?? Date.now();
  const fetchImpl = deps.fetch || fetch;
  const env = deps.env || process.env;
  const PAY_TO = (env.SIPI_X402_PAY_TO_WALLET || "").trim();
  const PRICE_CENTS = 5;
  const PUBLIC_URL = "https://sipiteno.com";
  const CDP_KEY_ID = (env.CDP_API_KEY_ID || "").trim();
  const CDP_KEY_SECRET = env.CDP_API_KEY_SECRET || "";
  // PayAI maintenance window (9 Jan 2027): inside it Base verify/settle goes to
  // PayAI even when CDP keys exist; outside it the choice is unchanged.
  const PAYAI_WINDOW = basePayaiWindowActive(env, deps.now ?? Date.now());
  const USE_CDP = Boolean(CDP_KEY_ID && CDP_KEY_SECRET) && !PAYAI_WINDOW;
  const FACILITATOR = USE_CDP
    ? CDP_FACILITATOR
    : PAYAI_WINDOW
      ? "https://facilitator.payai.network"
      : (env.AGENTMAIL_X402_FACILITATOR || "https://facilitator.payai.network").replace(/\/$/, "");
  const BASE_CHALLENGE_FACILITATOR = PAYAI_WINDOW ? "https://facilitator.payai.network" : CDP_FACILITATOR;
  const RESOURCE_URL = PUBLIC_URL + "/api/x402-store-check";
  const BASE_CHAIN = "eip155:8453";
  const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const BSC_CHAIN = "eip155:56";
  const USDC_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
  const PAYAI_FACILITATOR = "https://facilitator.payai.network";

  // Paid responses must never be cached by the CDN or a client.
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("Vary", "PAYMENT-SIGNATURE, X-PAYMENT, Origin, X-PaidByBots-Ref, X-Sipi-Referral, X-Referrer");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,PAYMENT-SIGNATURE,X-PAYMENT,X-PaidByBots-Ref,X-Sipi-Referral,X-Referrer");
  res.setHeader("Access-Control-Expose-Headers", "PAYMENT-REQUIRED,PAYMENT-RESPONSE,X-PAYMENT-RESPONSE,EXTENSION-RESPONSES,WWW-Authenticate,X-Sipi-Receipt-Sig,X-PaidByBots-Ref,X-Sipi-Referral,X-Attribution-Spec");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  for (const [k, v] of Object.entries(attributionResponseHeaders(req))) res.setHeader(k, v);
  if (req.method === "OPTIONS") return res.status(204).end();
  const _m = String(req.method || "GET").toUpperCase();
  if (_m !== "GET" && _m !== "HEAD") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ ok: false, error: "method_not_allowed", charged: false, allowed: "GET", got: _m });
  }

  const health = isHealthProbe(req);
  async function record(status, ev = {}) {
    await logCall({
      route: "/api/x402-store-check",
      http_status: status,
      billed: health ? "health" : ev.billed,
      amount: ev.amount || null,
      network: ev.network || null,
      tx_hash: ev.tx_hash || null,
      payer: ev.payer || null,
    }, { env, fetch: fetchImpl, req });
  }
  if (!PAY_TO) { await record(503, { billed: "error" }); return res.status(503).json({ error: "not_configured" }); }

  const rawDomain = String(req.query.domain || "").trim().toLowerCase();
  const domainDefaulted = !rawDomain;
  const domain = rawDomain || DEFAULT_DOMAIN;
  const domainValid = isValidStoreDomain(domain);

  const requirements = {
    scheme: "exact",
    network: BASE_CHAIN,
    amount: String(PRICE_CENTS * 10000),
    asset: USDC_BASE,
    payTo: PAY_TO,
    maxTimeoutSeconds: 60,
    extra: { name: "USD Coin", version: "2" },
  };

  // BSC rail (19 Dec, TermiX buyers are BSC-native): Binance-Peg USDC is
  // 18-decimal, so the atomic amount is the 6-decimal Base price x 1e12;
  // paid via Permit2 through the PayAI facilitator (CDP lacks eip155:56).
  const bscRequirements = {
    scheme: "exact",
    network: BSC_CHAIN,
    amount: String(BigInt(PRICE_CENTS * 10000) * 1000000000000n),
    asset: USDC_BSC,
    payTo: PAY_TO,
    maxTimeoutSeconds: 300,
    extra: { assetTransferMethod: "permit2" },
  };
  const celoRequirements = Boolean(env.X402_CELO_API_KEY)
    ? {
        scheme: "exact",
        network: CELO_CHAIN,
        amount: String(PRICE_CENTS * 10000),
        asset: USDC_CELO,
        payTo: PAY_TO,
        maxTimeoutSeconds: 60,
        extra: { name: "USDC", version: "2" },
      }
    : null;
  const accepts = celoRequirements ? [requirements, bscRequirements, celoRequirements] : [requirements, bscRequirements];

  const resource = {
    url: RESOURCE_URL,
    description:
      "Read-only audit of public store pages for AI shopping readiness (WooCommerce, Shopify, others). Asks a Shopify store's /api/mcp two policy questions (holiday delivery cutoff, return window) and reads homepage, one product page, /.well-known/ucp, /llms.txt, sitemap and robots.txt for a checklist mirroring public WooCommerce 11.4 items, with prioritized fixes. $0.05 per call. Not charged when the store is unreachable or serves an empty, challenge, parked or maintenance page.",
    mimeType: "application/json",
    serviceName: "Sipiteno Store Check",
    tags: ["shopify", "woocommerce", "ucp", "ai-agents", "ecommerce", "store-check", "x402"],
  };

  const bazaar = {
    info: {
      input: { type: "http", method: "GET", queryParams: { domain: DEFAULT_DOMAIN } },
      output: { type: "json", example: OUTPUT_EXAMPLE },
    },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        input: {
          type: "object",
          properties: {
            type: { type: "string", const: "http" },
            method: { type: "string", enum: ["GET"] },
            queryParams: {
              type: "object",
              properties: {
                domain: {
                  type: "string",
                  description: "Store domain to check (WooCommerce, Shopify or other), for example mudwtr.com. Defaults to mudwtr.com when omitted.",
                  pattern: "^[a-z0-9.-]+\\.[a-z]{2,}$",
                },
              },
              additionalProperties: false,
            },
            headers: { type: "object", additionalProperties: { type: "string" } },
          },
          required: ["type", "method"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            type: { type: "string" },
            example: {
              type: "object",
              properties: {
                domain: { type: "string" },
                checked_at: { type: "string" },
                questions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      key: { type: "string", enum: ["cutoff", "returns"] },
                      question: { type: "string" },
                      answer: { type: "string" },
                      verdict: { type: "string", enum: ["present", "missing", "error"] },
                      source_url: { type: ["string", "null"] },
                      found: { type: "boolean" },
                      window_days: { type: "integer" },
                    },
                    required: ["key", "question", "answer", "verdict"],
                  },
                },
                score: { type: ["integer", "null"], minimum: 0, maximum: 2 },
                verdict_label: { type: "string" },
                shopify_agent_endpoint: { type: "string", enum: ["not_available", "unavailable"] },
                partial: { type: "boolean", description: "true when part of the checklist could not be checked, or the homepage checklist is unavailable" },
                agentic_health: {
                  type: "object",
                  description: "Public agentic health checklist mirroring WooCommerce 11.4 items, or { status: \"unavailable\" } when the homepage was not readable store content.",
                  properties: {
                    status: { type: "string" },
                    score: { type: ["integer", "null"], minimum: 0, maximum: 100 },
                    partial: { type: "boolean" },
                    platform_detected: { type: "string" },
                    woocommerce_detected: { type: "boolean" },
                    findings: { type: "array", items: { type: "object" } },
                    prioritized_fixes: { type: "array", items: { type: "object" } },
                  },
                },
                prioritized_fixes: { type: "array", items: { type: "object" } },
                x402: { type: "object" },
              },
              required: ["domain", "questions", "score", "verdict_label"],
            },
          },
          required: ["type"],
        },
      },
      required: ["input"],
    },
  };

  const challenge = {
    x402Version: 2,
    error: "Payment required",
    description: resource.description,
    resource,
    accepts,
    extensions: { bazaar, ...(celoRequirements ? { facilitators: { base: BASE_CHALLENGE_FACILITATOR, bsc: PAYAI_FACILITATOR, celo: CELO_FACILITATOR } } : {}) },
    facilitator: BASE_CHALLENGE_FACILITATOR,
    facilitatorCdp: CDP_FACILITATOR,
    paymentHeader: "X-PAYMENT",
    howto:
      "GET this URL unpaid -> 402 challenge. Rail 1: pay accepts[0] amount (Base USDC eip155:8453 -> payTo) via " + (PAYAI_WINDOW ? "PayAI" : "CDP") + " facilitator (EIP-3009), retry with X-PAYMENT header. Rail 2: pay accepts[1] (Binance-Peg USDC eip155:56, 18 decimals, Permit2 -> payTo; approve Permit2 once with BNB gas) via the PayAI facilitator, retry with X-PAYMENT header." +
      (celoRequirements ? " Rail 3: pay accepts[2] (native USDC on Celo eip155:42220, 6 decimals, EIP-3009 -> payTo) via the Celo facilitator (api.x402.celo.org), retry with X-PAYMENT header." : ""),
    payment_safety: "No charge on error: payment settles only after a real answer from the store.",
    attribution: attributionEcho(req),
  };

  async function paymentRequired(error, extra = {}, ev = {}) {
    const body = { ...challenge, error, ...extra };
    // B1: slim base64 blob in the header; full terms stay in the JSON body.
    const slimB64 = Buffer.from(JSON.stringify(slimChallengeHeader(challenge))).toString("base64");
    res.setHeader("PAYMENT-REQUIRED", slimB64);
    const waValues = [`Payment ${slimB64}`];
    const tempoChallenge = await tempoChallengeFor({ path: "/api/x402-store-check", priceAtomic: "50000", method: "GET" }, req, process.env);
    if (tempoChallenge && tempoChallenge.value) {
      waValues.push(tempoChallenge.value);
      body.mpp = { scheme: "Payment", www_authenticate: tempoChallenge.value, network: "tempo:4217" };
    }
    res.setHeader("WWW-Authenticate", waValues);
    await record(402, { billed: ev.billed || "unpaid", payer: ev.payer });
    return res.status(402).json(body);
  }

  // Tempo (MPP) rail: DETECT the credential without charging (B6 17 Dec,
  // verify-then-settle). Settlement happens only after the backend answered.
  const tempoCred = hasTempoCredential(req);

  const paymentHeader = req.headers["payment-signature"] || req.headers["x-payment"] || "";
  if (!domainDefaulted && !domainValid) {
    await record(400, { billed: "error" });
    return res.status(400).json({ ok: false, error: "invalid_domain", charged: false, example: "/api/x402-store-check?domain=mudwtr.com", note: "no payment was taken" });
  }
  if (!paymentHeader && !tempoCred) return paymentRequired("Payment required");

  // Reject a bad domain before touching the payment, so nobody is charged for it.
  if (!domainValid) {
    await record(400, { billed: "error" });
    return res.status(400).json({ ok: false, error: "invalid_domain", charged: false, example: "/api/x402-store-check?domain=mudwtr.com", note: "no payment was taken" });
  }

  // Tempo (MPP) paid path (B6 verify-then-settle): query the backend FIRST and
  // settle the MPP credential only on a real answer. A backend failure never
  // charges - the credential is left unsettled and the agent can retry.
  if (tempoCred && !paymentHeader) {
    // QA P1-1: precheck the Tempo credential BEFORE loadChecks() and fail
    // closed (same semantics as servePaid): an invalid credential - or a rail
    // that cannot precheck - gets a 402 with zero upstream fetches.
    const tempoPre = await precheckTempoPayment({ path: "/api/x402-store-check", priceAtomic: "50000", method: "GET" }, req, process.env);
    if (!tempoPre || !tempoPre.ok) {
      await record(402, { billed: "tempo-invalid", payer: null });
      return paymentRequired((tempoPre && tempoPre.error) || "tempo_payment_invalid", tempoPre && tempoPre.detail ? { detail: tempoPre.detail } : {});
    }
    const { backend, backendStatus, health: agentic, backendAnswered } = await loadChecks(fetchImpl, domain, deps);
    const backendShaped = backend && typeof backend === "object" && Array.isArray(backend.questions);
    if (!backendShaped && !(agentic && agentic.reachable)) {
      await record(502, { billed: "tempo-unpaid", payer: null });
      return res.status(502).json({ error: "store_check_unavailable", charged: false, rail: "tempo:4217", note: "no payment was taken: settlement happens only after a successful response; please retry", backend_status: backendStatus || null });
    }
    if (!storeCheckWouldCharge(backend, agentic)) {
      await record(424, { billed: "tempo-unpaid", payer: null });
      return res.status(424).json({ ...unreachableBody(backend, domain), rail: "tempo:4217" });
    }
    const result = mergeStoreResult(domain, backend, agentic, { answered: backendAnswered });
    const tempoPaid = await verifyTempoPayment({ path: "/api/x402-store-check", priceAtomic: "50000", method: "GET" }, req, process.env);
    if (!tempoPaid || !tempoPaid.ok) {
      await record(402, { billed: "tempo-invalid", payer: null });
      return paymentRequired((tempoPaid && tempoPaid.error) || "tempo_payment_invalid");
    }
    const receiptB64 = tempoPaid.receipt ? Buffer.from(JSON.stringify(tempoPaid.receipt)).toString("base64") : null;
    if (receiptB64) res.setHeader("RECEIPT-PROOF", receiptB64);
    res.setHeader("X-TEMPO-SETTLED", "tempo:4217");
    await record(200, { billed: "tempo-paid", payer: tempoPaid.payer, amount: "0.05", network: "tempo:4217", tx_hash: null });
    const tempoBody = await attachPaidReceipt({
      req, res, env: process.env, fetch: fetchImpl,
      body: {
        ...result,
        ...(domainDefaulted ? { domain_defaulted: true, note: "no ?domain= given, checked the example store mudwtr.com" } : {}),
        x402: { paid: true, amount: "0.05", currency: "USDC", rail: "tempo:4217", service: "sipiteno store-check" },
      },
      endpoint: "/api/x402-store-check", rail: "mpp-tempo", network: "tempo:4217", billed: "tempo-paid",
      amountUsd: "0.05",
      txHash: (tempoPaid.receipt && (tempoPaid.receipt.tx || tempoPaid.receipt.transaction)) || null,
    });
    return res.status(200).json(tempoBody);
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

  // Bazaar indexing needs paymentPayload.resource and paymentPayload.extensions.bazaar
  // on verify/settle, but ONLY the server's own resource and bazaar metadata may
  // reach the facilitator. facilitatorPayload() below builds that allowlist;
  // buyer-supplied resource/extensions/discovery metadata is never forwarded.
  // (The signed authorization is untouched; these fields are not part of the signature.)

  // Rail selection (19 Dec): the buyer echoes the accepted requirements back
  // (payload.accepted.network per x402 v2). Verify/settle against THAT network's
  // entry: Base -> CDP facilitator, BSC -> PayAI facilitator (CDP lacks eip155:56).
  const payerAccepted = payload.accepted && typeof payload.accepted === "object" ? payload.accepted : null;
  const payerNetwork = String((payerAccepted && payerAccepted.network) || payload.network || BASE_CHAIN);
  const payRequirements = accepts.find((a) => a && a.network === payerNetwork) || requirements;

  // Allowlist: only the payment protocol fields needed to pay, plus the
  // server's own resource and bazaar discovery metadata (v2 only; v1 sends no
  // extensions). Buyer-supplied resource, description, mimeType, metadata,
  // bazaar, extensions and arbitrary top-level fields never reach a
  // facilitator; the signed inner payload is forwarded unchanged, and a
  // buyer-echoed `accepted` is replaced with the server's selected payment
  // requirements for the chosen rail.
  function facilitatorPayload(buyerPayload) {
    const v = Number(buyerPayload.x402Version || 2) === 1 ? 1 : 2;
    const out = { x402Version: v };
    if (typeof buyerPayload.scheme === "string" && buyerPayload.scheme) out.scheme = payRequirements.scheme;
    if (typeof buyerPayload.network === "string" && buyerPayload.network) out.network = ["base", "bsc", "celo"].includes(buyerPayload.network) && v === 1 ? buyerPayload.network : payRequirements.network;
    if (buyerPayload.payload && typeof buyerPayload.payload === "object") out.payload = sanitizeInnerPaymentPayload(buyerPayload.payload, innerSchemeForRequirements(payRequirements));
    if (v >= 2) {
      if (buyerPayload.accepted && typeof buyerPayload.accepted === "object") out.accepted = payRequirements;
      out.resource = resource;
      out.extensions = { bazaar };
    }
    return out;
  }
  let lastExtensionResponses = null;
  async function facilitator(endpoint, reqs = payRequirements) {
    if (endpoint === "settle" && typeof reservation !== "undefined") markReplaySettlementStarted(reservation);
    const railReqs = reqs;
    const isBscRail = railReqs.network === BSC_CHAIN;
    const isCeloRail = railReqs.network === CELO_CHAIN;
    const facUrl = isCeloRail ? CELO_FACILITATOR : isBscRail ? PAYAI_FACILITATOR : FACILITATOR;
    try {
      const headers = { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "sipiteno-x402/2.1" };
      if (isCeloRail) {
        headers["X-API-Key"] = String(env.X402_CELO_API_KEY || "");
      } else if (USE_CDP && !isBscRail) {
        const u = new URL(facUrl + "/" + endpoint);
        headers.Authorization = "Bearer " + cdpJwt(CDP_KEY_ID, CDP_KEY_SECRET, "POST", u.host, u.pathname);
      }
      const r = await fetchImpl(facUrl + "/" + endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          x402Version: Number(payload.x402Version || 2) === 1 ? 1 : 2,
          paymentPayload: facilitatorPayload(payload),
          paymentRequirements: railReqs,
        }),
        signal: AbortSignal.timeout(25000),
      });
      const ext = r.headers && r.headers.get ? r.headers.get("extension-responses") : null;
      if (ext) lastExtensionResponses = ext;
      const text = await r.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch { return { transportError: "facilitator_http_" + r.status, detail: text.slice(0, 400) }; }
      if (endpoint !== "settle") return parsed;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { transportError: "facilitator_http_" + r.status, detail: "malformed settlement response" };
      }
      // Record the actual HTTP status for settlement response classification.
      return { ...parsed, facilitatorHttpStatus: r.status };
    } catch (e) {
      return { transportError: "facilitator_unavailable", detail: String((e && e.message) || e).slice(0, 200) };
    }
  }

  // Reserve the signed payment before verify/settle on every facilitator rail.
  const reservation = await reserveReplaySlot({ payload, requirements: payRequirements, env, fetch: fetchImpl, verify: () => facilitator("verify", payRequirements), req });
  if (reservation.state === "unavailable") {
    await record(503, { billed: "replay_store_unavailable", payer: null });
    return sendReplayStoreUnavailable(res);
  }
  if (reservation.state === "rate_limited") {
    await record(429, { billed: "verify_rate_limited", payer: null });
    return sendVerifyRateLimited(res);
  }
  if (reservation.state === "already_used") {
    await record(503, { billed: "transaction_already_used", payer: null });
    return sendReplayAlreadyUsed(res);
  }
  if (reservation.state === "invalid_signature") {
    return paymentRequired("invalid_payment_signature", { detail: "local signature check failed" });
  }

  const verified = reservation.verified || await facilitator("verify", payRequirements);
  if (!verified.isValid) {
    await releaseReplaySlot(reservation, env, fetchImpl);
    return paymentRequired(verified.invalidReason || verified.transportError || "payment_verification_failed", {
      detail: verified.invalidMessage || verified.detail || undefined,
    });
  }

  // Run the check before settling. Settle only on a real result: if the backend fails, times out,
  // or could not reach the store's agent endpoint at all (every question "error"), return an error
  // and never call settle, so the signed payment is not used and the buyer is not charged.
  const { backend, backendStatus, health: agentic, backendAnswered } = await loadChecks(fetchImpl, domain, deps);
  const backendShaped = backend && typeof backend === "object" && Array.isArray(backend.questions);
  if (!backendShaped && !(agentic && agentic.reachable)) {
    await releaseReplaySlot(reservation, env, fetchImpl);
    await record(502, { billed: "paid", payer: verified.payer });
    return res.status(502).json({ error: "store_check_unavailable", charged: false, note: "no payment was taken; please retry", backend_status: backendStatus || null });
  }
  if (!storeCheckWouldCharge(backend, agentic)) {
    await releaseReplaySlot(reservation, env, fetchImpl);
    await record(424, { billed: "paid", payer: verified.payer });
    return res.status(424).json(unreachableBody(backend, domain));
  }
  const result = mergeStoreResult(domain, backend, agentic, { answered: backendAnswered });

  if (!(await beginReplaySettlement(reservation, env, fetchImpl))) return sendReplayStoreUnavailable(res);
  let settled = await facilitator("settle", payRequirements);
  if (settled.success !== true) {
    if (settleOutcomeUncertain(settled)) keepReservationForReconciliation(reservation, settled, settled.payer || verified.payer);
    else { reservation.definiteFailure = true; await releaseReplaySlot(reservation, env, fetchImpl); }
    // Settlement already started: a facilitator fault/timeout here means the
    // outcome is uncertain. Never invite a re-sign (single-use nonce would be
    // burned); report charged:"unknown" and let the buyer retry later.
    if (settleOutcomeUncertain(settled)) {
      await record(503, { billed: "facilitator_fault", payer: settled.payer || verified.payer });
      res.setHeader("Retry-After", "60");
      return res.status(503).json({
        x402Version: 2,
        error: "Facilitator unavailable",
        code: "facilitator_unavailable",
        charged: "unknown",
        retry_after: 60,
        note: "do not re-sign: your authorization was verified but settlement failed on our side; retry later or use another facilitator",
        ...(settlementTransaction(settled) ? { transaction: settlementTransaction(settled) } : {}),
        detail: settled.errorReason || settled.transportError || "payment_settlement_failed",
      });
    }
    return paymentRequired(settled.errorReason || settled.transportError || "payment_settlement_failed", {
      detail: settled.errorMessage || settled.detail || undefined,
    }, { billed: "paid", payer: settled.payer || verified.payer });
  }

  const proof = await verifyBaseSettlement({ settled, verified, payload, requirements: payRequirements, fetch: fetchImpl, env, startedAt: requestStartedAt, reservation });
  if (!proof.ok) {
    await recordSettlementProofFailure(() => record(503, { billed: "settlement_unverified", payer: verified.payer || null, network: payRequirements.network, tx_hash: settlementTransaction(settled) || null }), requestStartedAt);
    return sendSettlementProofError(res, proof, settled);
  }
  if (proof.state === "verified" && !settled.transaction) settled = { ...settled, transaction: settlementTransaction(settled) };

  const settledNetwork = settled.network || payRequirements.network || BASE_CHAIN;
  const receipt = Buffer.from(JSON.stringify({
    success: true,
    transaction: settled.transaction || null,
    network: settledNetwork,
    payer: settled.payer || verified.payer || null,
  })).toString("base64");
  res.setHeader("PAYMENT-RESPONSE", receipt);
  res.setHeader("X-PAYMENT-RESPONSE", receipt);
  if (lastExtensionResponses) res.setHeader("EXTENSION-RESPONSES", lastExtensionResponses);
  await record(200, { billed: "paid", payer: settled.payer || verified.payer, amount: "0.05", network: settledNetwork, tx_hash: settled.transaction || null });
  const paidBody = await attachPaidReceipt({
    req, res, env: process.env, fetch: fetchImpl,
    body: {
      ...result,
      ...(domainDefaulted ? { domain_defaulted: true, note: "no ?domain= given, checked the example store mudwtr.com" } : {}),
      x402: { paid: true, amount: "0.05", currency: "USDC", network: settledNetwork, service: "sipiteno store-check", transaction: settled.transaction || null },
    },
    endpoint: "/api/x402-store-check", network: settledNetwork, billed: "paid",
    amountUsd: "0.05", txHash: settled.transaction || null,
  });
  await markReplayDelivered(reservation, env, fetchImpl);
  return res.status(200).json(paidBody);
}
