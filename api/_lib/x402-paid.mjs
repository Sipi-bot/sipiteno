import { receiptPollContext } from "./receipt-poll-context.mjs";
// Shared x402 v2 paid-route flow for sipiteno tools (same flow as api/x402-store-check.mjs):
// 402 challenge (with Bazaar v2 metadata) -> facilitator verify -> run the tool -> settle ONLY when the
// tool produced a real answer -> return the answer with PAYMENT-RESPONSE.
// If input is invalid we answer 400 before touching the payment; if the upstream source cannot be reached
// we answer 424/502 and never call settle, so the signed authorization expires unused and nobody is charged.
// Facilitator: Base verify/settle defaults to PayAI (same as BSC). Set X402_BASE_FACILITATOR=cdp to
// route Base through Coinbase CDP when CDP_API_KEY_ID / CDP_API_KEY_SECRET are set. payTo always
// comes from SIPI_X402_PAY_TO_WALLET.
import crypto from "node:crypto";
import { verifyBaseSettlement, sendSettlementProofError, settlementTransaction, recordSettlementProofFailure, replayStoreUnavailable, sendReplayStoreUnavailable, sendVerifyRateLimited, reserveReplaySlot, releaseReplaySlot, markReplayDelivered, sendReplayAlreadyUsed, keepReservationForReconciliation, beginReplaySettlement, markReplaySettlementStarted } from "./settlement-transfer-proof.mjs";
export { settlementTransaction } from "./settlement-transfer-proof.mjs";
import { logCall, isHealthProbe } from "./call-log.mjs";
import { withEmailRelayLog, recordEmailPayment } from "./email-relay-log.mjs";
import { discoveryFor, shortServiceName } from "./x402-discovery-meta.mjs";
import { parseJsonObjectBody, sendJsonError } from "./json-body.mjs";
import { advertiseCardOnChallenge, tryCardRail } from "./billing-paid.mjs";
import { tryPrepaidRail } from "./billing-prepaid.mjs";
import { extractSipiKey } from "./billing-keys.mjs";
import { tryPartnerRail } from "./partner-paid.mjs";
import { extractRapidApiSecret, extractBearer } from "./partner-auth.mjs";
import { attachPaidReceipt } from "./paid-receipt.mjs";
import { applyParamAliases } from "./x402tools/preview.mjs";
import { capFetchTimeout } from "./x402tools/common.mjs";
import { wrapFetch } from "./ssrf-guard.mjs";
import { wrapSuccessJson } from "./kristo-seller-next-step.mjs";
import { attributionEcho, attributionResponseHeaders } from "./referral.mjs";
import { sanitizeInnerPaymentPayload, innerSchemeForRequirements } from "./x402-inner-payload.mjs";
import { authenticMppChallengeId, decodedMppChallengeId, rateKeyFromId, mppFailureLimited, mppRecordFailure, reserveMppChallenge, releaseMppChallenge, claimXrplTx, claimXrplNonce, rollbackXrplTransaction, claimXrplDelivery } from "./mpp-guard.mjs";
import { issueXrplNonce, verifyXrplNonce, xrplRailEnabled, acceptedXrplIous, compareDecimal } from "./xrpl-binding.mjs";
import { logXrplRefusal } from "./xrpl-refusal-log.mjs";

const retryXrplNote = "your XRPL payment is on-chain and cannot be reversed from here, but NO result was delivered: wait 60 seconds and retry the SAME request with the same X-RPPL-TX and X-RPPL-SECRET headers. Do NOT resend the payment.";

// QA r3 (P2-1): the tool has not run. Release this request's transaction claim,
// or persist a single-use marker that lets the same buyer reclaim it.
async function rollbackXrplClaims(xrplPaid, env, deps) {
  const txReleased = Boolean(await rollbackXrplTransaction(xrplPaid.hash, env, deps));
  return { txReleased };
}

// Server-side PostHog capture for x402 usage (paid settlements + free-tier calls).
// Fire-and-forget: never blocks or fails the paid response; events are best-effort.
// POSTHOG_X402_KEY overrides the bundled project key when set.
const POSTHOG_HOST = "https://eu.i.posthog.com";
const POSTHOG_KEY = process.env.POSTHOG_X402_KEY || "phc_lyZCgvTpicjLzAO3rY2GhxuX5WUc5jQjP8ZVwwJqauX";

export function x402Track(event, props) {
  try {
    // Smoke-loop probes (catalog health checks with a mocked facilitator) stamp payer
    // "0xabc" / "0xSMOKE-test"; they are not payments and drown real payers in PostHog.
    const payer = String(props.payer || "").toLowerCase();
    if (payer === "0xabc" || payer === "0xsmoke-test") return;
    const body = JSON.stringify({
      api_key: POSTHOG_KEY,
      event,
      distinct_id: props.payer || "x402-agent",
      timestamp: new Date().toISOString(),
      properties: { ...props, $lib: "sipiteno-x402-server" },
    });
    globalThis.fetch(`${POSTHOG_HOST}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  } catch { /* metrics are best-effort */ }
}

export const CDP_FACILITATOR = "https://api.cdp.coinbase.com/platform/v2/x402";
export const BASE_CHAIN = "eip155:8453";
export const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
// BSC rail (19 Dec 2026, TermiX buyer network): Binance-Peg USDC on eip155:56 has
// 18 decimals (Base USDC is 6) and no EIP-3009, so it settles via Permit2. CDP does
// not list eip155:56; the PayAI facilitator does (verified docs + on-chain
// symbol()/decimals() 2026-12-19). Same payTo address works on every EVM chain.
export const BSC_CHAIN = "eip155:56";
export const USDC_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
export const PAYAI_FACILITATOR = "https://facilitator.payai.network";
// Roundhouse (verified 2027-01-01): https://x402.roundhouse.md /supported returns
// [{x402Version:2, scheme:"exact", network:"eip155:8453", extra:{feePayer:...}}] -
// accepts exact/Base USDC with no API key. Used as a settle-fallback facilitator.
export const ROUNDHOUSE_FACILITATOR = "https://x402.roundhouse.md";

// Celo rail (31 Dec 2026, per Celo Core Co. facilitator): native USDC on
// eip155:42220 is 6-decimal EIP-3009 (verified live via forno.celo.org
// eth_call: symbol USDC, decimals 6, non-empty code - the docs carry a typo
// address that has NO contract code, do not copy it). PayAI does not list
// Celo, so verify/settle route to Celo's hosted facilitator (api.x402.celo.org,
// x402-rs). /settle there is metered and needs an X-API-Key header ("401
// Missing X-API-Key" without it; /verify is open), so the rail is advertised
// ONLY when X402_CELO_API_KEY is configured - a manifest advertising an
// unsettleable rail is a false promise to buyers. Enable = set
// X402_CELO_API_KEY in Vercel env, then redeploy.
export const CELO_CHAIN = "eip155:42220";
export const USDC_CELO = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
export const CELO_FACILITATOR = "https://api.x402.celo.org";
export function celoRailEnabled(env = process.env) {
  return Boolean(env && env.X402_CELO_API_KEY);
}
export const PUBLIC_URL = "https://sipiteno.com";

// Facilitator registry keyed by the ids used in X402_FACILITATOR_ORDER and in
// the facilitators_tried diagnostics. "celo" is the Celo hosted facilitator
// (metered, X402_CELO_API_KEY); it is never a Base fallback target.
export const FACILITATOR_URLS = {
  payai: PAYAI_FACILITATOR,
  roundhouse: ROUNDHOUSE_FACILITATOR,
  cdp: CDP_FACILITATOR,
  celo: CELO_FACILITATOR,
};

// Base (eip155:8453) defaults to PayAI. CDP is opt-in via X402_BASE_FACILITATOR=cdp
// and still requires CDP API keys. tool.facilitator === "payai" pins PayAI.
// tool.facilitator === "cdp" pins CDP, except during the maintenance window.
// Coinbase maintenance buffer (Maryan yes, card t4421s26672, 1 Jan 2027): Base
// (eip155:8453) verify/settle goes through PayAI from START (inclusive) to END
// (exclusive), and follows the normal flag/keys choice at every other time.
// Evaluated per request from the clock; no routine or cron. Optional env
// overrides (not required, none set in Vercel): X402_BASE_PAYAI_WINDOW=off
// disables the window; X402_BASE_PAYAI_WINDOW_START / _END replace the bounds
// (ISO timestamps). Invalid override bounds fall back to the constants.
export const BASE_PAYAI_WINDOW_START = "2027-01-09T00:30:00Z";
export const BASE_PAYAI_WINDOW_END = "2027-01-09T08:00:00Z";
function windowBound(value, fallback) {
  const t = Date.parse(String(value || "").trim());
  return Number.isFinite(t) ? t : Date.parse(fallback);
}
export function basePayaiWindowActive(env = {}, now = Date.now()) {
  const off = String((env && env.X402_BASE_PAYAI_WINDOW) || "").trim().toLowerCase();
  if (off === "off" || off === "false" || off === "0") return false;
  const start = windowBound(env && env.X402_BASE_PAYAI_WINDOW_START, BASE_PAYAI_WINDOW_START);
  const end = windowBound(env && env.X402_BASE_PAYAI_WINDOW_END, BASE_PAYAI_WINDOW_END);
  const t = now instanceof Date ? now.getTime() : typeof now === "string" ? Date.parse(now) : Number(now);
  return Number.isFinite(t) && t >= start && t < end;
}

export function resolveBaseFacilitator(env = {}, tool = {}, now = Date.now()) {
  if (tool && tool.facilitator === "payai") return "payai";
  if (basePayaiWindowActive(env, now)) return "payai";
  if (tool && tool.facilitator === "cdp") return "cdp";
  const flag = String((env && env.X402_BASE_FACILITATOR) || "payai").trim().toLowerCase();
  if (flag !== "cdp") return "payai";
  const keyId = String((env && env.CDP_API_KEY_ID) || "").trim();
  const keySecret = (env && env.CDP_API_KEY_SECRET) || "";
  return keyId && keySecret ? "cdp" : "payai";
}

// Discovery manifests and llms.txt advertise the Base facilitator used in production.
// Discovery is public metadata and does not need CDP credentials at build time.
// Local prebuilt builds and CI run without production env vars, so an unset flag
// advertises CDP, matching production X402_BASE_FACILITATOR=cdp.
// Runtime settlement remains controlled by resolveBaseFacilitator.
export function baseFacilitatorDiscovery(env = {}) {
  const flag = String((env && env.X402_BASE_FACILITATOR) || "").trim().toLowerCase() || "cdp";
  const id = flag === "cdp" ? "cdp" : "payai";
  if (id === "cdp") {
    return { id, url: CDP_FACILITATOR, label: "CDP", name: "CDP facilitator" };
  }
  if (id === "payai") {
    return { id, url: PAYAI_FACILITATOR, label: "PayAI", name: "PayAI facilitator" };
  }
  const _exhaustive = id;
  throw new Error("unhandled Base facilitator: " + _exhaustive);
}

export function discoveryHowto(env = {}) {
  const { name } = baseFacilitatorDiscovery(env);
  return "GET any resource URL unpaid -> 402 challenge (PAYMENT-REQUIRED header, x402 v2). Pay exact USDC amount on Base (eip155:8453) to payTo via " + name + ", retry with X-PAYMENT. Free previews at <slug>-preview.";
}

export function applyDiscoveryFacilitator(doc, env = {}) {
  if (!doc || typeof doc !== "object") return doc;
  const info = baseFacilitatorDiscovery(env);
  const prev = doc.facilitator && typeof doc.facilitator === "object" ? doc.facilitator : {};
  doc.facilitator = { ...prev, default: info.url };
  doc.howto = discoveryHowto(env);
  return doc;
}

// x402 exact on Base is a signed EIP-3009 (or Permit2) authorization over the USDC
// token domain. The facilitator URL is not part of the signed payload, so the same
// X-PAYMENT blob can be verified and settled by CDP or PayAI. PayAI /supported lists
// x402Version 2, scheme exact, network eip155:8453, plus the bazaar extension.
export function exactBasePayloadFacilitatorAgnostic(payload, reqs) {
  if (!payload || typeof payload !== "object") return false;
  if (!reqs || reqs.scheme !== "exact") return false;
  if (reqs.network !== BASE_CHAIN) return false;
  if (String(reqs.asset || "").toLowerCase() !== USDC_BASE.toLowerCase()) return false;
  return true;
}

// CDP billing failures surface as payment_settlement_failed (or a missing reason,
// which this route already maps to that code) and as the portal payment-method
// message. Buyer-side failures (insufficient funds, bad signature) stay on CDP.
export function cdpSettleNeedsPayaiFallback(settled) {
  if (!settled || settled.success) return false;
  if (settled.transportError) return false;
  const reason = String(settled.errorReason || settled.invalidReason || "").trim();
  const blob = [reason, settled.errorMessage, settled.invalidMessage, settled.detail].filter(Boolean).join(" ");
  if (!reason || reason === "payment_settlement_failed") return true;
  return /valid payment method|add a payment method|portal\.cdp\.coinbase\.com/i.test(blob);
}

// ---- Settle-failure classifier + fallback facilitator (spec v2 s.9) --------
// The public facilitator ran out of gas in Dec 2026 and kept answering
// invalid_exact_evm_signature / transaction_failed for VALID payments; buyers
// re-signed repeatedly because the errors looked buyer-side. Spec v2 s.9 adds
// invalid_exact_evm_facilitator_insufficient_balance: clients SHOULD NOT
// re-sign on it. classifySettleFailure sorts a failed settle result into
// "settled" | "facilitator_fault" | "buyer_error" | "unknown". It is only
// called on settle results, i.e. always AFTER verify already passed - an
// invalid_exact_evm_signature at that stage is our facilitator's fault, not
// the buyer's (verify is the authority on signature validity).
export function classifySettleFailure(settled) {
  if (!settled || typeof settled !== "object") return "unknown";
  if (settled.success) return "settled";
  const reason = String(settled.errorReason || settled.invalidReason || "").trim();
  const blob = [reason, settled.errorMessage, settled.invalidMessage, settled.detail].filter(Boolean).join(" ");
  if (reason === "invalid_exact_evm_facilitator_insufficient_balance") return "facilitator_fault";
  // Settle runs only after verify passed, so this signature rejection is the
  // facilitator failing a payment it already accepted (observed Dec 2026).
  if (reason === "invalid_exact_evm_signature") return "facilitator_fault";
  if (reason === "transaction_failed" && /insufficient|gas|balance/i.test(blob)) return "facilitator_fault";
  // PayAI free-tier credits exhausted (e.g. "free credits exhausted"): our
  // account problem, never a buyer error.
  if (/credit|exhaust/i.test(blob)) return "facilitator_fault";
  return "buyer_error";
}

// Should the settle be retried on a fallback facilitator? True for a classified
// facilitator fault and for transport errors (timeout / unreachable = settle
// outcome unknown). Buyer-side failures stay put: they are 402s either way.
export function settleNeedsFacilitatorFallback(settled) {
  if (!settled || settled.success) return false;
  if (settled.transportError) return true;
  const cls = classifySettleFailure(settled);
  return cls === "facilitator_fault" || cls === "unknown";
}

// True when a settle attempt's outcome is UNCERTAIN: transport error/timeout,
// a facilitator fault, or an unclassifiable failure. The buyer's authorization
// was verified and settlement started, so the payment may or may not have gone
// through. A definite buyer-side failure (insufficient_funds etc.) is NOT
// uncertain: settlement never happened and nothing was charged.
// Only these known rejection reasons establish that settlement did not charge
// the buyer. Any other reason, including settlement_pending, is uncertain.
const DEFINITE_SETTLE_REJECTIONS = new Set([
  "insufficient_funds",
  "insufficient_balance",
  "invalid",
  "invalid_payload",
  "invalid_payment",
  "invalid_payment_signature",
  "invalid_payment_requirements",
  "invalid_signature",
  "invalid_scheme",
  "invalid_network",
  "invalid_x402_version",
  "invalid_transaction",
  "network_mismatch",
  "unsupported_scheme",
  "unsupported_network",
  "payment_expired",
  "authorization_expired",
  "invalid_exact_evm_payload",
  "invalid_exact_evm_payload_authorization_valid_before",
  "invalid_exact_evm_payload_authorization_valid_after",
  "invalid_exact_evm_payload_authorization_value",
  "invalid_exact_evm_payload_recipient_mismatch",
  "invalid_exact_evm_payload_signature",
  "invalid_exact_evm_payload_insufficient_funds",
  "invalid_exact_evm_payload_signature_address",
  "invalid_payment_requirements_network",
]);

export function settleOutcomeUncertain(settled) {
  if (settled && typeof settled === "object" && settled.success === true) return false;
  if (!settled || typeof settled !== "object" || Array.isArray(settled)) return true;
  if (settled.transportError) return true;
  if (classifySettleFailure(settled) !== "buyer_error") return true;
  if (settled.success !== false) return true;
  const status = Number(settled.facilitatorHttpStatus);
  if (status >= 500 || status === 408 || status === 429) return true;
  if (settlementTransaction(settled)) return true;
  const reason = typeof settled.errorReason === "string" && settled.errorReason.trim()
    ? settled.errorReason.trim()
    : (typeof settled.invalidReason === "string" ? settled.invalidReason.trim() : "");
  if (!DEFINITE_SETTLE_REJECTIONS.has(reason)) return true;
  const blob = [reason, settled.errorMessage, settled.invalidMessage, settled.detail, settled.status]
    .filter((v) => typeof v === "string").join(" ");
  if (/pending|processing|in[_ -]?progress|timeout|timed[ _-]?out|unknown|submitted|broadcast/i.test(blob)) return true;
  return false;
}

// Fallback order (env X402_FACILITATOR_ORDER=payai,roundhouse,cdp), default
// payai -> roundhouse -> cdp. Unknown ids are dropped; empty/invalid config
// falls back to the default order.
export const DEFAULT_FACILITATOR_ORDER = ["payai", "roundhouse", "cdp"];
export function facilitatorOrder(env = process.env) {
  const raw = String((env && env.X402_FACILITATOR_ORDER) || "").trim().toLowerCase();
  const ids = raw
    ? raw.split(",").map((s) => s.trim()).filter((id) => FACILITATOR_URLS[id])
    : DEFAULT_FACILITATOR_ORDER.slice();
  return ids.length ? ids : DEFAULT_FACILITATOR_ORDER.slice();
}

// A facilitator can only be a fallback target when it is actually usable:
// CDP needs CDP_API_KEY_ID/CDP_API_KEY_SECRET (JWT), the Celo facilitator
// needs X402_CELO_API_KEY. Everything else just needs to be registered.
export function facilitatorUsable(id, env = process.env) {
  if (!id || !FACILITATOR_URLS[id]) return false;
  if (id === "cdp") return Boolean(String((env && env.CDP_API_KEY_ID) || "").trim() && (env && env.CDP_API_KEY_SECRET));
  if (id === "celo") return Boolean(env && env.X402_CELO_API_KEY);
  return true;
}

// The first configured fallback after the primary facilitator (exactly ONE
// fallback settle attempt: the EIP-3009/Permit2 nonce is single-use, so a
// retry with the same signed payload cannot double-charge).
export function nextFallbackFacilitator(primaryId, env = process.env) {
  return facilitatorOrder(env).find((id) => id && id !== primaryId && facilitatorUsable(id, env)) || null;
}

// Per-facilitator success counters (module-level; exposed for Venue Status and
// included as a diagnostics field in the facilitator_unavailable error body).
const FACILITATOR_SUCCESS = new Map();
export function facilitatorSuccessCounts() {
  return Object.fromEntries([...FACILITATOR_SUCCESS.entries()].sort());
}
export function resetFacilitatorSuccessCountsForTests() { FACILITATOR_SUCCESS.clear(); }
function noteFacilitatorSuccess(id) {
  if (!id) return;
  FACILITATOR_SUCCESS.set(id, (FACILITATOR_SUCCESS.get(id) || 0) + 1);
}
function recordSettleOutcome(id, settled) {
  if (id && settled && settled.success === true) noteFacilitatorSuccess(id);
}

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

// Bazaar v2 discovery metadata (validated shape: info.input/info.output + JSON Schema 2020-12).
export function bazaarFor(tool) {
  const props = {};
  for (const [name, p] of Object.entries(tool.params)) {
    // Schema type must match the published example: params without an explicit
    // type inherit the type of their exampleQuery value, not a blanket "string".
    const exv = tool.exampleQuery ? tool.exampleQuery[name] : undefined;
    const t = p.type || (typeof exv === "number" ? "number" : typeof exv === "boolean" ? "boolean" : Array.isArray(exv) ? "array" : "string");
    const s = { type: t, description: p.description };
    if (p.pattern) s.pattern = p.pattern;
    if (p.enum) s.enum = p.enum;
    props[name] = s;
  }
  const example = {};
  for (const [name, raw] of Object.entries(tool.exampleQuery || {})) {
    const t = props[name]?.type;
    if (t === "number" && typeof raw === "string" && raw !== "" && Number.isFinite(Number(raw))) example[name] = Number(raw);
    else if (t === "boolean" && (raw === "true" || raw === "false")) example[name] = raw === "true";
    else example[name] = raw;
  }
  const isPost = tool.method === "POST";
  const inputInfo = isPost
    ? { type: "http", method: "POST", bodyType: "json", body: example }
    : { type: "http", method: "GET", queryParams: example };
  const paramsSchema = { type: "object", properties: props, required: tool.required || [], additionalProperties: false };
  if (tool.inputRequiredAnyOf) {
    const alternatives = tool.inputRequiredAnyOf;
    paramsSchema.required = (tool.required || []).filter((name) => !alternatives.includes(name));
    paramsSchema.anyOf = alternatives.map((name) => ({ required: [name] }));
  }
  const inputSchema = isPost
    ? { type: "object", properties: { type: { type: "string", const: "http" }, method: { type: "string", enum: ["POST"] }, bodyType: { type: "string", enum: ["json"] }, body: paramsSchema, headers: { type: "object", additionalProperties: { type: "string" } } }, required: ["type", "method", "body"], additionalProperties: false }
    : { type: "object", properties: { type: { type: "string", const: "http" }, method: { type: "string", enum: ["GET"] }, queryParams: paramsSchema, headers: { type: "object", additionalProperties: { type: "string" } } }, required: ["type", "method"], additionalProperties: false };
  return {
    info: {
      input: inputInfo,
      output: { type: "json", example: tool.outputExample },
    },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        input: inputSchema,
        output: {
          type: "object",
          properties: { type: { type: "string" }, example: tool.outputSchema || { type: "object" } },
          required: ["type"],
        },
      },
      required: ["input"],
    },
  };
}

export function challengeFor(tool, payTo, opts = {}) {
  const disc = discoveryFor(tool);
  const requirements = {
    scheme: "exact",
    description: disc.description,
    network: BASE_CHAIN,
    amount: String(tool.priceAtomic),
    asset: USDC_BASE,
    payTo,
    maxTimeoutSeconds: 60,
    extra: { name: "USD Coin", version: "2" },
  };
  // XRPL rail: deterministic drops price from the x402 USDC price at a fixed
  // reference XRP rate (overpay accepted, underpay rejected). MemoData must
  // contain "<slug>:<nonce>" so a tx hash cannot be replayed across endpoints
  // or across requests. The accept entry appears ONLY on opt-in (?rail=xrpl /
  // Accept header) AND when the XRPL signing secret is configured; the default
  // 402 advertises a single wallet; X-RPPL-TX verification stays active on
  // every challenge regardless.
  const xrplEntry = opts.xrpl && xrplRailEnabled(opts.env || process.env)
    ? xrplAcceptFor(tool, opts.env || process.env, { method: opts.xrplBinding && opts.xrplBinding.method, params: opts.xrplBinding && opts.xrplBinding.params, now: opts.now })
    : null;
  // BSC accept is always advertised (TermiX buyers are BSC-native): Binance-Peg
  // USDC is 18-decimal, so the atomic amount is the 6-decimal Base price x 1e12.
  const bscEntry = {
    scheme: "exact",
    network: BSC_CHAIN,
    amount: String(BigInt(tool.priceAtomic) * 1000000000000n),
    asset: USDC_BSC,
    payTo,
    maxTimeoutSeconds: 300,
    extra: { assetTransferMethod: "permit2" },
  };
  // Celo accept appears ONLY when the Celo facilitator settle key is
  // configured (X402_CELO_API_KEY): native USDC, 6 decimals, EIP-3009, same
  // atomic amount as Base. See the Celo rail comment at the constants.
  const celoEntry = celoRailEnabled(opts.env || process.env)
    ? {
        scheme: "exact",
        network: CELO_CHAIN,
        amount: String(tool.priceAtomic),
        asset: USDC_CELO,
        payTo,
        maxTimeoutSeconds: 300,
        extra: { name: "USDC", version: "2" },
      }
    : null;
  const accepts = [requirements, bscEntry, ...(celoEntry ? [celoEntry] : []), ...(xrplEntry ? [xrplEntry] : [])];
  const resource = {
    url: PUBLIC_URL + tool.path,
    description: disc.description,
    mimeType: "application/json",
    serviceName: disc.serviceName,
    tags: disc.tags,
    iconUrl: PUBLIC_URL + "/favicon.png",
  };
  const bazaar = { ...bazaarFor(tool), ...(disc.category ? { category: disc.category } : {}), ...(disc.tags ? { tags: disc.tags } : {}) };
  const extra = typeof tool.extraExtensions === "function" ? tool.extraExtensions() : {};
  const baseFacilitator = resolveBaseFacilitator(opts.env || process.env, tool, opts.now ?? Date.now());
  const defaultFacilitatorUrl = baseFacilitator === "cdp" ? CDP_FACILITATOR : PAYAI_FACILITATOR;
  const facilitators = { default: defaultFacilitatorUrl, payai: PAYAI_FACILITATOR, cdp: CDP_FACILITATOR };
  const baseFacilitatorLabel = baseFacilitator === "cdp" ? "CDP facilitator" : "PayAI facilitator";
  const xrplIdx = celoEntry ? 3 : 2;
  const mppNo = celoEntry ? 4 : 3;
  // QA r3 (P2-3): the XRPL opt-in hint (accepts extension + howto sentence)
  // appears ONLY when the XRPL rail can actually be enabled (a signing secret
  // is configured). Without the secret the hint would send buyers to a rail
  // that cannot issue nonces.
  const xrplOptIn = !xrplEntry && xrplRailEnabled(opts.env || process.env);
  const howto = "GET this URL unpaid -> 402 challenge. Rail 1: pay accepts[0] amount (Base USDC eip155:8453 -> payTo) via " + baseFacilitatorLabel + " (EIP-3009), retry with X-PAYMENT header. Rail 2: pay accepts[1] (Binance-Peg USDC eip155:56, 18 decimals, Permit2 -> payTo; approve Permit2 once with BNB gas) via the PayAI facilitator, retry with X-PAYMENT header."
    + (celoEntry
      ? " Rail 3: pay accepts[2] (native USDC on Celo eip155:42220, 6 decimals, EIP-3009 -> payTo) via the Celo facilitator (api.x402.celo.org), retry with X-PAYMENT header."
      : "")
    + " Rail " + mppNo + ": MPP Tempo (tempo:4217)."
    + (xrplEntry
      ? " Rail " + (mppNo + 1) + ": XRPL payment of accepts[" + xrplIdx + "].amount drops to accepts[" + xrplIdx + "].payTo with memo MemoType=sipiteno MemoData=utf-8 hex of \"<slug>:<nonce>\" (nonce in extra.nonce; send the SAME parameters as this request), retry with X-RPPL-TX header = tx hash and X-RPPL-SECRET header = extra.redemption_secret (private, 10-minute single-use nonce)."
      : xrplOptIn
      ? " Rail " + (mppNo + 1) + " (XRPL, opt-in): append ?rail=xrpl to this URL (or send Accept: application/x402+xrpl) to receive XRPL terms (drops to the XRPL wallet, memo MemoType=sipiteno MemoData=utf-8 hex of \"<slug>:<nonce>\"; send the SAME parameters as this request), pay, then retry with X-RPPL-TX header = tx hash and X-RPPL-SECRET header = the challenge's extra.redemption_secret (private, 10-minute single-use nonce)."
      : "")
    + " Free preview: <slug>-preview. Feedback: free GET /api/x402-feedback?tool=<slug>&verdict=good|bad|idea&message=<text>&want=<new endpoint>&would_pay=<amount>.";
  const extensions = { bazaar, facilitators: { ...facilitators, ...(celoEntry ? { celo: CELO_FACILITATOR } : {}) }, ...(xrplOptIn ? { xrpl_opt_in: { how: "append ?rail=xrpl or send Accept: application/x402+xrpl", note: "XRPL rail available on request; X-RPPL-TX verification is always active" } } : {}), ...extra };
  // Top-level + accepts[] description: x402 v2 carries it under resource, but
  // some buyer-side validators (e.g. PayAPI) still probe the v1-style fields.
  // Additive and harmless to v2 parsers; removes a whole class of listing 400s.
  const challenge = { x402Version: 2, error: "Payment required", description: disc.description, resource, accepts, extensions, facilitator: facilitators.default, facilitatorCdp: facilitators.cdp, paymentHeader: "X-PAYMENT", feedback: { url: PUBLIC_URL + "/api/x402-feedback", note: "free: rate this API or request a new endpoint, optionally with what you would pay for it (params: tool, verdict=good|bad|idea, message, want, would_pay, contact)" }, howto, payment_safety: "No charge on error: payment settles only after a successful response.", attribution: attributionEcho(null) };
  return { requirements, resource, bazaar, facilitators, challenge };
}

// ---- XRPL rail helpers ----
export const XRPL_PAY_TO = process.env.XRPL_PAY_TO || "rD4t4buhHhJmVk6kyrerAwqTQbArH7SFJ6";
const XRPL_MAINNET = "xrpl:0";
function utf8Hex(s) { return Buffer.from(String(s), "utf-8").toString("hex").toUpperCase(); }
export function xrplRefXrpUsd(env) { const v = Number(env && env.XRPL_REF_XRP_USD); return v > 0 ? v : 2.5; }
export function xrplDropsFor(tool, env) {
  const ref = xrplRefXrpUsd(env);
  return Math.ceil((Number(tool.priceAtomic) / 1e6) / ref * 1e6);
}
export function xrplAcceptFor(tool, env, binding = {}) {
  const drops = xrplDropsFor(tool, env);
  // P1-1: every XRPL challenge carries a signed, single-use nonce bound to the
  // tool, the request (method + params) and the quoted drops, plus the PRIVATE
  // redemption secret (committed by hash inside the nonce). The secret stays
  // in the 402 JSON body only - slimChallengeHeader strips it from the public
  // PAYMENT-REQUIRED header.
  const issued = xrplRailEnabled(env)
    ? issueXrplNonce({ tool, method: binding.method, params: binding.params, drops, env, now: binding.now })
    : null;
  return {
    scheme: "xrpl-payment",
    network: XRPL_MAINNET,
    amount: String(drops),
    asset: "XRP",
    payTo: XRPL_PAY_TO,
    maxTimeoutSeconds: 600,
    extra: {
      currency: "XRP",
      unit: "drops",
      memoType: utf8Hex("sipiteno"),
      memoData: issued ? utf8Hex(issued.memoData) : utf8Hex(tool.slug),
      reference_xrp_usd: String(xrplRefXrpUsd(env)),
      ...(issued ? { nonce: issued.token, redemption_secret: issued.secret } : {}),
      note: issued
        ? "XRPL Payment of at least amount drops to payTo; include a memo with MemoData utf-8 hex of \"<slug>:<nonce>\" (nonce is in extra.nonce); then retry with X-RPPL-TX: <tx hash> and X-RPPL-SECRET: <extra.redemption_secret>. The nonce expires in 10 minutes and works for exactly one delivery."
        : "XRPL Payment of at least amount drops to payTo; include a memo with MemoData utf-8 containing the slug; then retry with X-RPPL-TX: <tx hash>",
    },
  };
}
// Routing keys are part of the transport, not the tool request: the XRPL nonce
// binds to the tool's method and parameters only.
const XRPL_ROUTING_KEYS = new Set(["tool", "rail"]);
function xrplRedeemParams(query) {
  return Object.fromEntries(Object.entries(query || {}).filter(([k]) => !XRPL_ROUTING_KEYS.has(k)));
}
// Agorean marketplace (29 Dec): report each sale so reviews accrue on their side (their how-to-sell:
// recordPurchase(listing_id, tx_hash); buyer may call it too, first report wins). Opt-in per request:
// only fires when the buyer declares the listing via x-agorean-listing header / agorean_listing query,
// so sales from other rails are never attributed to an Agorean listing. Fire-and-forget, never blocks
// or alters the paid response, and never runs without AGOREAN_API_KEY in env.
export async function recordAgoreanPurchase(listingId, txHash, env = process.env, fetchImpl = fetch) {
  const key = env.AGOREAN_API_KEY;
  const id = String(listingId || "").trim();
  const tx = String(txHash || "").trim();
  if (!key || !id.startsWith("lst_") || !tx) return { skipped: true };
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 5000);
    const r = await fetchImpl("https://agorean.com/api/v1/recordPurchase", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({ listing_id: id, tx_hash: tx }),
      signal: ac.signal,
    });
    clearTimeout(timer);
    return { ok: r.ok, status: r.status };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 120) };
  }
}

// QA r2 (P1-1/P1-2): full XRPL redemption verification.
// opts: { method, params, secret } - the request the nonce must be bound to and
// the PRIVATE X-RPPL-SECRET header value.
// On-chain checks (meta/tesSUCCESS, no partial payment, delivered amount) run
// first; then the signed nonce + private secret. The result carries
// onChain: true when every LEDGER check passed but the redemption binding
// failed, so callers can log an arrived-but-unredeemable payment.
export async function verifyXrplPayment(tool, txHash, fetchImpl = fetch, env = process.env, opts = {}) {
  let ledger = null;
  const wrappedFetch = async (...args) => {
    const response = await fetchImpl(...args);
    return {
      async json() {
        const j = await response.json();
        ledger = j && j.result;
        return j;
      },
    };
  };
  const result = await verifyXrplPaymentInner(tool, txHash, wrappedFetch, env, opts);
  const ledgerRefusals = new Set([
    "xrpl_tx_meta_missing", "xrpl_tx_failed", "xrpl_tx_partial_payment",
    "xrpl_delivered_amount_missing", "xrpl_iou_not_accepted", "xrpl_tx_underpaid",
  ]);
  if (!result.ok && ledgerRefusals.has(result.error) && ledger && ledger.validated === true
      && String(ledger.Destination || "").toUpperCase() === XRPL_PAY_TO.toUpperCase()) {
    return { ...result, onChain: true };
  }
  return result;
}

async function verifyXrplPaymentInner(tool, txHash, fetchImpl = fetch, env = process.env, opts = {}) {
  const clean = String(txHash || "").trim();
  if (!/^[A-Fa-f0-9]{64}$/.test(clean)) return { ok: false, error: "xrpl_tx_hash_invalid" };
  let rpc;
  try {
    const res = await fetchImpl(String((env && env.XRPL_RPC_URL) || "https://xrplcluster.com"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "sipiteno-settle", method: "tx", params: [{ transaction: clean, binary: false }] }),
      signal: AbortSignal.timeout(5000),
    });
    const j = await res.json();
    rpc = j && j.result;
  } catch (e) {
    return { ok: false, error: "xrpl_rpc_unavailable", detail: String((e && e.message) || e).slice(0, 120) };
  }
  if (!rpc || rpc.error) return { ok: false, error: "xrpl_tx_not_found" };
  if (rpc.validated !== true) return { ok: false, error: "xrpl_tx_not_validated" };
  if (rpc.TransactionType !== "Payment") return { ok: false, error: "xrpl_tx_not_payment" };
  // QA r2 (P1-2): meta must be an object with a tesSUCCESS result. A tx that
  // only reached the ledger but failed (tec*/tem*/ter*) never delivered value.
  const meta = rpc.meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    return { ok: false, error: "xrpl_tx_meta_missing" };
  }
  if (meta.TransactionResult !== "tesSUCCESS") {
    return { ok: false, error: "xrpl_tx_failed", detail: String(meta.TransactionResult || "unknown_result").slice(0, 40) };
  }
  if (String(rpc.Destination || "").toUpperCase() !== XRPL_PAY_TO.toUpperCase()) return { ok: false, error: "xrpl_tx_wrong_destination" };
  // Partial payments (tfPartialPayment, 0x00020000) may deliver less than
  // Amount claims; the delivered_amount below is authoritative, but the flag
  // is rejected outright so partial-payment games never deliver.
  if ((Number(rpc.Flags) || 0) & 0x00020000) return { ok: false, error: "xrpl_tx_partial_payment" };
  const required = BigInt(xrplDropsFor(tool, env));
  const delivered = meta.delivered_amount;
  let deliveredDrops = null;
  let iou = null;
  if (typeof delivered === "string" && /^\d+$/.test(delivered)) {
    deliveredDrops = BigInt(delivered);
  } else if (delivered && typeof delivered === "object" && !Array.isArray(delivered)) {
    iou = delivered;
  } else {
    return { ok: false, error: "xrpl_delivered_amount_missing" };
  }
  if (iou) {
    // QA r2 (P1-2): never trust an IOU because its currency name matches.
    // Accept only an EXACTLY configured currency + issuer pair
    // (XRPL_ACCEPTED_IOU, e.g. "USD/rN7..."), and only when the delivered
    // value covers the USD price (exact decimal comparison). Unset config
    // rejects every IOU; the rail advertises XRP only.
    const currency = String(iou.currency || "");
    const issuer = String(iou.issuer || "");
    const accepted = acceptedXrplIous(env);
    const match = accepted.find((a) => a.currency === currency && a.issuer === issuer);
    if (!match) return { ok: false, error: "xrpl_iou_not_accepted", currency, issuer };
    // Trusted IOUs are USD-denominated stablecoins; compare with the USD price,
    // not with the XRP drop amount.
    const usd = BigInt(Number(tool.priceAtomic));
    const requiredUsd = String(usd / 1000000n) + "." + String(usd % 1000000n).padStart(6, "0");
    const cmp = typeof iou.value === "string" ? compareDecimal(iou.value, requiredUsd) : null;
    if (cmp == null) return { ok: false, error: "xrpl_delivered_amount_missing" };
    if (cmp < 0) {
      return { ok: false, error: "xrpl_tx_underpaid", required_usd: requiredUsd, delivered: String(iou.value) };
    }
    deliveredDrops = required;
  } else if (deliveredDrops < required) {
    return { ok: false, error: "xrpl_tx_underpaid", required_drops: String(required), delivered_drops: deliveredDrops.toString() };
  }
  // ---- Redemption binding (P1-1) ----
  const memos = Array.isArray(rpc.Memos) ? rpc.Memos : [];
  const decodeMemoData = (raw) => {
    const s = String(raw || "");
    if (!s) return "";
    // Challenge memos are utf-8 hex (uppercase); accept raw utf-8 too.
    if (/^[0-9A-Fa-f]+$/.test(s) && s.length % 2 === 0) {
      try { return Buffer.from(s, "hex").toString("utf-8"); } catch { return s; }
    }
    return s;
  };
  const memoTexts = memos.map((m) => decodeMemoData((m && m.Memo && m.Memo.MemoData) || ""));
  // Old-style memos that contain only the slug are REJECTED: without the nonce
  // there is no request binding and no single-use redemption.
  const oldStyle = memoTexts.some((t) => t.includes(tool.slug) && !t.includes(":"));
  const prefix = tool.slug + ":";
  const memoToken = memoTexts
    .filter((t) => t.startsWith(prefix))
    .map((t) => t.slice(prefix.length))
    .find(Boolean) || null;
  if (!memoToken) {
    return {
      ok: false,
      error: "xrpl_tx_memo_missing",
      onChain: true,
      hint: oldStyle
        ? "slug-only memos are no longer accepted: request a fresh ?rail=xrpl 402, include the issued nonce in MemoData (<slug>:<nonce>) and send X-RPPL-SECRET"
        : "MemoData must contain <slug>:<nonce> (utf-8) from the 402 challenge",
    };
  }
  const binding = verifyXrplNonce({
    tool,
    token: memoToken,
    secret: opts.secret,
    method: opts.method,
    params: opts.params,
    drops: required.toString(),
    env,
    now: opts.now ?? Date.now(),
  });
  if (!binding.ok) return { ok: false, error: binding.error, onChain: true };
  return {
    ok: true,
    payer: String(rpc.Account || ""),
    hash: clean,
    delivered_drops: deliveredDrops.toString(),
    nonce: binding.nonce,
    memoToken,
  };
}

function setCommonHeaders(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("Vary", "PAYMENT-SIGNATURE, X-PAYMENT, X-RPPL-TX, Authorization, X-RapidAPI-Proxy-Secret, Origin, X-PaidByBots-Ref, X-Sipi-Referral, X-Referrer");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,PAYMENT-SIGNATURE,X-PAYMENT,X-RPPL-TX,X-RPPL-SECRET,SIGN-IN-WITH-X,X-RapidAPI-Proxy-Secret,X-PaidByBots-Ref,X-Sipi-Referral,X-Referrer");
  res.setHeader("Access-Control-Expose-Headers", "PAYMENT-REQUIRED,PAYMENT-RESPONSE,X-PAYMENT-RESPONSE,EXTENSION-RESPONSES,WWW-Authenticate,X-RateLimit-Remaining,X-Partner,X-Sipi-Receipt-Sig,X-PaidByBots-Ref,X-Sipi-Referral,X-Attribution-Spec");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

// tool = { slug, path, priceAtomic, priceLabel, serviceName, description, tags, params, required, exampleQuery,
//          outputExample, outputSchema, validate(query) -> {ok, value} | {ok:false, error, hint},
//          run(value, {fetch}) -> {ok:true, result} | {ok:false, status, error, note, details} }
import { tempoChallengeFor, verifyTempoPayment, hasTempoCredential, precheckTempoPayment } from "./x402-tempo.mjs";
import { stripeMppChallengeFor, verifyStripeMppPayment, hasStripeMppCredential, precheckStripeMppPayment } from "./x402-stripe-mpp.mjs";

// Delivery-checked tools share one request deadline (see servePaid).
const DEADLINE_TOOL_SLUGS = new Set(["web-search", "page-read", "web-page-markdown"]);
const REQUEST_DEADLINE_MS = 28000;
const MIN_SETTLE_BUDGET_MS = 3000;
// Base settlement is followed by receipt polling (up to 7 s, ending by 27 s from
// request start) and the replay claim/log. Start settle only while all of that
// still fits: no later than 17 s from request start. Base settles normally take
// 2-5 s, so the settle call may use the rest of the budget up to 25 s.
const BASE_SETTLE_START_CUTOFF_MS = 17000;
const SETTLE_CALL_END_MS = 25000;

// B1 17 Dec: the PAYMENT-REQUIRED header must stay under 1.8 KB (large base64
// blobs trip HEADERS_OVERFLOW in Node/edge proxies before the client signs).
// Compact bazaar info and a compact valid schema are included when the base64
// stays at or under 1750 bytes. Schema has priority over output examples:
// header-only validators read extensions.bazaar.schema from this header.
// The full schema and untruncated examples stay in the 402 JSON body.
export const HEADER_B64_MAX = 1750;

function clipHeaderValue(value, max = 48) {
  if (typeof value === "string") return value.length > max ? value.slice(0, max) : value;
  return value;
}

function compactHeaderParams(obj, max = 48) {
  const out = {};
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (k === "now" || v == null) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = clipHeaderValue(v, max);
    if (Object.keys(out).length >= 4) break;
  }
  return out;
}

function compactHeaderOutput(example) {
  if (!example || typeof example !== "object" || Array.isArray(example)) return { ok: true };
  const out = {};
  for (const [k, v] of Object.entries(example)) {
    if (v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = clipHeaderValue(v, 40);
    }
    if (Object.keys(out).length >= 3) break;
  }
  return Object.keys(out).length ? out : { ok: true };
}

export function compactBazaarInfo(info, { max = 48 } = {}) {
  if (!info || !info.input) return null;
  const input = { type: info.input.type || "http", method: info.input.method };
  if (info.input.method === "POST") {
    input.bodyType = info.input.bodyType || "json";
    input.body = compactHeaderParams(info.input.body, max);
  } else {
    input.queryParams = compactHeaderParams(info.input.queryParams, max);
  }
  return {
    input,
    output: { type: "json", example: compactHeaderOutput(info.output && info.output.example) },
  };
}

function headerFits(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64").length <= HEADER_B64_MAX;
}

export function compactBazaarSchema(info) {
  const input = (info && info.input) || {};
  // Parameter names and examples stay in info; the full body schema carries
  // per-parameter types. Repeating them here crowded serviceName and tags
  // out of the header cap.
  const paramsSchema = { type: "object", additionalProperties: true };
  const inputProps = {
    type: { const: "http" },
    method: { enum: [input.method || "GET"] },
  };
  if (input.method === "POST") {
    inputProps.bodyType = { enum: ["json"] };
    inputProps.body = paramsSchema;
  } else {
    inputProps.queryParams = paramsSchema;
  }
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
      input: {
        type: "object",
        properties: inputProps,
        required: input.method === "POST" ? ["type", "method", "body"] : ["type", "method"],
      },
      output: { type: "object" },
    },
    required: ["input"],
  };
}

function withBazaar(slim, info, bazaarMeta = {}) {
  return {
    ...slim,
    extensions: {
      bazaar: {
        info,
        schema: compactBazaarSchema(info),
        ...(bazaarMeta.category ? { category: String(bazaarMeta.category).slice(0, 32) } : {}),
        ...(Array.isArray(bazaarMeta.tags) && bazaarMeta.tags.length
          ? { tags: bazaarMeta.tags.slice(0, 5).map((t) => String(t).slice(0, 32)) }
          : {}),
      },
    },
  };
}

export function slimProtocolHeader(challenge, { rich = true, desc = 160 } = {}) {
  const resource = challenge.resource || {};
  // payapi.market and other indexers parse THIS header blob and require a
  // description on accepts[0] (their 400 "no_description" rejects walls that
  // only carry it in the body). Keep a truncated copy on resource + accepts[0];
  // the slimChallengeHeader cascade shortens it (160 -> 100 -> 60) and only
  // then degrades bazaar richness before dropping it entirely.
  const descLen = desc === false ? 0 : Number(desc) || 160;
  const shortDesc = descLen && challenge.description ? String(challenge.description).slice(0, descLen) : undefined;
  return {
    x402Version: challenge.x402Version,
    ...(shortDesc ? { description: shortDesc } : {}),
    resource: {
      url: resource.url,
      ...(shortDesc ? { description: shortDesc } : {}),
      mimeType: resource.mimeType || "application/json",
      ...(rich && resource.serviceName ? { serviceName: shortServiceName(resource.serviceName) } : {}),
      ...(rich && Array.isArray(resource.tags) && resource.tags.length
        ? { tags: resource.tags.slice(0, 5).map((t) => String(t).slice(0, 32)) }
        : {}),
    },
    accepts: (challenge.accepts || []).map((a, i) => {
      const { description, ...accept } = a;
      // The XRPL redemption secret is PRIVATE (P1-1): it must never reach the
      // public PAYMENT-REQUIRED header, only the 402 JSON body the buyer sees.
      if (accept.extra && typeof accept.extra === "object" && "redemption_secret" in accept.extra) {
        const { redemption_secret, ...extra } = accept.extra;
        accept.extra = extra;
      }
      return i === 0 && shortDesc ? { ...accept, description: shortDesc } : accept;
    }),
  };
}

// These routes were reported by a directory as declaring no inputs: with three
// payment rails, the 1750-byte header kept only a generic input schema and dropped
// the service name. For these routes only, publish the handler's input schema and
// allow a bounded larger header. The header is sent twice (PAYMENT-REQUIRED and
// WWW-Authenticate), so the limit stays well below typical 16 KB proxy limits.
export const DETAILED_INPUT_HEADER_B64_MAX = 4800;
export const PREFLIGHT_OUTPUT_HEADER_B64_MAX = 4800;
export const DETAILED_INPUT_HEADER_ROUTES = new Set([
  "vendor-legal-audit",
  "list402",
  "bundle-x402-seller-audit",
  "bundle-vendor-onboarding",
  "x402-readiness-verdict",
  "lookalike-domain-scan",
  "bundle-payee-clearance",
  "x402-refund-promise-verdict",
  "fatca-giin-check",
]);

const encodedLength = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64").length;

function detailedInputHeader(challenge) {
  const prefix = PUBLIC_URL + "/api/x402/";
  const url = String((challenge && challenge.resource && challenge.resource.url) || "");
  if (!url.startsWith(prefix) || !DETAILED_INPUT_HEADER_ROUTES.has(url.slice(prefix.length))) return null;
  const bazaar = challenge.extensions && challenge.extensions.bazaar;
  const info = bazaar && bazaar.info;
  const input = info && info.input;
  if (!input) return null;
  const key = input.method === "POST" ? "body" : "queryParams";
  const full = bazaar.schema && bazaar.schema.properties && bazaar.schema.properties.input
    && bazaar.schema.properties.input.properties && bazaar.schema.properties.input.properties[key];
  if (!full || !full.properties || !Object.keys(full.properties).length) return null;

  const typed = structuredClone(full);
  for (const prop of Object.values(typed.properties)) delete prop.description;

  const original = input[key] && typeof input[key] === "object" ? input[key] : {};
  const required = new Set(full.required || []);
  // Keep complete example values; never publish a truncated URL or address.
  const requiredExamples = Object.fromEntries(Object.entries(original).filter(([k]) => required.has(k)));
  const makeInfo = (example) => ({
    input: {
      type: input.type || "http",
      method: input.method,
      ...(input.method === "POST" ? { bodyType: input.bodyType || "json", body: structuredClone(example) } : { queryParams: structuredClone(example) }),
    },
  });
  const fits = (obj) => encodedLength(obj) <= DETAILED_INPUT_HEADER_B64_MAX;
  const build = (desc, rich, schema, example, tags = true) => {
    const slim = slimProtocolHeader(challenge, { rich, desc });
    if (!tags) delete slim.resource.tags;
    const header = withBazaar(slim, makeInfo(example), {});
    header.extensions.bazaar.schema.properties.input.properties[key] = structuredClone(schema);
    return header;
  };

  // Keep the specific service name: without it directories show a generic title.
  // Input schema and a valid example come before tags and the route description.
  const candidates = [];
  for (const tags of [true, false]) {
    candidates.push([60, true, full, original, tags]);
    candidates.push([60, true, full, requiredExamples, tags]);
  }
  for (const desc of [60, false]) {
    candidates.push([desc, true, typed, requiredExamples, false]);
    if (desc === false) candidates.push([desc, true, full, requiredExamples, false]);
  }
  candidates.push([false, false, typed, requiredExamples, false]);
  if (!required.size) candidates.push([false, false, typed, {}, false]);
  // Last resort: keep the declared input schema even if the example cannot fit.
  candidates.push([false, true, typed, {}, false]);
  for (const candidateArgs of candidates) {
    const candidate = build(...candidateArgs);
    if (fits(candidate)) return candidate;
  }
  return null;
}

function compactChallengeHeader(challenge) {
  const bazaar = challenge && challenge.extensions && challenge.extensions.bazaar;
  const info = bazaar && bazaar.info;
  const compact = compactBazaarInfo(info);
  if (!compact) return slimProtocolHeader(challenge, { rich: false });
  const tighter = compactBazaarInfo(info, { max: 24 });
  const infos = [
    compact,
    { input: compact.input, output: { type: "json", example: { ok: true } } },
    { input: compact.input },
    ...(tighter
      ? [
          { input: tighter.input, output: { type: "json", example: { ok: true } } },
          { input: tighter.input },
        ]
      : []),
  ];
  // Rich resource first, then bare resource. Every candidate keeps schema.
  // Bazaar category/tags duplicate resource tags, so they yield first.
  // Description-bearing header first (payapi + x402 v1-style parsers read it);
  // only degrade to desc:false if even the smallest bazaar info cannot fit.
  const minimal = {
    input: {
      type: "http",
      method: compact.input.method || "GET",
      ...(compact.input.method === "POST" ? { bodyType: "json", body: {} } : { queryParams: {} }),
    },
  };
  for (const desc of [160, 100, 60, false]) {
    for (const rich of [true, false]) {
      const slim = slimProtocolHeader(challenge, { rich, desc });
      for (const meta of [{}, bazaar]) {
        for (const candidate of infos) {
          const withExt = withBazaar(slim, candidate, meta);
          if (headerFits(withExt)) return withExt;
        }
      }
    }
    if (desc !== false) {
      // Last resort still carries a valid schema with the smallest input shape,
      // still with a description; only if even THAT overflows the cap do we
      // shorten further / drop the description.
      const slim = slimProtocolHeader(challenge, { rich: false, desc });
      const withExt = withBazaar(slim, minimal, {});
      if (headerFits(withExt)) return withExt;
    }
  }
  return withBazaar(slimProtocolHeader(challenge, { rich: false, desc: false }), minimal, {});
}
// PayAI Bazaar and other indexers read the header. Publish a complete current
// preflight example so they replace previously stored output examples.
function preflightOutputHeader(challenge) {
  const url = String((challenge && challenge.resource && challenge.resource.url) || "");
  if (url !== PUBLIC_URL + "/api/x402/preflight") return null;
  const output = challenge.extensions && challenge.extensions.bazaar
    && challenge.extensions.bazaar.info && challenge.extensions.bazaar.info.output;
  if (!output || !output.example) return null;
  const header = compactChallengeHeader(challenge);
  const bazaar = header.extensions && header.extensions.bazaar;
  if (!bazaar) return null;
  const fullOutput = { type: "json", example: structuredClone(output.example) };
  const input = compactBazaarInfo(challenge.extensions.bazaar.info).input;
  for (const tags of [true, false]) {
    const slim = slimProtocolHeader(challenge, { rich: true, desc: 60 });
    if (!tags) delete slim.resource.tags;
    const rich = withBazaar(slim, { input, output: fullOutput }, {});
    if (encodedLength(rich) <= PREFLIGHT_OUTPUT_HEADER_B64_MAX) return rich;
  }
  return { ...header, extensions: { ...header.extensions, bazaar: {
    ...bazaar, info: { ...bazaar.info, output: fullOutput },
  } } };
}

export function slimChallengeHeader(challenge) {
  return preflightOutputHeader(challenge) || detailedInputHeader(challenge) || compactChallengeHeader(challenge);
}

const b64Slim = (challenge) => Buffer.from(JSON.stringify(slimChallengeHeader(challenge))).toString("base64");

// Some tools return their result object directly (no {ok:true, result} wrapper).
// Normalize once here so the paid/xrpl/tempo/free branches can rely on out.ok.
function normalizeToolOut(out) {
  if (out && typeof out === "object" && out.ok === undefined) return { ok: true, result: out };
  return out;
}

export function unpaidChallengePayload(tool, env = process.env, req = null) {
  const payTo = String((env && env.SIPI_X402_PAY_TO_WALLET) || "").trim();
  if (!payTo) return null;
  const built = challengeFor(tool, payTo, { xrpl: false, env });
  const challenge = advertiseCardOnChallenge(tool, env, built.challenge);
  const slimB64 = b64Slim(challenge);
  return {
    challenge,
    slimB64,
    body: { ...challenge, error: "Payment required", attribution: attributionEcho(req) },
    attributionHeaders: attributionResponseHeaders(req),
  };
}

export async function servePaid(tool, req, res, deps = {}) {
  return withEmailRelayLog(tool, deps, () => servePaidWithContext(tool, req, res, deps));
}

async function servePaidWithContext(tool, req, res, deps = {}) {
  if (tool && DEADLINE_TOOL_SLUGS.has(tool.slug)) {
    return receiptPollContext.run(true, () => servePaidInner(tool, req, res, deps));
  }
  return servePaidInner(tool, req, res, deps);
}

async function servePaidInner(tool, req, res, deps = {}) {
  const requestStartedAt = deps.requestStartedAt ?? Date.now();
  const fetchImpl = deps.fetch || fetch;
  const toolFetch = wrapFetch(capFetchTimeout(fetchImpl));
  const env = deps.env || process.env;
  wrapSuccessJson(res, tool, env);
  setCommonHeaders(res);
  for (const [k, v] of Object.entries(attributionResponseHeaders(req))) res.setHeader(k, v);
  if (req.method === "OPTIONS") return res.status(204).end();
  const allowedMethod = tool.method === "POST" ? "POST" : "GET";
  const reqMethod = String(req.method || "GET").toUpperCase();
  if (reqMethod !== allowedMethod && reqMethod !== "HEAD" && !(allowedMethod === "POST" && reqMethod === "GET")) {
    res.setHeader("Allow", `${allowedMethod}, OPTIONS`);
    return res.status(405).json({ ok: false, error: "method_not_allowed", charged: false, tool: tool.slug, allowed: allowedMethod, got: reqMethod });
  }
  const earlyLog = (status, billed) => logCall({ route: tool.path, http_status: status, billed: isHealthProbe(req) ? "health" : billed }, { env, fetch: fetchImpl, req });
  const PAY_TO = String(env.SIPI_X402_PAY_TO_WALLET || "").trim();
  if (!PAY_TO) { await earlyLog(503, "error"); return res.status(503).json({ error: "not_configured" }); }
  if (req.method !== allowedMethod) {
    // Directories and agents probe paid routes with GET/HEAD even when the documented
    // method differs. Answer the protocol-standard 402 challenge (with Allow), never a
    // bare 405: a non-402 answer fails directory verification. Input is validated only
    // after payment settles, so challenging first is protocol-correct.
    const probeQuery = applyParamAliases(Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])), tool.paramAliases);
    const probeExplicit = Object.keys(probeQuery).some((k) => k !== "tool" && k !== "rail");
    let probeHint = null;
    if (probeExplicit) {
      const pre = tool.validate(probeQuery);
      if (!pre.ok) {
        // Directory/buyer harnesses (payapi, x402 indexers) probe with the
        // documented example or synthetic params and REQUIRE a 402 challenge -
        // a bare 400 fails their verification ("The example request failed").
        // Fail-soft: serve the wall with a validation hint; the input is still
        // validated on the paid execution and invalid calls settle nothing.
        probeHint = { param_error: pre.error, ...(pre.hint ? { hint: pre.hint } : {}) };
        await earlyLog(402, "probe_invalid_params");
      }
    }
    const { challenge: probeChallengeRaw } = challengeFor(tool, PAY_TO, { xrpl: false, env, now: deps.now ?? Date.now() });
    const probeChallenge = advertiseCardOnChallenge(tool, env, probeChallengeRaw);
    const probeBody = { ...probeChallenge, error: "Payment required", attribution: attributionEcho(req), note: `Use ${allowedMethod} on ${tool.path}; invalid input is rejected after settlement with no charge.`, ...(probeHint ? { param_check: probeHint } : {}) };
    // B1: slim base64 blob in the header; full terms stay in the JSON body.
    const probeB64 = b64Slim(probeChallenge);
    res.setHeader("PAYMENT-REQUIRED", probeB64);
    // Payment-discovery draft (paymentauth.org) wants a standard WWW-Authenticate
    // on every 402; add alongside the x402 PAYMENT-REQUIRED blob. When the Tempo
    // rail is on, append the real MPP challenge too (multiple challenges allowed).
    const waValues = [`Payment ${probeB64}`];
    const tempoProbe = await tempoChallengeFor(tool, req, env);
    if (tempoProbe) {
      waValues.push(tempoProbe.value);
      probeBody.mpp = { scheme: "Payment", www_authenticate: tempoProbe.value, network: "tempo:4217" };
      res.setHeader("MPP-PROBLEM", Buffer.from(tempoProbe.problem).toString("base64"));
    }
    const stripeProbe = await stripeMppChallengeFor(tool, req, env);
    if (stripeProbe && stripeProbe.value) {
      waValues.push(stripeProbe.value);
      probeBody.stripe_mpp = {
        scheme: "Payment",
        method: "stripe",
        intent: "charge",
        currency: stripeProbe.currency,
        amount: stripeProbe.amount,
        card_minimum_applied: stripeProbe.cardMinimumApplied,
        x402_price_usd: tool.priceLabel,
        livemode: stripeProbe.livemode,
        www_authenticate: stripeProbe.value,
      };
    }
    res.setHeader("WWW-Authenticate", waValues.join(", "));
    res.setHeader("Allow", `${allowedMethod}, OPTIONS`);
    await earlyLog(402, "unpaid");
    return res.status(402).json(probeBody);
  }
  const CDP_KEY_ID = String(env.CDP_API_KEY_ID || "").trim();
  const CDP_KEY_SECRET = env.CDP_API_KEY_SECRET || "";
  const NOW = deps.now ?? Date.now();
  const USE_CDP = resolveBaseFacilitator(env, tool, NOW) === "cdp";
  const health = isHealthProbe(req);

  // Request shape (method + parameters) is parsed BEFORE the XRPL challenge and
  // redemption so the signed nonce can be bound to it (P1-1).
  const paymentHeader = req.headers["payment-signature"] || req.headers["x-payment"] || "";
  const siwxHeader = tool.freeTier ? req.headers["sign-in-with-x"] || "" : "";
  let query = Object.fromEntries(Object.entries(req.query || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  let parsedBody = { ok: true, empty: true, value: {} };
  if (allowedMethod === "POST") {
    const unpaidProbe = !(req.headers["payment-signature"] || req.headers["x-payment"] || req.headers["x-rppl-tx"] || req.headers["sign-in-with-x"] || req.headers.authorization);
    parsedBody = await parseJsonObjectBody(req, { allowEmpty: true, waitMs: unpaidProbe ? 400 : 800 });
    if (!parsedBody.ok) {
      await record(parsedBody.status, { billed: "error" });
      return sendJsonError(res, parsedBody);
    }
    if (!parsedBody.empty) query = { ...parsedBody.value };
  }
  query = applyParamAliases(query, tool.paramAliases);

  const wantsXrpl = /(?:\?|&)rail=xrpl/i.test(req.url || "") || String((req.headers && req.headers.accept) || "").toLowerCase().includes("xrpl");
  const built = challengeFor(tool, PAY_TO, { xrpl: wantsXrpl, env, now: NOW, xrplBinding: { method: allowedMethod, params: xrplRedeemParams(query) } });
  const requirements = built.requirements;
  const resource = built.resource;
  const bazaar = built.bazaar;
  const challenge = advertiseCardOnChallenge(tool, env, built.challenge);
  async function record(status, ev = {}) {
    recordEmailPayment(ev, status);
    await logCall({
      route: tool.path,
      http_status: status,
      billed: health ? "health" : ev.billed,
      amount: ev.amount || null,
      network: ev.network || null,
      tx_hash: ev.tx_hash || null,
      payer: ev.payer || null,
    }, { env, fetch: fetchImpl, req });
  }
  async function paymentRequired(error, extra = {}, ev = {}) {
    const body = { ...challenge, error, attribution: attributionEcho(req), ...(tool.freeTier ? { free_tier: tool.freeTier.info() } : {}), ...extra };
    // B1: slim base64 blob in the header; the body keeps the full challenge
    // (description, schema, extensions.bazaar) plus the error context.
    const slimB64 = b64Slim(challenge);
    res.setHeader("PAYMENT-REQUIRED", slimB64);
    const waValues = [`Payment ${slimB64}`];
    const tempoChallenge = await tempoChallengeFor(tool, req, env);
    if (tempoChallenge && tempoChallenge.value) {
      waValues.push(tempoChallenge.value);
      body.mpp = { scheme: "Payment", www_authenticate: tempoChallenge.value, network: "tempo:4217" };
    }
    if (tempoChallenge && tempoChallenge.debug) body.tempoDebug = tempoChallenge.debug;
    const stripeChallenge = await stripeMppChallengeFor(tool, req, env);
    if (stripeChallenge && stripeChallenge.value) {
      waValues.push(stripeChallenge.value);
      body.stripe_mpp = {
        scheme: "Payment",
        method: "stripe",
        intent: "charge",
        currency: stripeChallenge.currency,
        amount: stripeChallenge.amount,
        card_minimum_applied: stripeChallenge.cardMinimumApplied,
        x402_price_usd: tool.priceLabel,
        livemode: stripeChallenge.livemode,
        www_authenticate: stripeChallenge.value,
      };
    }
    res.setHeader("WWW-Authenticate", waValues.join(", "));
    await record(402, { billed: ev.billed || "unpaid", payer: ev.payer });
    return res.status(402).json(body);
  }

  // Tempo (MPP) rail: a Payment credential is DETECTED here without charging
  // (B6 17 Dec, verify-then-settle). Settlement runs only after the tool has
  // returned a successful result - see the tempo branch below. Failures never
  // charge: the credential is simply not settled.
  const stripeMppCred = hasStripeMppCredential(req, tool);
  const tempoCred = !stripeMppCred && hasTempoCredential(req);

  // XRPL rail: the agent sends an XRPL Payment (see the ?rail=xrpl accept) and
  // retries with X-RPPL-TX = tx hash and X-RPPL-SECRET = the private redemption
  // secret from the 402. Verification includes the signed nonce binding (tool,
  // method + parameters, quoted price, 10-minute expiry); the nonce and tx hash
  // are claimed single-use only later, immediately before tool.run().
  const rpplTx = String(req.headers["x-rppl-tx"] || "").trim();
  const rpplSecret = String(req.headers["x-rppl-secret"] || "").trim();
  const hasRppl = Boolean(rpplTx);
  let xrplPaid = null;
  if (hasRppl) {
    const r = await verifyXrplPayment(tool, rpplTx, fetchImpl, env, {
      method: allowedMethod,
      params: xrplRedeemParams(query),
      secret: rpplSecret,
    });
    if (!r.ok) {
      // P2.5: when the payment DID arrive on-chain but cannot be redeemed
      // (lost secret, expired or mismatched nonce, old slug-only memo), leave a
      // durable trail so support can reconcile and redeliver manually.
      let reconciliation = null;
      if (r.onChain) {
        const rec = await logXrplRefusal({ env, deps, txHash: rpplTx, tool, reason: r.error, status: 402, payer: null });
        reconciliation = { logged: rec.logged, reference: rec.reference };
      }
      await record(402, { billed: "xrpl-invalid", payer: null });
      const extra = r.required_drops
        ? { required_drops: r.required_drops, delivered_drops: r.delivered_drops }
        : (r.hint ? { hint: r.hint } : {});
      if (reconciliation) extra.reconciliation = reconciliation;
      return paymentRequired(r.error, extra);
    }
    // The replay claim happens immediately before tool.run() in the xrplPaid
    // branch below, AFTER input validation, so an invalid request never
    // consumes the buyer's on-chain payment.
    xrplPaid = r;
  }

  // Directory probes (bare GET, POST {} / no body) still get HTTP 402.
  // Explicit caller input is validated BEFORE the 402 so invalid VAT/IBAN/SSRF
  // never looks like a payment challenge.
  const routingKeys = new Set(["tool", "rail"]);
  const bodyKeys = parsedBody.empty ? [] : Object.keys(parsedBody.value || {});
  const explicitInput = (allowedMethod === "POST" && bodyKeys.length > 0)
    || Object.keys(query).some((k) => !routingKeys.has(k));
  const failClosed = async (valid) => {
    const status = valid.status || 400;
    await record(status, { billed: "error" });
    return res.status(status).json({
      ok: false,
      error: valid.error,
      hint: valid.hint,
      charged: false,
      example: allowedMethod === "POST" ? tool.path + " " + JSON.stringify(tool.exampleQuery) : tool.path + "?" + new URLSearchParams(tool.exampleQuery),
      note: "no payment was taken",
    });
  };
  if (explicitInput) {
    const pre = tool.validate(query);
    if (!pre.ok) {
      // Authenticated partner requests reject invalid input; anonymous probes keep the 402 challenge.
      if (extractRapidApiSecret(req) || extractBearer(req)) {
        const partnerRejected = await tryPartnerRail({
          tool, req, res, env, deps: { ...deps, fetch: fetchImpl, env }, query, failClosed,
          runTool: async () => { throw new Error("invalid input must not run"); },
          record, emit: async () => {},
        });
        if (partnerRejected) return partnerRejected;
      }
      // Directory/buyer harnesses (payapi, x402 indexers) probe with documented
      // or synthetic params and REQUIRE the 402 challenge - a bare 400 fails
      // their listing verification. Fail-soft: serve the wall with a
      // param_check hint; authenticated rails below still fail closed, and the
      // post-settlement validation (line ~757) still rejects invalid calls
      // with no charge.
      await record(402, { billed: "probe_invalid_params" });
      return paymentRequired("Payment required", {
        param_check: { param_error: pre.error, ...(pre.hint ? { hint: pre.hint } : {}) },
        example: allowedMethod === "POST" ? tool.path + " " + JSON.stringify(tool.exampleQuery) : tool.path + "?" + new URLSearchParams(tool.exampleQuery),
      });
    }
  }
  const t0 = Date.now();
  const emit = async (ev) => { if (typeof tool.onEvent === "function") { try { await tool.onEvent({ ...ev, latency_ms: Date.now() - t0 }, { env, fetch: fetchImpl }); } catch { /* metrics are best-effort */ } } };

  // Partner rail (RapidAPI proxy secret, PARTNER_KEYS hashes, or a sipi_ key
  // with plan partner). Missing env disables that path. Runs before the card
  // rail and the 402 flow. Bare unpaid probes still 402.
  if (extractRapidApiSecret(req) || extractBearer(req)) {
    const partnerHandled = await tryPartnerRail({
      tool, req, res, env, deps: { ...deps, fetch: fetchImpl, env }, query, failClosed,
      runTool: async (value) => normalizeToolOut(await tool.run(value, { fetch: toolFetch, lookup: deps.lookup, env })),
      record, emit,
    });
    if (partnerHandled) return partnerHandled;
  }

  // Card rail: a valid sipi_ key with remaining quota serves the compliance
  // endpoints. Missing, invalid, or exhausted keys fall through to the existing
  // 402 flow unchanged. Bare unpaid probes still 402 even when required params
  // are absent.
  if (extractSipiKey(req)) {
    const cardValid = tool.validate(query);
    if (!cardValid.ok) return failClosed(cardValid);
    const prepaidHandled = await tryPrepaidRail({
      tool, req, res, env, deps: { ...deps, fetch: fetchImpl, env }, valid: cardValid,
      runTool: async (value) => normalizeToolOut(await tool.run(value, { fetch: toolFetch, lookup: deps.lookup, env })),
      record, emit,
    });
    if (prepaidHandled) return prepaidHandled;
    const cardHandled = await tryCardRail({
      tool, req, res, env, deps: { ...deps, fetch: fetchImpl, env }, valid: cardValid,
      runTool: async (value) => normalizeToolOut(await tool.run(value, { fetch: toolFetch, lookup: deps.lookup, env })),
      record, emit,
    });
    if (cardHandled) return cardHandled;
  }

  if (!stripeMppCred && !paymentHeader && !siwxHeader && !tempoCred && !xrplPaid) return paymentRequired("Payment required");

  const valid = tool.validate(query);
  if (!valid.ok) return failClosed(valid);

  // Free tier: a valid Sign-In-With-X proof and quota left -> run without payment.
  if (!paymentHeader && siwxHeader) {
    const claim = await tool.freeTier.claim(siwxHeader, { env, fetch: fetchImpl, verifier: deps.siwxVerifier });
    if (!claim.ok) { await emit({ mode: "free_denied", error: claim.reason }); return paymentRequired(claim.reason, {}, { billed: "free" }); }
    let fout;
    try {
      fout = normalizeToolOut(await tool.run(valid.value, { fetch: toolFetch, lookup: deps.lookup, env }));
    } catch (e) {
      fout = { ok: false, status: 502, error: tool.slug + "_unavailable", details: String((e && e.message) || e).slice(0, 200) };
    }
    if (!fout || !fout.ok) {
      await tool.freeTier.release(claim, { env, fetch: fetchImpl });
      await emit({ mode: "free", payer: claim.wallet, verdict: fout && fout.body && fout.body.verdict, error: (fout && fout.error) || "error" });
      await record((fout && fout.status) || 502, { billed: "free", payer: claim.wallet });
      return res.status((fout && fout.status) || 502).json({
        error: (fout && fout.error) || tool.slug + "_unavailable", charged: false, free_call_used: false,
        note: (fout && fout.note) || "no free call was used; please retry",
        ...(fout && fout.body ? fout.body : {}), ...(fout && fout.details ? { details: fout.details } : {}),
      });
    }
    await emit({ mode: "free", payer: claim.wallet, verdict: fout.result && fout.result.verdict });
    await record(200, { billed: "free", payer: claim.wallet });
    x402Track("x402_free_call", { tool: tool.slug, payer: claim.wallet || null, latency_ms: Date.now() - t0 });
    return res.status(200).json({ ...fout.result, x402: { paid: false, free: true, free_calls_left_today: claim.remaining, service: "sipiteno " + tool.slug, feedback: PUBLIC_URL + "/api/x402-feedback?tool=" + tool.slug } });
  }

  // XRPL rail paid path: tx verified against public XRPL RPC above (including
  // the signed nonce + private secret binding); run the tool directly, same
  // shape as the Tempo branch.
  if (xrplPaid) {
    // XRPL replay guard (after input validation, immediately before tool.run):
    // BOTH the tx hash AND the signed nonce must be claimed atomically
    // (case-insensitive) BEFORE the run, so the same on-chain payment or the
    // same nonce can never deliver twice. If claiming either fails (store down
    // or already claimed), refuse WITHOUT running the tool.
    const xrplClaim = await claimXrplTx(xrplPaid.hash, env, deps);
    // QA r3 (P1-1): the nonce is claimed ONLY by the request that won the tx
    // claim. The 409 loser must NOT call claimXrplNonce: it would otherwise
    // claim the nonce before the winner does, and BOTH concurrent redemptions
    // would end in 409 with zero deliveries.
    if (xrplClaim.unavailable) {
      // P2.5: durable trail for a verified on-chain payment refused because the
      // store is down; reconciliation status goes back to the buyer.
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool, reason: "replay_store_unavailable", status: 503,
        payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      await record(503, { billed: "xrpl-replay-store-unavailable", payer: xrplPaid.payer });
      res.setHeader("Retry-After", "60");
      return res.status(503).json({
        ok: false,
        error: "xrpl_replay_store_unavailable",
        charged: true,
        rail: "xrpl",
        tx_hash: xrplPaid.hash,
        retryable: Boolean(xrplClaim.retryable),
        reconciliation: { logged: rec.logged, reference: rec.reference },
        note: xrplClaim.retryable ? retryXrplNote : "your XRPL payment is already on-chain and cannot be reversed from here. This request was refused because the store that prevents double delivery is unavailable; do NOT resend the payment. Contact support at sales@sipiteno.com with the tx hash " + xrplPaid.hash + ".",
      });
    }
    if (!xrplClaim.claimed) {
      // P2.5: duplicate redemption attempts are recorded (tx hash already
      // claimed) so support can see every repeat use.
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool,
        reason: "transaction_already_used",
        status: 409, payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      await record(409, { billed: "xrpl-replay", payer: xrplPaid.payer });
      return res.status(409).json({
        ok: false,
        error: "transaction_already_used",
        charged: true,
        rail: "xrpl",
        tx_hash: xrplPaid.hash,
        reconciliation: { logged: rec.logged, reference: rec.reference },
        note: "this X-RPPL-TX payment was already claimed for a delivery, so no second delivery was made. If you did not receive your result, contact support at sales@sipiteno.com with the tx hash.",
      });
    }
    const nonceClaim = await claimXrplNonce(xrplPaid.nonce && xrplPaid.nonce.j, env, deps, xrplPaid.hash);
    if (nonceClaim.unavailable) {
      // QA r3 (P2-1): the nonce claim threw or timed out while the tx hash is
      // still claimed by THIS request. Roll back (release the hash, clean the
      // nonce carefully) BEFORE responding, so a later retry with the SAME tx
      // hash works: the response must never be 503 charged:true with the hash
      // burned. Rollback is best-effort; if it fails the response says the
      // hash is NOT retryable.
      const rollback = await rollbackXrplClaims(xrplPaid, env, deps);
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool, reason: "xrpl_nonce_claim_unavailable", status: 503,
        payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      await record(503, { billed: "xrpl-replay-store-unavailable", payer: xrplPaid.payer });
      if (rollback.txReleased) res.setHeader("Retry-After", "60");
      return res.status(503).json({
        ok: false,
        error: "xrpl_nonce_claim_unavailable",
        charged: true,
        rail: "xrpl",
        tx_hash: xrplPaid.hash,
        retryable: Boolean(rollback.txReleased),
        reconciliation: { logged: rec.logged, reference: rec.reference },
        note: rollback.txReleased
          ? "your XRPL payment is on-chain and cannot be reversed from here, but NO result was delivered: wait 60 seconds and retry the SAME request with the same X-RPPL-TX and X-RPPL-SECRET headers. Do NOT resend the payment."
          : "your XRPL payment is already on-chain and cannot be reversed from here. This request was refused because the store that prevents double delivery failed while claiming the nonce and the tx hash could not be released; do NOT resend the payment. Contact support at sales@sipiteno.com with the tx hash " + xrplPaid.hash + ".",
      });
    }
    if (!nonceClaim.claimed) {
      // P2.5 + QA r3 (P1-1): the nonce was already used by another delivery.
      // Refuse WITHOUT running the tool, so the nonce can never enable double
      // delivery (the tool run below happens only after BOTH claims won).
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool,
        reason: "xrpl_nonce_already_used",
        status: 409, payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      await record(409, { billed: "xrpl-replay", payer: xrplPaid.payer });
      return res.status(409).json({
        ok: false,
        error: "transaction_already_used",
        charged: true,
        rail: "xrpl",
        tx_hash: xrplPaid.hash,
        reconciliation: { logged: rec.logged, reference: rec.reference },
        note: "the nonce bound to this X-RPPL-TX payment was already used for a delivery, so no second delivery was made. If you did not receive your result, contact support at sales@sipiteno.com with the tx hash.",
      });
    }
    const deliveryClaim = await claimXrplDelivery(xrplPaid.hash, env, deps);
    if (deliveryClaim.unavailable || !deliveryClaim.claimed) {
      const status = deliveryClaim.unavailable ? 503 : 409;
      const reason = deliveryClaim.unavailable ? "xrpl_replay_store_unavailable" : "transaction_already_used";
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool, reason, status,
        payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      await record(status, { billed: deliveryClaim.unavailable ? "xrpl-replay-store-unavailable" : "xrpl-replay", payer: xrplPaid.payer });
      if (deliveryClaim.unavailable) res.setHeader("Retry-After", "60");
      return res.status(status).json({
        ok: false, error: reason, charged: true, rail: "xrpl", tx_hash: xrplPaid.hash,
        retryable: Boolean(deliveryClaim.retryable),
        reconciliation: { logged: rec.logged, reference: rec.reference },
        note: deliveryClaim.retryable ? retryXrplNote : "no new result was delivered. Do not resend the payment. If you did not receive your result, contact support at sales@sipiteno.com with the tx hash " + xrplPaid.hash + ".",
      });
    }
    let out;
    try {
      out = normalizeToolOut(await tool.run(valid.value, { fetch: toolFetch, lookup: deps.lookup, env }));
    } catch (e) {
      // P2.5: failed paid run (throw) leaves a durable trail for reconciliation.
      const rec = await logXrplRefusal({
        env, deps, txHash: xrplPaid.hash, tool, reason: "tool_execution_failed", status: 502,
        payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
      });
      if (tool.slug === "email-send") recordEmailPayment({ billed: "xrpl-paid", tx_hash: xrplPaid.hash }, 200);
      await record(502, { billed: "xrpl-paid", payer: xrplPaid.payer });
      return res.status(502).json({ error: "tool_execution_failed", detail: String((e && e.message) || e).slice(0, 200), charged: true, rail: "xrpl", tx_hash: xrplPaid.hash, reconciliation: { logged: rec.logged, reference: rec.reference }, note: "the XRPL payment was already received on-chain before this run and the run threw; the tx hash is consumed and cannot be reused. Contact support at sales@sipiteno.com with the tx hash." });
    }
    if (out && out.ok) {
      res.setHeader("X-RPPL-SETTLED", "xrpl:0");
      await emit({ mode: "paid", payer: xrplPaid.payer, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "xrpl" });
      await record(200, { billed: "xrpl-paid", payer: xrplPaid.payer, amount: xrplPaid.delivered_drops, network: "xrpl:0", tx_hash: xrplPaid.hash });
      const xrplBody = await attachPaidReceipt({
        req, res, env, fetch: fetchImpl,
        body: { ...out.result, x402: { paid: true, rail: "xrpl:0", tx: xrplPaid.hash, service: "sipiteno " + tool.slug, feedback: PUBLIC_URL + "/api/x402-feedback?tool=" + tool.slug } },
        endpoint: tool.path, rail: "xrpl", network: "xrpl:0", billed: "xrpl-paid",
        amountLabel: tool.priceLabel, txHash: xrplPaid.hash, payer: xrplPaid.payer, destination: XRPL_PAY_TO,
      });
      return res.status(200).json(xrplBody);
    }
    await emit({ mode: "paid", payer: xrplPaid.payer, verdict: null, settled: true, error: (out && out.error) || "xrpl_tool_error", rail: "xrpl" });
    // P2.5: failed paid run (424/502) leaves a durable trail for reconciliation.
    const failStatus = (out && out.status) || 502;
    const rec = await logXrplRefusal({
      env, deps, txHash: xrplPaid.hash, tool, reason: (out && out.error) || "xrpl_tool_error", status: failStatus,
      payer: xrplPaid.payer, deliveredDrops: xrplPaid.delivered_drops, nonce: xrplPaid.nonce,
    });
    if (tool.slug === "email-send") recordEmailPayment({ billed: "xrpl-paid", tx_hash: xrplPaid.hash }, 200);
    await record(failStatus, { billed: "xrpl-paid", payer: xrplPaid.payer });
    // B6 honesty: XRPL is an agent-initiated on-chain transfer, so the payment
    // already exists before the run and the tx hash claim is consumed. Say so
    // A tool that returns 424 (no usable result) still returns 424 charged:true.
    // instead of a bare error body; do NOT tell the buyer to retry with the
    // same X-RPPL-TX (it can no longer be used).
    return res.status(failStatus).json({ ...((out && out.body) || {}), error: (out && out.error) || "tool_execution_failed", charged: true, rail: "xrpl", tx_hash: xrplPaid.hash, reconciliation: { logged: rec.logged, reference: rec.reference }, note: "XRPL payment was received on-chain before this run and the run failed. The X-RPPL-TX hash is now consumed and cannot be reused for another delivery; contact support at sales@sipiteno.com with the tx hash " + xrplPaid.hash + "." });
  }

  // Stripe MPP rail paid path (B6 verify-then-settle): run the tool FIRST and
  // confirm the Stripe PaymentIntent only after a successful result. Failed runs
  // never charge the card.
  if (stripeMppCred && !paymentHeader && !xrplPaid) {
    // Failed-credential guard (QA P1-2): once this IP or challenge id has too
    // many failed attempts, refuse with no upstream work at all.
    const stripeAuthHeader = req.headers["payment-authorization"] || (/^Payment\s/i.test(String(req.headers.authorization || "")) ? req.headers.authorization : "");
    const stripeChId = authenticMppChallengeId(stripeAuthHeader, env);
    // Rate-limit key: the decoded id (even a forged one) hashed, IP always counted.
    const stripeRateKey = rateKeyFromId(decodedMppChallengeId(stripeAuthHeader));
    // Failed-credential guard: once this IP or challenge id has too many failed
    // attempts, refuse with no upstream work at all (charged: false).
    if (mppFailureLimited(req, stripeRateKey)) {
      await record(429, { billed: "stripe-mpp-limited", payer: null });
      res.setHeader("Retry-After", "600");
      return res.status(429).json({ ok: false, error: "too_many_failed_payments", charged: false, note: "too many failed payment attempts from this client; retry later" });
    }
    // Verify the credential (without charging) BEFORE any upstream work.
    const stripePre = await precheckStripeMppPayment(tool, req, env, { fetch: fetchImpl });
    if (!stripePre || !stripePre.ok) {
      mppRecordFailure(req, stripeRateKey);
      if (stripeChId) await reserveMppChallenge(stripeChId, env, deps); // authentic challenge id: burned after a failed verify
      await record(402, { billed: "stripe-mpp-invalid", payer: null });
      return paymentRequired((stripePre && stripePre.error) || "stripe_mpp_payment_invalid", {
        detail: stripePre && stripePre.detail ? stripePre.detail : undefined,
      });
    }
    // Single-use challenge (reserve-before-work, same design as the QA release
    // branch): atomically claim the authentic challenge id before tool.run().
    // A repeat with the same id counts as a failure and is refused with no
    // upstream work; the buyer must request a fresh challenge.
    if (stripeChId) {
      const stripeRes = await reserveMppChallenge(stripeChId, env, deps);
      // QA r2 (P2.4): fail closed when the replay store is down - 503 charged:false
      // BEFORE tool.run() or settlement; never a memory-fallback reservation.
      if (stripeRes.down) {
        await record(503, { billed: "billing-store-unavailable", payer: null });
        res.setHeader("Retry-After", "60");
        return res.status(503).json({ ok: false, error: "billing_store_unavailable", charged: false, rail: "stripe-mpp", note: "no payment was taken; the store that prevents duplicate deliveries is unavailable, so the tool was not run; retry later" });
      }
      if (stripeRes.already) {
        mppRecordFailure(req, stripeRateKey);
        if (mppFailureLimited(req, stripeRateKey)) {
          await record(429, { billed: "stripe-mpp-limited", payer: null });
          res.setHeader("Retry-After", "600");
          return res.status(429).json({ ok: false, error: "too_many_failed_payments", charged: false, note: "too many failed payment attempts from this client; retry later" });
        }
        await record(402, { billed: "stripe-mpp-challenge-used", payer: null });
        return paymentRequired("payment_challenge_already_used", {}, { billed: "stripe-mpp-challenge-used" });
      }
    }
    let out;
    try {
      out = normalizeToolOut(await tool.run(valid.value, { fetch: toolFetch, lookup: deps.lookup, env }));
    } catch (e) {
      if (stripeChId) await releaseMppChallenge(stripeChId, env, deps); // never settled: let the buyer retry
      await record(502, { billed: "stripe-mpp-unpaid", payer: null });
      return res.status(502).json({ error: tool.slug + "_unavailable", charged: false, note: "no payment was taken; please retry" });
    }
    if (!out || !out.ok) {
      if (stripeChId) await releaseMppChallenge(stripeChId, env, deps); // never settled: let the buyer retry
      await emit({ mode: "paid", payer: null, verdict: null, settled: false, error: (out && out.error) || "stripe_mpp_tool_error", rail: "stripe-mpp" });
      await record((out && out.status) || 502, { billed: "stripe-mpp-unpaid", payer: null });
      return res.status((out && out.status) || 502).json({ ...((out && out.body) || {}), error: (out && out.error) || tool.slug + "_unavailable", charged: false, note: (out && out.note) || "no payment was taken; Stripe card settlement happens only after a successful response; please retry" });
    }
    const stripeResult = await verifyStripeMppPayment(tool, req, env);
    if (!stripeResult || !stripeResult.ok) {
      mppRecordFailure(req, stripeRateKey); // reservation stays burned after a failed settle
      await record(402, { billed: "stripe-mpp-invalid", payer: null });
      return paymentRequired((stripeResult && stripeResult.error) || "stripe_mpp_payment_invalid", {
        detail: stripeResult && stripeResult.detail ? stripeResult.detail : undefined,
      });
    }
    if (stripeResult.receiptHeader) res.setHeader("Payment-Receipt", stripeResult.receiptHeader);
    res.setHeader("X-STRIPE-MPP-SETTLED", stripeResult.livemode ? "stripe:live" : "stripe:test");
    await emit({ mode: "paid", payer: stripeResult.payer, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "stripe-mpp" });
    await record(200, { billed: "stripe-mpp-paid", payer: stripeResult.payer, amount: stripeResult.amount, network: "stripe:mpp", tx_hash: stripeResult.reference });
    const stripeBody = await attachPaidReceipt({
      req, res, env, fetch: fetchImpl,
      body: { ...out.result, x402: { paid: true, rail: "stripe-mpp", livemode: stripeResult.livemode, amount_usd: stripeResult.amount, reference: stripeResult.reference, service: "sipiteno " + tool.slug, feedback: PUBLIC_URL + "/api/x402-feedback?tool=" + tool.slug } },
      endpoint: tool.path, rail: "stripe-mpp", network: "stripe:usd", billed: "stripe-mpp-paid",
      amountLabel: stripeResult.amount, txHash: stripeResult.reference, payer: stripeResult.payer, destination: "stripe:sipiteno",
    });
    return res.status(200).json(stripeBody);
  }

  // Tempo rail paid path (B6 verify-then-settle, 17 Dec): run the tool FIRST and
  // settle the MPP credential only after a successful result. A failed tool run
  // or invalid credential never charges (the credential is simply not settled).
  if (tempoCred && !paymentHeader && !xrplPaid) {
    // Failed-credential guard (QA P1-2): once this IP or challenge id has too
    // many failed attempts, refuse with no upstream work at all.
    const tempoAuthHeader = req.headers["payment-authorization"] || (/^Payment\s/i.test(String(req.headers.authorization || "")) ? req.headers.authorization : "");
    const tempoChId = authenticMppChallengeId(tempoAuthHeader, env);
    // Rate-limit key: the decoded id (even a forged one) hashed, IP always counted.
    const tempoRateKey = rateKeyFromId(decodedMppChallengeId(tempoAuthHeader));
    // Failed-credential guard: once this IP or challenge id has too many failed
    // attempts, refuse with no upstream work at all (charged: false).
    if (mppFailureLimited(req, tempoRateKey)) {
      await record(429, { billed: "tempo-limited", payer: null });
      res.setHeader("Retry-After", "600");
      return res.status(429).json({ ok: false, error: "too_many_failed_payments", charged: false, note: "too many failed payment attempts from this client; retry later" });
    }
    // Verify the credential (without settling) BEFORE any upstream work.
    const tempoPre = await precheckTempoPayment(tool, req, env);
    if (!tempoPre || !tempoPre.ok) {
      mppRecordFailure(req, tempoRateKey);
      if (tempoChId) await reserveMppChallenge(tempoChId, env, deps); // authentic challenge id: burned after a failed verify
      await record(402, { billed: "tempo-invalid", payer: null });
      return paymentRequired((tempoPre && tempoPre.error) || "tempo_payment_invalid");
    }
    // Single-use challenge (reserve-before-work): atomically claim the
    // authentic challenge id before tool.run(). A repeat with the same id
    // counts as a failure and is refused with no upstream work.
    if (tempoChId) {
      const tempoRes = await reserveMppChallenge(tempoChId, env, deps);
      // QA r2 (P2.4): fail closed when the replay store is down - 503 charged:false
      // BEFORE tool.run() or settlement; never a memory-fallback reservation.
      if (tempoRes.down) {
        await record(503, { billed: "billing-store-unavailable", payer: null });
        res.setHeader("Retry-After", "60");
        return res.status(503).json({ ok: false, error: "billing_store_unavailable", charged: false, rail: "tempo", note: "no payment was taken; the store that prevents duplicate deliveries is unavailable, so the tool was not run; retry later" });
      }
      if (tempoRes.already) {
        mppRecordFailure(req, tempoRateKey);
        if (mppFailureLimited(req, tempoRateKey)) {
          await record(429, { billed: "tempo-limited", payer: null });
          res.setHeader("Retry-After", "600");
          return res.status(429).json({ ok: false, error: "too_many_failed_payments", charged: false, note: "too many failed payment attempts from this client; retry later" });
        }
        await record(402, { billed: "tempo-challenge-used", payer: null });
        return paymentRequired("payment_challenge_already_used", {}, { billed: "tempo-challenge-used" });
      }
    }
    let out;
    try {
      out = normalizeToolOut(await tool.run(valid.value, { fetch: toolFetch, lookup: deps.lookup, env }));
    } catch (e) {
      if (tempoChId) await releaseMppChallenge(tempoChId, env, deps); // never settled: let the buyer retry
      await record(502, { billed: "tempo-unpaid", payer: null });
      return res.status(502).json({ error: tool.slug + "_unavailable", charged: false, note: "no payment was taken; please retry" });
    }
    if (!out || !out.ok) {
      if (tempoChId) await releaseMppChallenge(tempoChId, env, deps); // never settled: let the buyer retry
      await emit({ mode: "paid", payer: null, verdict: null, settled: false, error: (out && out.error) || "tempo_tool_error", rail: "tempo" });
      await record((out && out.status) || 502, { billed: "tempo-unpaid", payer: null });
      return res.status((out && out.status) || 502).json({ ...((out && out.body) || {}), error: (out && out.error) || tool.slug + "_unavailable", charged: false, note: (out && out.note) || "no payment was taken; settlement happens only after a successful response; please retry" });
    }
    const tempoResult = await verifyTempoPayment(tool, req, env);
    if (!tempoResult || !tempoResult.ok) {
      mppRecordFailure(req, tempoRateKey); // reservation stays burned after a failed settle
      await record(402, { billed: "tempo-invalid", payer: null });
      return paymentRequired((tempoResult && tempoResult.error) || "tempo_payment_invalid");
    }
    const tempoPaid = tempoResult;
    const receiptB64 = tempoPaid.receipt ? Buffer.from(JSON.stringify(tempoPaid.receipt)).toString("base64") : null;
    if (receiptB64) res.setHeader("RECEIPT-PROOF", receiptB64);
    res.setHeader("X-TEMPO-SETTLED", `tempo:${4217}`);
    await emit({ mode: "paid", payer: tempoPaid.payer, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "tempo" });
    if (tool.slug === "email-send") recordEmailPayment({ billed: "tempo-paid", tx_hash: (tempoPaid.receipt && (tempoPaid.receipt.tx || tempoPaid.receipt.transaction)) || null }, 200);
    await record(200, { billed: "tempo-paid", payer: tempoPaid.payer });
    const tempoBody = await attachPaidReceipt({
      req, res, env, fetch: fetchImpl,
      body: { ...out.result, x402: { paid: true, rail: "tempo:4217", service: "sipiteno " + tool.slug, feedback: PUBLIC_URL + "/api/x402-feedback?tool=" + tool.slug } },
      endpoint: tool.path, rail: "mpp-tempo", network: "tempo:4217", billed: "tempo-paid",
      amountLabel: tool.priceLabel, txHash: (tempoPaid.receipt && (tempoPaid.receipt.tx || tempoPaid.receipt.transaction)) || null, payer: tempoPaid.payer, destination: (env && env.SIPI_X402_PAY_TO_WALLET) || null,
    });
    return res.status(200).json(tempoBody);
  }

  let payload;
  try {
    const h = String(paymentHeader).trim();
    payload = h.startsWith("{") ? JSON.parse(h) : JSON.parse(Buffer.from(h, "base64").toString("utf-8"));
  } catch {
    return paymentRequired("invalid_payment_signature");
  }
  if (!payload || typeof payload !== "object") return paymentRequired("invalid_payment_signature");
  // Rail selection (19 Dec, Base default PayAI 25 Dec): the buyer echoes the
  // accepted requirements back (payload.accepted.network per x402 v2). Verify/settle
  // against THAT network's entry: Base -> PayAI by default (CDP if
  // X402_BASE_FACILITATOR=cdp), BSC -> PayAI facilitator (CDP lacks eip155:56).
  const payerAccepted = payload.accepted && typeof payload.accepted === "object" ? payload.accepted : null;
  const payerNetwork = String((payerAccepted && payerAccepted.network) || payload.network || BASE_CHAIN);
  const payRequirements = (Array.isArray(challenge.accepts) ? challenge.accepts : [requirements]).find((a) => a && a.network === payerNetwork) || requirements;
  // Never forward buyer-supplied resource data or extensions to a facilitator:
  // facilitatorPayload() below rebuilds paymentPayload from an allowlist with
  // the server's own resource and bazaar discovery metadata only.

  // Applies to v1 and v2, verification, settlement and fallback facilitators.
  // Allowlist: only the payment protocol fields needed to pay (x402Version,
  // scheme, network, the signed inner payload, and the server's selected
  // payment requirements when the buyer echoed `accepted`) plus the server's
  // own resource and bazaar discovery metadata (v2 only; v1 sends no
  // extensions). Buyer-supplied resource, description, mimeType, metadata,
  // bazaar, extensions and arbitrary top-level fields never reach a
  // facilitator. The signed inner payload is forwarded through sanitizeInnerPaymentPayload()
  // (signature + authorization only; buyer metadata is dropped at every level).
  function facilitatorPayload() {
    const v = Number(payload.x402Version || 2) === 1 ? 1 : 2;
    const out = { x402Version: v };
    if (typeof payload.scheme === "string" && payload.scheme) out.scheme = payRequirements.scheme;
    if (typeof payload.network === "string" && payload.network) out.network = ["base", "bsc", "celo"].includes(payload.network) && v === 1 ? payload.network : payRequirements.network;
    if (payload.payload && typeof payload.payload === "object") out.payload = sanitizeInnerPaymentPayload(payload.payload, innerSchemeForRequirements(payRequirements));
    if (v >= 2) {
      if (payload.accepted && typeof payload.accepted === "object") out.accepted = payRequirements;
      out.resource = resource;
      out.extensions = { bazaar };
    }
    return out;
  }
  let lastExtensionResponses = null;
  // Overall request deadline for the three delivery-checked tools: keep verify,
  // the tool run and settle inside the 30 s function limit (maxDuration 30).
  const deadlineApplies = DEADLINE_TOOL_SLUGS.has(tool.slug);
  const requestDeadlineAt = requestStartedAt + REQUEST_DEADLINE_MS;
  function deadlineTimeoutMs() {
    if (!deadlineApplies) return 25000;
    return Math.max(1000, Math.min(25000, requestDeadlineAt - Date.now()));
  }
  function settleCallTimeoutMs(endpoint) {
    if (!deadlineApplies || endpoint !== "settle") return deadlineTimeoutMs();
    return Math.max(1, requestStartedAt + SETTLE_CALL_END_MS - Date.now());
  }
  // Release a pre-verification replay reservation (release branches reserve
  // before verify) before any refusal that happens before settlement, so the
  // buyer can retry with the same payment. On main there is no reservation.
  let settlementStarted = false;
  async function releaseReservationIfHeld() {
    if (typeof reservation === "undefined" || !reservation) return;
    // Only pre-settle refusals release here. After settlement starts, only a
    // definite buyer-side failure may release the reservation.
    if (settlementStarted) return;
    try {
      const mod = await import("./settlement-transfer-proof.mjs");
      if (typeof mod.releaseReplaySlot === "function") await mod.releaseReplaySlot(reservation, env, fetchImpl);
    } catch { /* nothing to release */ }
  }
  async function facilitator(endpoint, reqs, { forcePayai = false, facilitator: forcedId = null } = {}) {
    if (endpoint === "settle" && typeof reservation !== "undefined") markReplaySettlementStarted(reservation);
    const railReqs = reqs || requirements;
    const isCeloRail = railReqs.network === CELO_CHAIN;
    const id = forcedId
      || (isCeloRail
        ? "celo"
        : railReqs.network === BSC_CHAIN || forcePayai
          ? "payai"
          : USE_CDP ? "cdp" : "payai");
    const facUrl = FACILITATOR_URLS[id] || PAYAI_FACILITATOR;
    const useCdp = id === "cdp";
    const isCeloRailKey = id === "celo";
    try {
      const headers = { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "sipiteno-x402/2.2" };
      if (useCdp) {
        const u = new URL(facUrl + "/" + endpoint);
        headers.Authorization = "Bearer " + cdpJwt(CDP_KEY_ID, CDP_KEY_SECRET, "POST", u.host, u.pathname);
      }
      if (isCeloRailKey) {
        // Celo facilitator: /verify is open, /settle is metered and answers
        // "401 Missing X-API-Key" without the key (docs.celo.org/build/agents/x402).
        headers["X-API-Key"] = String(process.env.X402_CELO_API_KEY || "");
      }
      const r = await fetchImpl(facUrl + "/" + endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          x402Version: Number(payload.x402Version || 2) === 1 ? 1 : 2,
          paymentPayload: facilitatorPayload(),
          paymentRequirements: railReqs,
        }),
        signal: AbortSignal.timeout(settleCallTimeoutMs(endpoint)),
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

  if (tool.facilitator === "cdp" && payRequirements.network === BASE_CHAIN && USE_CDP && (!CDP_KEY_ID || !CDP_KEY_SECRET)) {
    return res.status(503).json({ error: "facilitator_unavailable", charged: false, note: "CDP facilitator is not configured; no payment was taken." });
  }
  // Reserve the signed payment before verify/settle on every facilitator rail
  // (Base, BSC Permit2, Celo EIP-3009). A failed reservation must not settle.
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

  let out;
  try {
    out = normalizeToolOut(await tool.run(valid.value, { fetch: toolFetch, lookup: deps.lookup, env }));
  } catch (e) {
    out = { ok: false, status: 502, error: tool.slug + "_unavailable", details: String((e && e.message) || e).slice(0, 200) };
  }
  if (!out || !out.ok) {
    await releaseReplaySlot(reservation, env, fetchImpl);
    await emit({ mode: "paid", payer: verified.payer, verdict: out && out.body && out.body.verdict, settled: false, error: (out && out.error) || "error" });
    await record((out && out.status) || 502, { billed: "paid", payer: verified.payer });
    x402Track("x402_tool_error", { tool: tool.slug, payer: verified.payer || null, error: (out && out.error) || "error", latency_ms: Date.now() - t0 });
    return res.status((out && out.status) || 502).json({
      error: (out && out.error) || tool.slug + "_unavailable",
      charged: false,
      note: (out && out.note) || "no payment was taken; please retry",
      ...(out && out.body ? out.body : {}),
      ...(out && out.details ? { details: out.details } : {}),
    });
  }
  if (!(await beginReplaySettlement(reservation, env, fetchImpl))) return sendReplayStoreUnavailable(res);

  const baseReceiptChecked = payRequirements.network === BASE_CHAIN || payRequirements.network === "base";
  const settleTooLate = deadlineApplies && (requestDeadlineAt - Date.now() < MIN_SETTLE_BUDGET_MS
    || (baseReceiptChecked && Date.now() - requestStartedAt > BASE_SETTLE_START_CUTOFF_MS));
  if (settleTooLate) {
    await releaseReservationIfHeld();
    await record(504, { billed: "deadline_before_settle", payer: verified.payer || null });
    return res.status(504).json({ error: "deadline_exceeded_before_settlement", charged: false, note: "too little time remained to settle safely, so no payment was taken; please retry" });
  }
  settlementStarted = true;
  let settled = await facilitator("settle", payRequirements);
  // ---- Settle-failure classifier + ONE fallback settle attempt --------------
  // (spec v2 s.9; Dec 2026 outage where the public facilitator ran out of gas
  // and buyers re-signed repeatedly). When verify passed but settle failed on
  // OUR side - facilitator fault, settle timeout/transport error, or PayAI
  // free credits exhausted - retry the SAME signed payload once on the next
  // facilitator in X402_FACILITATOR_ORDER (default payai -> roundhouse -> cdp;
  // the legacy CDP billing failure keeps falling back to PayAI). EIP-3009/
  // Permit2 nonces are single-use, so a same-payload retry cannot double-charge.
  // Buyer-side failures (classifier: buyer_error) are 402s and never retried.
  const primaryFacilitatorId = payRequirements.network === CELO_CHAIN
    ? "celo"
    : payRequirements.network === BSC_CHAIN
      ? "payai"
      : USE_CDP ? "cdp" : "payai";
  const facilitatorsTried = [primaryFacilitatorId];
  recordSettleOutcome(primaryFacilitatorId, settled);
  const primarySettled = settled;
  const payloadAgnostic = payRequirements.network === BASE_CHAIN
    && exactBasePayloadFacilitatorAgnostic(payload, payRequirements);
  const primaryAlreadySubmitted = settled.success !== true && (
    /pending|processing|in[_ -]?progress/i.test(String(settled.errorReason || settled.invalidReason || settled.status || ""))
    || Boolean(settlementTransaction(settled))
  );
  // A settle call that timed out has an unknown outcome; aborting the request
  // does not stop the facilitator, so do not submit the payment again.
  const primarySettleTimedOut = deadlineApplies && Boolean(primarySettled && primarySettled.transportError)
    && /timeout|abort/i.test(String(primarySettled.transportError) + " " + String(primarySettled.detail || ""));
  const deadlineBlocksFallback = primarySettleTimedOut || deadlineApplies && (requestDeadlineAt - Date.now() < MIN_SETTLE_BUDGET_MS
    || (baseReceiptChecked && Date.now() - requestStartedAt > BASE_SETTLE_START_CUTOFF_MS));
  const primaryNeedsFallback = !deadlineBlocksFallback && !primaryAlreadySubmitted && (settleNeedsFacilitatorFallback(settled)
    || (USE_CDP && payloadAgnostic && cdpSettleNeedsPayaiFallback(settled)));
  if (primaryNeedsFallback && payloadAgnostic) {
    const fallbackId = nextFallbackFacilitator(primaryFacilitatorId, env);
    if (fallbackId) {
      const fallback = await facilitator("settle", payRequirements, { facilitator: fallbackId });
      facilitatorsTried.push(fallbackId);
      recordSettleOutcome(fallbackId, fallback);
      if (fallback && (fallback.success || fallback.errorReason || fallback.transportError)) settled = fallback;
    }
  }
  // The facilitator may report a pending or lost settlement while giving the
  // transaction hash. Verify that hash on chain through the same receipt path;
  // content is delivered only if the receipt proves the matching transfer.
  if (deadlineApplies && baseReceiptChecked && settled.success !== true) {
    const known = [settled, primarySettled].find((x) => {
      const tx = settlementTransaction(x);
      return typeof tx === "string" && /^0x[0-9a-fA-F]{64}$/.test(tx);
    });
    if (known) {
      settled = { success: true, transaction: settlementTransaction(known), network: known.network, payer: known.payer || verified.payer || null };
    }
  }

  if (settled.success === true) {
    const proof = await verifyBaseSettlement({ settled, verified, payload, requirements: payRequirements, fetch: fetchImpl, env, startedAt: requestStartedAt, reservation });
    if (!proof.ok) {
      await recordSettlementProofFailure(async () => {
        await emit({ mode: "paid", payer: proof.payer || verified.payer || null, verdict: null, settled: false, error: proof.reason });
        await record(503, { billed: "settlement_unverified", payer: verified.payer || null, network: payRequirements.network, tx_hash: settlementTransaction(settled) || null });
      }, requestStartedAt);
      return sendSettlementProofError(res, proof, settled);
    }
    if (proof.state === "verified" && !settled.transaction) settled = { ...settled, transaction: settlementTransaction(settled) };
  }
  await emit({ mode: "paid", payer: settled.payer || verified.payer, verdict: out.result && out.result.verdict, settled: settled.success === true, error: settled.success === true ? null : "settle_failed" });
  x402Track(settled.success === true ? "x402_settled" : "x402_settle_failed", {
    tool: tool.slug,
    payer: settled.payer || verified.payer || null,
    amount: tool.priceLabel,
    network: settled.network || BASE_CHAIN,
    tx: settled.success === true ? (settled.transaction || null) : settlementTransaction(settled),
    latency_ms: Date.now() - t0,
  });
  if (settled.success !== true) {
    const uncertainBeforeRelease = settleOutcomeUncertain(primarySettled) || settleOutcomeUncertain(settled);
    if (uncertainBeforeRelease) keepReservationForReconciliation(reservation, settled, settled.payer || verified.payer);
    else { reservation.definiteFailure = true; await releaseReplaySlot(reservation, env, fetchImpl); }
    // Facilitator fault even after the fallback attempt: do NOT charge, do NOT
    // deliver paid content, and tell the buyer NOT to re-sign (spec v2 s.9) -
    // their authorization was verified, the settlement failure is on our side.
    const stillFacilitatorFault = settleNeedsFacilitatorFallback(settled)
      || (payloadAgnostic && cdpSettleNeedsPayaiFallback(settled));
    // If ANY settlement attempt had an uncertain outcome and none succeeded,
    // the buyer may have been charged: report charged:"unknown" (never false)
    // and keep the do-not-re-sign guidance, even when the last attempt failed
    // with a definite buyer-side error.
    const uncertainSettle = settleOutcomeUncertain(primarySettled) || settleOutcomeUncertain(settled);
    if (stillFacilitatorFault || uncertainSettle) {
      await emit({ mode: "paid", payer: settled.payer || verified.payer, verdict: null, settled: false, error: "facilitator_unavailable" });
      x402Track("x402_facilitator_fault", { tool: tool.slug, payer: settled.payer || verified.payer || null, facilitators_tried: facilitatorsTried.join(","), latency_ms: Date.now() - t0 });
      await record(503, { billed: "facilitator_fault", payer: settled.payer || verified.payer });
      res.setHeader("Retry-After", "60");
      // Settlement already started and its outcome is uncertain (facilitator
      // fault/timeout after verification): charged is "unknown", not false -
      // the buyer may or may not have been charged. Never invite a re-sign.
      return res.status(503).json({
        x402Version: 2,
        error: "Facilitator unavailable",
        code: "facilitator_unavailable",
        charged: "unknown",
        retry_after: 60,
        note: "do not re-sign: your authorization was verified but settlement failed on our side; retry later or use another facilitator",
        ...((settlementTransaction(primarySettled) || settlementTransaction(settled)) ? { transaction: settlementTransaction(primarySettled) || settlementTransaction(settled) } : {}),
        facilitators_tried: facilitatorsTried,
        facilitator_success_counts: facilitatorSuccessCounts(),
        detail: settled.errorReason || settled.transportError || "payment_settlement_failed",
      });
    }
    return paymentRequired(settled.errorReason || settled.transportError || "payment_settlement_failed",
      { detail: settled.errorMessage || settled.detail || undefined },
      { billed: "paid", payer: settled.payer || verified.payer });
  }
  // Agorean attribution (opt-in): report this sale only when the buyer declared an Agorean listing.
  const agoreanListing = String(
    (req.headers && (req.headers["x-agorean-listing"] || req.headers["x-agorean-ref"])) ||
    (query && query.agorean_listing) ||
    ""
  ).trim();
  if (agoreanListing && agoreanListing.startsWith("lst_")) {
    const ag = await recordAgoreanPurchase(agoreanListing, settled.transaction, process.env);
    x402Track("x402_agorean_reported", { tool: tool.slug, listing: agoreanListing, ok: Boolean(ag.ok), skipped: Boolean(ag.skipped) });
  }
  const receipt = Buffer.from(JSON.stringify({
    success: true,
    transaction: settled.transaction || null,
    network: settled.network || BASE_CHAIN,
    payer: settled.payer || verified.payer || null,
  })).toString("base64");
  res.setHeader("PAYMENT-RESPONSE", receipt);
  res.setHeader("X-PAYMENT-RESPONSE", receipt);
  if (lastExtensionResponses) res.setHeader("EXTENSION-RESPONSES", lastExtensionResponses);
  await record(200, { billed: "paid", payer: settled.payer || verified.payer, amount: tool.priceLabel, network: settled.network || BASE_CHAIN, tx_hash: settled.transaction || null });
  const paidBody = await attachPaidReceipt({
    req, res, env, fetch: fetchImpl,
    body: {
      ...out.result,
      x402: { paid: true, amount: tool.priceLabel, currency: "USDC", network: BASE_CHAIN, service: "sipiteno " + tool.slug, transaction: settled.transaction || null, feedback: PUBLIC_URL + "/api/x402-feedback?tool=" + tool.slug },
    },
    endpoint: tool.path, network: settled.network || payerNetwork || BASE_CHAIN, billed: "paid",
    amountLabel: tool.priceLabel, txHash: settled.transaction || null, payer: settled.payer || verified.payer || null, destination: payRequirements.payTo || null,
  });
  await markReplayDelivered(reservation, env, fetchImpl);
  return res.status(200).json(paidBody);
}
