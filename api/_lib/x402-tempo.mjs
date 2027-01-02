// Tempo (MPP) rail: real machine-payments alongside x402/Base.
// Uses the official mppx SDK (tempo.charge): challenge generation, credential
// verification, broadcast, receipts. Enabled only when TEMPO_RAIL=on so the
// challenge is honest: recipient is SIPI_X402_PAY_TO_WALLET (same key controls
// it on Tempo, chainId 4217). Currency defaults to Tempo mainnet USDC
// (TIP-20, 6 decimals), the dominant currency on mpp.dev (1173/1399 endpoints).
import { Mppx, tempo, Store } from "mppx/server";
import { Credential } from "mppx";
import { createHash } from "node:crypto";

export const TEMPO_CHAIN_ID = 4217;
export const TEMPO_USDC_DEFAULT = "0x20c000000000000000000000b9537d11c60e8b50";

let cached = null; // { envKey, mppx } per-isolate singleton

// Canonical origin: Vercel can surface the deployment host inside req.url,
// which would make the challenge realm drift per deploy. Bind challenges to
// the public origin instead (verify uses the same normalizer, so the
// challenge <-> credential binding stays consistent).
function canonicalUrl(req, fallbackPath) {
  const raw = String(req && req.url || "");
  const u = new URL(raw.startsWith("http") ? raw : "https://sipiteno.com" + raw);
  const origin = String(process.env.MPP_CANONICAL_ORIGIN || "https://sipiteno.com").replace(/\/$/, "");
  return new URL(u.pathname + (u.search || ""), origin).toString();
}

function secretKeyFor(env) {
  // Deterministic challenge-binding secret derived from our wallet id; challenge
  // IDs are server-issued binding tokens, not auth credentials. Override with
  // MPP_SECRET_KEY when a dedicated secret is provisioned.
  const dedicated = String(env.MPP_SECRET_KEY || "").trim();
  if (dedicated) return dedicated;
  return createHash("sha256")
    .update(String(env.SIPI_X402_PAY_TO_WALLET || "") + ":sipiteno-mpp-v1")
    .digest("hex");
}

function railFor(env) {
  if (String(env.TEMPO_RAIL || "").trim().toLowerCase() !== "on") return null;
  const recipient = String(env.SIPI_X402_PAY_TO_WALLET || "").trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(recipient)) return null;
  const key = secretKeyFor(env);
  if (!cached || cached.envKey !== key + recipient) {
    cached = {
      envKey: key + recipient,
      mppx: Mppx.create({
        secretKey: key,
        // Realm must be stable across deploys: mppx otherwise derives it from
        // the captured incoming request, which on Vercel is the deployment host.
        realm: String(env.MPP_REALM || "sipiteno.com"),
        // The store must ALSO be set on the method config: with NODE_ENV=production
        // tempo.charge() fails closed when its own store is missing.
        store: Store.memory(), // per-isolate replay state; single-writer challenge flow
        methods: [tempo.charge({ store: Store.memory() })],
      }),
      recipient,
    };
  }
  return cached;
}

// x402 priceAtomic is USDC base units (6 decimals); Tempo USDC is also 6 decimals.
function amountDecimal(tool) {
  const n = BigInt(tool.priceAtomic);
  const whole = n / 1000000n;
  const frac = (n % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

// Returns MPP WWW-Authenticate header value for this tool+request, or null when
// the rail is off. Called on every 402 (probe + payment-required).
export async function tempoChallengeFor(tool, req, env) {
  try {
    const rail = railFor(env);
    if (!rail) {
      if (String(env.TEMPO_DEBUG || "") === "on") return { value: null, debug: `rail-off TEMPO_RAIL=${JSON.stringify(String(env.TEMPO_RAIL || ""))} PAY_TO_len=${String(env.SIPI_X402_PAY_TO_WALLET || "").trim().length}` };
      return null;
    }
    const charge = rail.mppx.charge({
      amount: amountDecimal(tool),
      currency: String(env.TEMPO_CURRENCY || TEMPO_USDC_DEFAULT),
      recipient: rail.recipient,
    });
    const url = canonicalUrl(req, tool.path);
    const probeReq = new Request(url, { method: req.method === "POST" ? "POST" : "GET", headers: {} });
    const result = await charge(probeReq);
    if (String(env.TEMPO_DEBUG || "") === "on") console.error("tempoChallengeFor: rail=on status=", result.status, "challenge=", !!result.challenge, "wa=", result.challenge ? String(result.challenge.headers.get("www-authenticate") || "").slice(0, 80) : "none");
    if (result.status !== 402 || !result.challenge) {
      if (String(env.TEMPO_DEBUG || "") === "on") return { value: null, debug: `status=${result.status} challenge=${!!result.challenge}` };
      return null;
    }
    const wa = result.challenge.headers.get("www-authenticate");
    if (!wa) {
      if (String(env.TEMPO_DEBUG || "") === "on") return { value: null, debug: "challenge-no-wa-header" };
      return null;
    }
    // B2(a) 17 Dec: mppx emits TWO identical method="tempo" challenges (same request,
    // different id/opaque). Agents must see exactly one MPP challenge per route;
    // keep the first and drop the duplicate (base64 blobs never contain ", Payment ").
    const waSingle = String(wa).split(", Payment ")[0];
    return { value: waSingle, problem: await result.challenge.text() };
  } catch (e) {
    const msg = String((e && (e.stack || e.message)) || e).slice(0, 300);
    if (String(env.TEMPO_DEBUG || "") === "on") { console.error("tempoChallengeFor:", msg); return { value: null, debug: `throw: ${msg}` }; }
    return null; // rail issues must never break the x402 path
  }
}

// Verifies an MPP Payment credential (Authorization: Payment ... / Payment-Authorization).
// Returns { ok:true, payer, receipt, log } on settled payment, { ok:false, error }
// on an invalid credential, or null when no MPP credential is present.
export async function verifyTempoPayment(tool, req, env) {
  let rail = null;
  try {
    rail = railFor(env);
    if (!rail) return null;
    const cred =
      req.headers["payment-authorization"] ||
      (/^Payment\s/i.test(String(req.headers["authorization"] || "")) ? req.headers.authorization : "");
    if (!cred) return null;
    const charge = rail.mppx.charge({
      amount: amountDecimal(tool),
      currency: String(env.TEMPO_CURRENCY || TEMPO_USDC_DEFAULT),
      recipient: rail.recipient,
    });
    const url = canonicalUrl(req, tool.path);
    const headers = {};
    if (req.headers["payment-authorization"]) headers["payment-authorization"] = req.headers["payment-authorization"];
    else headers["authorization"] = String(req.headers.authorization);
    if (req.headers["receipt-proof"]) headers["receipt-proof"] = req.headers["receipt-proof"];
    if (req.headers["payment-nonce"]) headers["payment-nonce"] = req.headers["payment-nonce"];
    const result = await charge(new Request(url, { method: allowedMethodOf(tool), headers }));
    // mppx manual-mode result has NO `verified` field: success is status 200,
    // failure is status 402 with a rebuilt challenge for retry.
    if (result.status === 402) {
      let detail = "";
      try {
        detail = typeof result.challenge?.text === "function"
          ? await result.challenge.text()
          : JSON.stringify(result.challenge ?? null)?.slice(0, 400) ?? "";
      } catch { detail = "challenge read failed"; }
      if (String(env.TEMPO_DEBUG || "") === "on") console.error("verifyTempoPayment: not verified status=", result.status, "detail=", detail, "keys=", Object.keys(result).join(","));
      return { ok: false, error: "tempo_payment_invalid", detail: detail.slice(0, 300) };
    }
    const identity = result.identity || null;
    const payer = (identity && (identity.address || identity.subject || identity.account)) || result.payer || result.source || null;
    return {
      ok: true,
      payer: payer ? String(payer) : "tempo-payer",
      receipt: typeof result.receipt === "object" ? result.receipt : null,
      log: { billed: "tempo-charge", network: `tempo:${TEMPO_CHAIN_ID}`, amount: amountDecimal(tool) },
    };
  } catch (e) {
    if (String(env.TEMPO_DEBUG || "") === "on") console.error("verifyTempoPayment:", String((e && (e.stack || e.message)) || e).slice(0, 400));
    return { ok: false, error: "tempo_verify_error", detail: String(e && e.message || e).slice(0, 200) };
  }
}

// Non-mutating pre-check (no broadcast, no settlement): verifies the credential's
// challenge HMAC, expiry, realm and route binding, then the Tempo method's own
// validation. Called BEFORE tool.run() so an invalid credential cannot trigger
// upstream work. The real settlement stays in verifyTempoPayment() after a
// successful result.
export async function precheckTempoPayment(tool, req, env) {
  try {
    const rail = railFor(env);
    if (!rail) return null;
    const cred =
      req.headers["payment-authorization"] ||
      (/^Payment\s/i.test(String(req.headers["authorization"] || "")) ? req.headers.authorization : "");
    if (!cred) return null;
    const header = String(cred);
    let decoded;
    try { decoded = Credential.deserialize(header); } catch { return { ok: false, error: "tempo_payment_invalid" }; }
    if (!decoded || !decoded.challenge || decoded.challenge.method !== "tempo") return { ok: false, error: "tempo_payment_invalid" };
    // No realm/request options: passing them makes mppx rebuild the route challenge
    // without this tool's amount. The realm is checked explicitly below.
    await rail.mppx.validateCredential(header);
    // Route binding: the signed challenge must be for this tool's amount, currency and recipient.
    if (decoded.challenge.realm !== String(env.MPP_REALM || "sipiteno.com")) return { ok: false, error: "tempo_payment_invalid", detail: "challenge realm mismatch" };
    const rq = decoded.challenge.request || {};
    const currency = String(env.TEMPO_CURRENCY || TEMPO_USDC_DEFAULT);
    if (String(rq.amount ?? "") !== String(tool.priceAtomic) && String(rq.amount ?? "") !== String(amountDecimal(tool))) return { ok: false, error: "tempo_payment_invalid", detail: "challenge amount mismatch" };
    if (String(rq.currency || "").toLowerCase() !== currency.toLowerCase()) return { ok: false, error: "tempo_payment_invalid", detail: "challenge currency mismatch" };
    if (String(rq.recipient || "").toLowerCase() !== String(rail.recipient).toLowerCase()) return { ok: false, error: "tempo_payment_invalid", detail: "challenge recipient mismatch" };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "tempo_payment_invalid", detail: String((e && e.message) || e).slice(0, 200) };
  }
}

function allowedMethodOf(tool) {
  return tool.method === "POST" ? "POST" : "GET";
}

// B6 17 Dec: presence-only check (no charge, no settle). Lets the caller run the
// tool first and settle the MPP credential only after a successful response.
export function hasTempoCredential(req) {
  const auth = String((req && req.headers && req.headers.authorization) || "");
  return Boolean(
    (req && req.headers && req.headers["payment-authorization"]) ||
      /^Payment\s/i.test(auth)
  );
}
