// Shared sanitizer for the buyer-controlled inner payment payload
// (paymentPayload.payload) forwarded to x402 facilitators on verify, settle
// and fallback. Forwarding it unchanged would let a buyer smuggle arbitrary
// metadata (nested at any level) into facilitator calls. Instead we forward
// ONLY the signed fields the facilitator needs, for the two standard x402
// exact EVM formats:
//   - EIP-3009 (Base, Celo): signature + authorization
//     { from, to, value, validAfter, validBefore, nonce }
//   - Permit2 (BSC, Base): signature + permit2Authorization
//     { permitted { token, amount }, from, spender, nonce, deadline,
//       witness { to, validAfter } }
// When the caller passes the selected rail's inner scheme (innerSchemeForRequirements)
// only the authorization format that rail advertises is forwarded: BSC forwards
// permit2Authorization only, Celo forwards authorization only, Base accepts
// either format alone but if BOTH are present neither is forwarded (never both).
// Signed values are preserved exactly (no conversion, lowercasing, reordering
// or defaulting); missing fields stay missing. Any other buyer-controlled
// field is dropped at every nesting level, and objects or arrays found where
// a scalar is expected are dropped (inner arrays are never forwarded).

// Maps the server's selected payment requirements to the inner authorization
// format its rail advertises. Base (eip155:8453) accepts both EIP-3009 (its
// default) and Permit2, so it maps to "either"; a Permit2 transfer method on
// any network maps to "permit2".
export function innerSchemeForRequirements(reqs) {
  const network = reqs && typeof reqs === "object" ? String(reqs.network || "") : "";
  if (reqs && reqs.extra && reqs.extra.assetTransferMethod === "permit2") return "permit2";
  if (network === "eip155:56") return "permit2";
  if (network === "eip155:42220") return "eip3009";
  if (network === "eip155:8453") return "either";
  return "either";
}

export function sanitizeInnerPaymentPayload(inner, scheme) {
  if (!inner || typeof inner !== "object" || Array.isArray(inner)) return undefined;
  const out = {};
  // scheme and network belong to the outer paymentPayload, where each handler
  // sets them from the server's payment requirements. Drop inner copies.
  if (typeof inner.signature === "string" && inner.signature) out.signature = inner.signature;
  const auth = pickScalars(inner.authorization, ["from", "to", "value", "validAfter", "validBefore", "nonce"]);
  const p2raw = inner.permit2Authorization;
  // An object with no allowed scalar fields is treated as absent.
  const p2 = p2raw && typeof p2raw === "object" && !Array.isArray(p2raw) ? buildPermit2(p2raw) : undefined;
  // Rail scheme whitelist: forward only the format the selected rail accepts.
  // "either" (Base) forwards whichever single format is present; if both are
  // present, forward neither (a buyer should never hold both for one payment).
  if (scheme === "eip3009") {
    if (auth) out.authorization = auth;
  } else if (scheme === "permit2") {
    if (p2) out.permit2Authorization = p2;
  } else if (auth && p2) {
    // mixed formats: forward neither authorization
  } else {
    if (auth) out.authorization = auth;
    if (p2) out.permit2Authorization = p2;
  }
  return Object.keys(out).length ? out : undefined;
}

function buildPermit2(p2) {
  const permit = {};
  const permitted = pickScalars(p2.permitted, ["token", "amount"]);
  if (permitted) permit.permitted = permitted;
  Object.assign(permit, pickScalars(p2, ["from", "spender", "nonce", "deadline"]) || {});
  const witness = pickScalars(p2.witness, ["to", "validAfter"]);
  if (witness) permit.witness = witness;
  return Object.keys(permit).length ? permit : undefined;
}

// Copies only own enumerable scalar (string/number/boolean/null-free) fields
// from src that are in the allowlist. Anything else (objects, arrays, extra
// keys, non-plain values) is dropped. Returns undefined when nothing survives.
function pickScalars(src, allow) {
  if (!src || typeof src !== "object" || Array.isArray(src)) return undefined;
  const out = {};
  for (const k of allow) {
    if (!(k in src)) continue;
    const v = src[k];
    const t = typeof v;
    if (t === "string" || t === "number") out[k] = v;
    // bigint is not JSON-serializable through fetch anyway; anything else
    // (object/array/undefined/function) is buyer-controlled structure -> drop.
  }
  return Object.keys(out).length ? out : undefined;
}
