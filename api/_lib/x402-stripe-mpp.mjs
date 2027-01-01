// Stripe MPP (Machine Payments Protocol) rail for Flagship 10 endpoints.
// Uses the official mppx SDK (stripe.charge) over Stripe PaymentIntents with
// Shared Payment Tokens (SPTs), alongside x402 USDC on Base.
//
// Fail-closed (B6): hasStripeMppCredential() only detects a Stripe MPP credential
// without charging. servePaid runs validation and tool.run() first, and calls
// verifyStripeMppPayment() only after a successful tool response.
//
// Stripe enforces a $0.50 USD minimum on card charges (mppx Charge.js: usd = 50n).
// For Flagship 10 endpoints priced under $0.50 via x402 USDC, the Stripe card MPP
// challenge uses the $0.50 Stripe card minimum and discloses both prices transparently.

import { Mppx, stripe, Store } from "mppx/server";
import { Challenge, Credential } from "mppx";
import { createHmac } from "node:crypto";
import { isFlagship10Slug } from "./flagship-10.mjs";

export const STRIPE_CARD_MIN_ATOMIC = 500000; // $0.50 USD (6-decimal USDC atomic units)

let cached = null; // { envKey, mppx, livemode, networkId }

function canonicalUrl(req, fallbackPath) {
  const raw = String((req && req.url) || fallbackPath || "/");
  const u = new URL(raw.startsWith("http") ? raw : "https://sipiteno.com" + raw);
  const origin = String(process.env.MPP_CANONICAL_ORIGIN || "https://sipiteno.com").replace(/\/$/, "");
  return new URL(u.pathname + (u.search || ""), origin).toString();
}

function secretKeyFor(env) {
  const dedicated = String((env && (env.STRIPE_MPP_SECRET_KEY || env.MPP_SECRET_KEY)) || "").trim();
  if (dedicated) return dedicated;
  return createHmac("sha256", String((env && env.STRIPE_SECRET_KEY) || ""))
    .update("sipiteno-stripe-mpp-v1")
    .digest("base64");
}

export function stripeMppAmount(tool) {
  const atomic = Number(tool && tool.priceAtomic);
  const effectiveAtomic = Number.isFinite(atomic) && atomic >= STRIPE_CARD_MIN_ATOMIC ? atomic : STRIPE_CARD_MIN_ATOMIC;
  const cents = Math.ceil(effectiveAtomic / 10000); // 10000 atomic (6-dec) = 1 cent
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  return {
    amount: `${whole}.${frac}`,
    cents,
    cardMinimumApplied: !Number.isFinite(atomic) || atomic < STRIPE_CARD_MIN_ATOMIC,
  };
}

function railFor(tool, env) {
  if (!tool || !isFlagship10Slug(tool.slug)) return null;
  if (String((env && env.STRIPE_MPP_RAIL) || "").trim().toLowerCase() === "off") return null;
  const stripeKey = String((env && env.STRIPE_SECRET_KEY) || "").trim();
  if (!stripeKey) return null;
  const livemode = !stripeKey.includes("_test_");
  const networkId = String((env && env.STRIPE_PROFILE_ID) || "internal").trim() || "internal";
  const mppSecret = secretKeyFor(env);
  const realm = String((env && env.MPP_REALM) || "sipiteno.com");
  const envKey = [stripeKey, networkId, mppSecret, realm, String(livemode)].join("|");
  if (!cached || cached.envKey !== envKey) {
    cached = {
      envKey,
      livemode,
      networkId,
      mppx: Mppx.create({
        secretKey: mppSecret,
        realm,
        store: Store.memory(),
        methods: [
          stripe.charge({
            secretKey: stripeKey,
            networkId,
            livemode,
            currency: "usd",
            decimals: 2,
            paymentMethodTypes: ["card"],
          }),
        ],
      }),
    };
  }
  return cached;
}

function allowedMethodOf(tool) {
  return tool && tool.method === "POST" ? "POST" : "GET";
}

function rawPaymentHeader(req) {
  if (!req || !req.headers) return "";
  if (req.headers["payment-authorization"]) return String(req.headers["payment-authorization"]);
  const auth = String(req.headers.authorization || "");
  if (/^Payment\s+/i.test(auth)) return auth;
  return "";
}

// Presence-only check (no charge). Returns true ONLY when the Payment credential
// targets method="stripe", so Tempo MPP credentials continue routing to x402-tempo.mjs.
export function hasStripeMppCredential(req, tool) {
  if (tool && !isFlagship10Slug(tool.slug)) return false;
  const header = rawPaymentHeader(req);
  if (!header) return false;
  const token = header.replace(/^Payment\s+/i, "").trim();
  if (!token) return false;
  try {
    const normalized = token.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(Buffer.from(normalized, "base64").toString("utf8"));
    return Boolean(decoded && decoded.challenge && decoded.challenge.method === "stripe");
  } catch {
    return false;
  }
}

export async function stripeMppChallengeFor(tool, req, env) {
  try {
    const rail = railFor(tool, env);
    if (!rail) return null;
    const pricing = stripeMppAmount(tool);
    const description = pricing.cardMinimumApplied
      ? `${tool.serviceName || tool.slug} (Stripe card minimum $${pricing.amount}; $${tool.priceLabel} via x402 USDC)`
      : `${tool.serviceName || tool.slug} ($${pricing.amount} USD)`;
    const charge = rail.mppx.charge({
      amount: pricing.amount,
      currency: "usd",
      decimals: 2,
      description,
      metadata: {
        tool: String(tool.slug),
        x402_price_usd: String(tool.priceLabel || ""),
        card_minimum_applied: String(pricing.cardMinimumApplied),
      },
    });
    const url = canonicalUrl(req, tool.path);
    const probeReq = new Request(url, { method: req && req.method === "POST" ? "POST" : "GET", headers: {} });
    const result = await charge(probeReq);
    if (result.status !== 402 || !result.challenge) return null;
    const wa = result.challenge.headers.get("www-authenticate");
    if (!wa) return null;
    const waSingle = String(wa).split(", Payment ")[0];
    return {
      value: waSingle,
      amount: pricing.amount,
      currency: "usd",
      cardMinimumApplied: pricing.cardMinimumApplied,
      livemode: rail.livemode,
      networkId: rail.networkId,
    };
  } catch {
    return null; // Stripe MPP issues must never break the x402 path
  }
}

// Non-mutating pre-check: the Stripe method has no validate hook, and its verify
// creates and confirms a PaymentIntent (the charge). So before tool.run() we check
// only what can be checked without charging: the credential decodes, its challenge
// was issued by this server (HMAC), is for method=stripe / intent=charge, targets
// this realm, has not expired, is bound to this tool's amount and currency, and
// carries a Shared Payment Token. The PaymentIntent is still created only by
// verifyStripeMppPayment() after a successful result.
// Stripe-Version documented for retrieving granted tokens (seller docs):
// 2026-09-30.preview. mppx's 2026-07-29.preview is not documented for this GET.
const SPT_RETRIEVE_VERSION = "2026-09-30.preview";
const SPT_RETRIEVE_TIMEOUT_MS = 8000;

export async function retrieveGrantedSpt(spt, env = process.env, deps = {}) {
  const stripeKey = String((env && env.STRIPE_SECRET_KEY) || "").trim();
  if (!stripeKey) return { ok: false, error: "spt_retrieve_not_configured" };
  const fetchImpl = (deps && deps.fetch) || globalThis.fetch;
  let res;
  try {
    res = await fetchImpl("https://api.stripe.com/v1/shared_payment/granted_tokens/" + encodeURIComponent(String(spt)), {
      method: "GET",
      headers: {
        Authorization: "Basic " + Buffer.from(stripeKey + ":").toString("base64"),
        "Stripe-Version": SPT_RETRIEVE_VERSION,
      },
      redirect: "manual", // never follow redirects on a credential check
      signal: AbortSignal.timeout(SPT_RETRIEVE_TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, error: "spt_retrieve_timeout_or_network" };
  }
  let token = null;
  try { token = await res.json(); } catch { return { ok: false, error: "spt_retrieve_bad_response" }; }
  if (!res.ok || !token || typeof token !== "object" || token.error) {
    return { ok: false, error: "spt_retrieve_failed_status_" + (res && res.status || "unknown") };
  }
  return { ok: true, token };
}

// Fail-closed validation of the retrieved granted token against the actual
// Stripe card charge: same id, not deactivated, not expired (expires_at is Unix
// SECONDS), same currency, enough remaining limit (max_amount minus captured)
// for stripeMppAmount cents, and matching livemode.
function validateGrantedSpt(token, spt, expectedCents, expectedLivemode) {
  if (!token || token.object !== "shared_payment.granted_token") return "spt is not a granted token";
  if (String(token.id || "") !== String(spt)) return "spt id mismatch";
  if (token.deactivated_at != null) return "spt deactivated";
  const limits = token.usage_limits || {};
  if (String(limits.currency || "").toLowerCase() !== "usd") return "spt currency mismatch";
  // expires_at is a Unix timestamp in SECONDS (e.g. 1751587220).
  const exp = Number(limits.expires_at);
  if (!Number.isFinite(exp) || exp <= 0 || exp * 1000 <= Date.now()) return "spt expired";
  const max = Number(limits.max_amount);
  if (!Number.isFinite(max) || max <= 0) return "spt has no usable limit";
  const captured = Number((token.usage_details && token.usage_details.amount_captured && token.usage_details.amount_captured.value) || 0);
  if (!Number.isFinite(captured) || captured < 0) return "spt usage unreadable";
  if (max - captured < expectedCents) return "spt insufficient remaining limit";
  // QA r2 (P2.2): livemode must be PRESENT (boolean) and match exactly; an
  // omitted livemode field fails closed instead of being skipped.
  // OPEN: seller/grantee binding is still unconfirmed. The documented
  // granted-token response has no seller field, and whether Stripe restricts
  // this retrieve to the grantee can only be confirmed in Stripe test mode.
  // Until then, the livemode check below is the only issuer-side binding we
  // have; revisit once the seller field appears in the API docs.
  if (typeof token.livemode !== "boolean" || token.livemode !== Boolean(expectedLivemode)) return "spt livemode mismatch";
  return null;
}

export async function precheckStripeMppPayment(tool, req, env, deps = {}) {
  try {
    const rail = railFor(tool, env);
    if (!rail) return null;
    const header = rawPaymentHeader(req);
    if (!header) return null;
    let cred;
    try { cred = Credential.deserialize(header); } catch { return { ok: false, error: "stripe_mpp_payment_invalid", detail: "credential could not be decoded" }; }
    const ch = cred && cred.challenge;
    if (!ch || ch.method !== "stripe" || ch.intent !== "charge") return { ok: false, error: "stripe_mpp_payment_invalid", detail: "credential is not a stripe charge" };
    if (!Challenge.verify(ch, { secretKey: secretKeyFor(env) })) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "challenge was not issued by this server" };
    const realm = String((env && env.MPP_REALM) || "sipiteno.com");
    if (ch.realm !== realm) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "challenge realm mismatch" };
    if (ch.expires && !(Date.parse(ch.expires) > Date.now())) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "challenge expired" };
    const expected = stripeMppAmount(tool);
    const rq = ch.request || {};
    if (String(rq.currency || "").toLowerCase() !== "usd") return { ok: false, error: "stripe_mpp_payment_invalid", detail: "challenge currency mismatch" };
    const amt = String(rq.amount ?? "");
    const cents = /^\d+$/.test(amt) ? Number(amt) : Math.round(Number(amt) * 100);
    if (!Number.isFinite(cents) || cents !== expected.cents) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "challenge amount mismatch" };
    const spt = cred.payload && typeof cred.payload === "object" ? cred.payload.spt : null;
    if (typeof spt !== "string" || !/^spt_/.test(spt.trim())) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "credential payload is missing a valid spt" };
    // Forged-SPT defence (QA P1-2): retrieve the granted token with a read-only
    // seller GET before any tool work. Fail closed when the retrieve fails or
    // times out; the token must exist, be active, unexpired, USD-denominated,
    // same livemode and carry enough remaining limit for the actual card amount.
    const retr = await retrieveGrantedSpt(spt, env, deps);
    if (!retr.ok) return { ok: false, error: "stripe_mpp_payment_invalid", detail: "spt could not be verified (" + retr.error + ")" };
    const sptError = validateGrantedSpt(retr.token, spt, expected.cents, rail.livemode);
    if (sptError) return { ok: false, error: "stripe_mpp_payment_invalid", detail: sptError };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "stripe_mpp_payment_invalid", detail: String((e && e.message) || e).slice(0, 200) };
  }
}

export async function verifyStripeMppPayment(tool, req, env) {
  try {
    const rail = railFor(tool, env);
    if (!rail) return null;
    const cred = rawPaymentHeader(req);
    if (!cred) return null;
    const pricing = stripeMppAmount(tool);
    const description = pricing.cardMinimumApplied
      ? `${tool.serviceName || tool.slug} (Stripe card minimum $${pricing.amount}; $${tool.priceLabel} via x402 USDC)`
      : `${tool.serviceName || tool.slug} ($${pricing.amount} USD)`;
    const charge = rail.mppx.charge({
      amount: pricing.amount,
      currency: "usd",
      decimals: 2,
      description,
      metadata: {
        tool: String(tool.slug),
        x402_price_usd: String(tool.priceLabel || ""),
        card_minimum_applied: String(pricing.cardMinimumApplied),
      },
    });
    const url = canonicalUrl(req, tool.path);
    const headers = {};
    if (req.headers["payment-authorization"]) headers["payment-authorization"] = String(req.headers["payment-authorization"]);
    else headers.authorization = String(req.headers.authorization);
    const result = await charge(new Request(url, { method: allowedMethodOf(tool), headers }));
    if (result.status === 402) {
      let detail = "";
      try {
        detail = typeof result.challenge?.text === "function"
          ? await result.challenge.text()
          : JSON.stringify(result.challenge ?? null)?.slice(0, 400) ?? "";
      } catch {
        detail = "stripe_mpp_challenge_read_failed";
      }
      return { ok: false, error: "stripe_mpp_payment_invalid", detail: detail.slice(0, 300) };
    }
    let receiptHeader = null;
    try {
      if (typeof result.withReceipt === "function") {
        const wrapped = result.withReceipt(new Response("ok"));
        receiptHeader = wrapped.headers.get("payment-receipt");
      }
    } catch { /* best-effort */ }
    const receipt = typeof result.receipt === "object" && result.receipt ? result.receipt : null;
    const reference = (receipt && (receipt.reference || receipt.id)) || null;
    return {
      ok: true,
      payer: "stripe-mpp-card",
      reference: reference ? String(reference) : null,
      receipt,
      receiptHeader,
      amount: pricing.amount,
      currency: "usd",
      livemode: rail.livemode,
    };
  } catch (e) {
    return {
      ok: false,
      error: "stripe_mpp_verify_error",
      detail: String((e && e.message) || e).slice(0, 200),
    };
  }
}
