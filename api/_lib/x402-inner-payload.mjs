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
// Signed values are preserved exactly (no conversion, lowercasing, reordering
// or defaulting); missing fields stay missing. Any other buyer-controlled
// field is dropped at every nesting level, and objects or arrays found where
// a scalar is expected are dropped (inner arrays are never forwarded).
export function sanitizeInnerPaymentPayload(inner) {
  if (!inner || typeof inner !== "object" || Array.isArray(inner)) return undefined;
  const out = {};
  // scheme and network belong to the outer paymentPayload, where each handler
  // sets them from the server's payment requirements. Drop inner copies.
  if (typeof inner.signature === "string" && inner.signature) out.signature = inner.signature;
  const auth = pickScalars(inner.authorization, ["from", "to", "value", "validAfter", "validBefore", "nonce"]);
  if (auth) out.authorization = auth;
  const p2 = inner.permit2Authorization;
  if (p2 && typeof p2 === "object" && !Array.isArray(p2)) {
    const permit = {};
    const permitted = pickScalars(p2.permitted, ["token", "amount"]);
    if (permitted) permit.permitted = permitted;
    Object.assign(permit, pickScalars(p2, ["from", "spender", "nonce", "deadline"]) || {});
    const witness = pickScalars(p2.witness, ["to", "validAfter"]);
    if (witness) permit.witness = witness;
    if (Object.keys(permit).length) out.permit2Authorization = permit;
  }
  return Object.keys(out).length ? out : undefined;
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
