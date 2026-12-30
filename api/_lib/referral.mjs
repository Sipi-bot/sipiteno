// Partner referral headers for paid calls. Invalid values are ignored so callers
// never break. Canonical header wins over the X-Referrer alias.
// Attribution spec (also covers the signed receipt returned on paid success):
// https://paidbybots.com/attribution-spec
export const REFERRAL_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;
export const ATTRIBUTION_SPEC_URL = "https://paidbybots.com/attribution-spec";
export const SIGNED_RECEIPT_SPEC_URL = ATTRIBUTION_SPEC_URL;
export const ATTRIBUTION_HEADERS = ["X-PaidByBots-Ref", "X-Sipi-Referral"];

export function headerValue(req, name) {
  const headers = (req && req.headers) || {};
  const want = String(name).toLowerCase();
  // Web Headers (middleware Request) expose .get(); Node req.headers is a plain object.
  if (typeof headers.get === "function") return String(headers.get(want) || "");
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === want) {
      return Array.isArray(v) ? String(v[0] || "") : String(v || "");
    }
  }
  return "";
}

export function sanitizeReferral(raw) {
  const value = String(raw || "").trim().toLowerCase();
  if (!value) return null;
  return REFERRAL_RE.test(value) ? value : null;
}

export function parseReferral(req) {
  const canonical = sanitizeReferral(headerValue(req, "x-sipi-referral"));
  if (canonical) return canonical;
  const paidByBots = sanitizeReferral(headerValue(req, "x-paidbybots-ref"));
  if (paidByBots) return paidByBots;
  return sanitizeReferral(headerValue(req, "x-referrer"));
}

// Capture both attribution headers. Only sanitized values (REFERRAL_RE) are
// ever echoed or logged, so a caller cannot inject header bytes, markup, or a
// secret-looking blob into responses, receipts, or attribution logs.
export function parseAttributionHeaders(req) {
  const paidbybots_ref = sanitizeReferral(headerValue(req, "x-paidbybots-ref"));
  const sipi_referral = sanitizeReferral(headerValue(req, "x-sipi-referral"));
  const captured = {};
  if (paidbybots_ref) captured.paidbybots_ref = paidbybots_ref;
  if (sipi_referral) captured.sipi_referral = sipi_referral;
  return { captured, referrer: parseReferral(req) };
}

// Presence-only request fields for the call log. The marker is the sanitized
// referral value already echoed on 402s (never raw header bytes). For payment
// headers we record only which header name was present, never its value: the
// signed authorization must not land in logs. This lets an unpaid marker test
// be matched in our own log (route, time, status, marker, payment absent).
export function requestLogFields(req) {
  if (!req || !req.headers) return { marker: null, payment_header_present: null, payment_header_name: null };
  const name = headerValue(req, "payment-signature").trim()
    ? "payment-signature"
    : headerValue(req, "x-payment").trim()
      ? "x-payment"
      : null;
  return { marker: parseReferral(req), payment_header_present: Boolean(name), payment_header_name: name };
}

// Body field for 402 challenges. Additive next to the x402 v2 fields; the
// PAYMENT-REQUIRED header blob stays protocol-only and unchanged in shape.
export function attributionEcho(req) {
  const { captured, referrer } = parseAttributionHeaders(req);
  return {
    supported: true,
    spec: ATTRIBUTION_SPEC_URL,
    signed_receipt_spec: SIGNED_RECEIPT_SPEC_URL,
    headers: ATTRIBUTION_HEADERS,
    captured,
    referrer,
    note: "Send X-PaidByBots-Ref and/or X-Sipi-Referral on the paid call. Unpaid 402 echoes sanitized values in response headers and body.attribution. Paid success logs the referrer and may return a signed receipt.",
  };
}

// Response headers echoing the captured values under their request names.
export function attributionResponseHeaders(req) {
  const { captured } = parseAttributionHeaders(req);
  const out = { "X-Attribution-Spec": ATTRIBUTION_SPEC_URL };
  if (captured.paidbybots_ref) out["X-PaidByBots-Ref"] = captured.paidbybots_ref;
  if (captured.sipi_referral) out["X-Sipi-Referral"] = captured.sipi_referral;
  return out;
}

export function railFromNetwork(network, billed) {
  const n = String(network || "").toLowerCase();
  const b = String(billed || "").toLowerCase();
  if (b === "card-paid" || n === "card" || n === "stripe-key") return "stripe-key";
  if (b === "prepaid-paid" || n === "prepaid") return "prepaid";
  if (n.includes("tempo") || n === "mpp-tempo" || b.startsWith("tempo")) return "mpp-tempo";
  if (n === "eip155:56" || n === "bsc-usdc") return "bsc-usdc";
  if (n === "xrpl:0" || n === "xrpl") return "xrpl";
  return "base-usdc";
}

export function amountUsdFromLabel(label) {
  const raw = String(label == null ? "" : label).replace(/[^0-9.]/g, "");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(Math.min(6, (raw.split(".")[1] || "").length || 0)).replace(/\.?0+$/, "") || "0";
}

export function revSharePct(partner) {
  return partner === "macaroon-network" ? 20 : 15;
}
