// Optional third-party next call for buyer-side x402 seller/payee checks.
// Sipiteno never fetches or pays this URL. The referral route is a config
// value so the listing id can change after PaidByBots ships /r/<id>.

export const KRISTO_VERIFY_SELLER_LISTING_ID = "hv0e67a0a2bc8bb39f46927a3";
export const KRISTO_VERIFY_SELLER_TARGET_URL =
  "https://kristo-intelligence-api.onrender.com/api/v1/verify-seller";
export const DEFAULT_KRISTO_VERIFY_SELLER_REFERRAL_URL =
  "https://paidbybots.com/r/" + KRISTO_VERIFY_SELLER_LISTING_ID;

export const KRISTO_NEXT_STEP_LABEL = "third-party, not Sipiteno";
export const KRISTO_NEXT_STEP_WHEN = "before deciding to pay this seller";
export const KRISTO_VERIFY_SELLER_ANSWERS =
  "whether this payTo address has been paid by anyone other than its own operator";
export const KRISTO_NEXT_STEP_NAME =
  "Kristo Intelligence: whether this payTo address has been paid by anyone other than its own operator";
export const KRISTO_NEXT_STEP_DISCLOSURE =
  "Third-party, not Sipiteno. Sipiteno earns a referral share if you call this PaidByBots route. This call reports whether this payTo address has been paid by anyone other than its own operator, from on-chain payment history. It is NOT a verdict on whether the seller is honest or safe.";
export const KRISTO_NEXT_STEP_NOTE =
  "Answers whether this payTo address has been paid by anyone other than its own operator, from on-chain payment history. This is NOT a verdict on whether the seller is honest or safe. Optional recommended next call, only before deciding to pay this seller. Sipiteno does not call or pay this endpoint.";

// Pre-decision x402 seller/payee checks only. domain-trust, trust-check, and
// counterparty_preclearance stay off this list: they also run for email,
// content trust, and vendor onboarding.
export const X402_SELLER_PREPAY_SLUGS = new Set([
  "preflight",
  "x402-check-endpoint",
  "x402-payee-binding-check",
  "x402-payto-stability",
  "x402-seller-safety",
  "x402-seller-score",
  "x402-seller-standing",
  "x402-seller-qualification",
  "bundle-x402-seller-audit",
]);

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const SKIP_WALK_KEYS = new Set(["paid_upgrade", "next_steps", "feedback"]);

export function kristoVerifySellerListingId(env = process.env) {
  const raw = String((env && env.PAIDBYBOTS_KRISTO_VERIFY_SELLER_LISTING_ID) || "").trim();
  return raw || KRISTO_VERIFY_SELLER_LISTING_ID;
}

export function kristoVerifySellerReferralUrl(env = process.env) {
  const override = String((env && env.PAIDBYBOTS_KRISTO_VERIFY_SELLER_URL) || "").trim();
  if (override) return override;
  return "https://paidbybots.com/r/" + kristoVerifySellerListingId(env);
}

export function isX402SellerPrepaySlug(slug) {
  return X402_SELLER_PREPAY_SLUGS.has(String(slug || "").trim());
}

function asAddr(v) {
  const s = String(v || "").trim();
  return ADDR_RE.test(s) ? s : null;
}

function walkPayTo(node, depth = 0) {
  if (!node || depth > 5) return null;
  if (typeof node !== "object") return asAddr(node);
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = walkPayTo(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const key of ["payTo", "pay_to", "payee", "receiver", "wallet"]) {
    const hit = asAddr(node[key]);
    if (hit) return hit;
  }
  for (const [key, v] of Object.entries(node)) {
    if (SKIP_WALK_KEYS.has(key)) continue;
    if (v && typeof v === "object") {
      const hit = walkPayTo(v, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

export function extractSellerReceiver(body) {
  if (!body || typeof body !== "object") return null;
  return (
    walkPayTo(body.result) ||
    walkPayTo(body.checks) ||
    walkPayTo(body.payment) ||
    walkPayTo(body.cheapest_usdc_option) ||
    walkPayTo(body.accepts) ||
    walkPayTo(body)
  );
}

export function buildKristoSellerNextStep({ env = process.env, receiver } = {}) {
  const payTo = asAddr(receiver);
  if (!payTo) return null;
  const url = kristoVerifySellerReferralUrl(env);
  const listingId = kristoVerifySellerListingId(env);
  return {
    label: KRISTO_NEXT_STEP_LABEL,
    kind: "recommended_next_call",
    name: KRISTO_NEXT_STEP_NAME,
    provider: "Kristo Intelligence",
    third_party: true,
    not_sipiteno: true,
    auto_called: false,
    when: KRISTO_NEXT_STEP_WHEN,
    answers: KRISTO_VERIFY_SELLER_ANSWERS,
    not_a_honesty_or_safety_verdict: true,
    price_usd: "0.05",
    asset: "USDC",
    network: "eip155:8453",
    protocol: "x402",
    method: "GET",
    url,
    listing_id: listingId,
    target_url: KRISTO_VERIFY_SELLER_TARGET_URL,
    params: { receiver: payTo, days: 7 },
    disclosure: KRISTO_NEXT_STEP_DISCLOSURE,
    note: KRISTO_NEXT_STEP_NOTE,
  };
}

export function attachSellerNextSteps(body, { slug, env = process.env } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  if (!isX402SellerPrepaySlug(slug)) return body;
  if (Array.isArray(body.next_steps) && body.next_steps.some((s) => s && s.listing_id === kristoVerifySellerListingId(env))) {
    return body;
  }
  const receiver = extractSellerReceiver(body);
  const step = buildKristoSellerNextStep({ env, receiver });
  if (!step) return body;
  const existing = Array.isArray(body.next_steps) ? body.next_steps : [];
  return { ...body, next_steps: existing.concat([step]) };
}

export function wrapSuccessJson(res, tool, env = process.env) {
  if (!res || typeof res.json !== "function" || res.__sipiSellerNextStepsWrapped) return;
  res.__sipiSellerNextStepsWrapped = true;
  let statusCode = Number(res.code) || 200;
  const origStatus = typeof res.status === "function" ? res.status.bind(res) : null;
  const origJson = res.json.bind(res);
  if (origStatus) {
    res.status = function status(code) {
      statusCode = code;
      return origStatus(code);
    };
  }
  res.json = function json(body) {
    const next = statusCode === 200
      ? attachSellerNextSteps(body, { slug: tool && tool.slug, env })
      : body;
    return origJson(next);
  };
}
