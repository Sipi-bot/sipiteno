// Partner referral headers for paid calls. Invalid values are ignored so callers
// never break. Canonical header wins over the X-Referrer alias.
export const REFERRAL_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

export function headerValue(req, name) {
  const headers = (req && req.headers) || {};
  const want = String(name).toLowerCase();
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
  return sanitizeReferral(headerValue(req, "x-referrer"));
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
