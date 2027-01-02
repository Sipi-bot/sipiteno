// agent-pay-guard: bundled pre-payment guard for agents about to pay an x402 endpoint.
// Composes existing checks instead of re-implementing them:
//  - trust-check (endpointTrustTool): 402 challenge, Bazaar/PayAPI signals, OFAC snapshot of payTo, price vs max_usd
//  - domain-trust (domainTrustTool): RDAP domain age, DNS, SPF/DMARC, allow/review/block
//  - x402-ssl-expiry-verdict (sslExpiryVerdictTool): TLS certificate validity
//  - preflight parser (analyse402) for the 402 header, and identity-binding collectPayTos for /.well-known/x402
// Returns verdict allow | review | block. Fails closed (ok:false, charged:false) when the target cannot be checked.
import { guardedFetch, parsePublicUrl } from "./net.mjs";
import { analyse402 } from "./preflight.mjs";
import { endpointTrustTool } from "./endpoint-trust.mjs";
import { domainTrustTool } from "./domain-trust.mjs";
import { sslExpiryVerdictTool } from "./x402-ssl-expiry-verdict.mjs";
import { collectPayTos } from "./x402-identity-binding.mjs";
import { runSub, hostFromUrl, signReceipt } from "./bundle-run.mjs";

const YOUNG_DOMAIN_DAYS = 30;

async function readWellKnownPayTos(origin, deps) {
  const fetchImpl = guardedFetch.bind(null);
  for (const path of ["/.well-known/x402", "/.well-known/x402.json"]) {
    try {
      const { response } = await fetchImpl(origin + path, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) }, { fetch: deps && deps.fetch, lookup: deps && deps.lookup });
      if (response.status !== 200) continue;
      const json = await response.json().catch(() => null);
      if (!json || typeof json !== "object") continue;
      const list = [...new Set(collectPayTos(json).map((a) => a.toLowerCase()))];
      return { status: "ok", url: origin + path, pay_tos: list };
    } catch { /* try next */ }
  }
  return { status: "missing", url: origin + "/.well-known/x402", pay_tos: [] };
}

async function readChallenge(url, method, deps) {
  const headers0 = { Accept: "application/json", "User-Agent": "SipitenoAgentPayGuard/1.0 (+https://sipiteno.com; read-only, never pays)" };
  const attempt = (m) => guardedFetch(url, m === "POST"
    ? { method: "POST", headers: { ...headers0, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(5000) }
    : { method: "GET", headers: headers0, signal: AbortSignal.timeout(5000) }, { fetch: deps && deps.fetch, lookup: deps && deps.lookup });
  let fetched;
  let used = method || "GET";
  try {
    fetched = await attempt(used);
    if (!method && [404, 405].includes(fetched.response.status)) {
      const second = await attempt("POST");
      if (second.response.status === 402 || ![404, 405].includes(second.response.status)) { fetched = second; used = "POST"; }
    }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 120) };
  }
  const headers = {};
  fetched.response.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  const bodyText = (await fetched.response.text()).slice(0, 200000);
  return { ok: true, status: fetched.response.status, finalUrl: fetched.finalUrl, method: used, analysis: analyse402({ status: fetched.response.status, headers, bodyText }) };
}

export function decideGuard({ trust, domain, tls, challenge, wellKnown, maxUsd }) {
  const block = [];
  const review = [];
  const info = [];
  const a = challenge.analysis;
  const accepts = Array.isArray(a.accepts) ? a.accepts : [];
  const priced = accepts.filter((x) => x.asset_is_usdc && typeof x.price_usd === "number");
  const best = priced.length ? priced.reduce((m, x) => (x.price_usd < m.price_usd ? x : m)) : accepts[0] || null;
  const price = best && typeof best.price_usd === "number" ? best.price_usd : null;
  const payTo = best ? best.pay_to : null;

  if (challenge.status !== 402) block.push("target_did_not_return_402");
  else if (!accepts.length) block.push("402_without_payment_options");
  if (accepts.length && !payTo) block.push("402_missing_pay_to");
  if (maxUsd != null && price != null && price > maxUsd) block.push("price_above_max_usd");
  if (maxUsd != null && accepts.length && price == null) review.push("price_not_in_usdc_cannot_compare_to_max_usd");

  let payToMatches = null;
  if (wellKnown.status === "ok" && wellKnown.pay_tos.length && payTo) {
    payToMatches = wellKnown.pay_tos.includes(String(payTo).toLowerCase());
    if (!payToMatches) block.push("pay_to_differs_from_well_known_x402");
  } else {
    review.push("well_known_x402_missing");
  }
  if (wellKnown.status === "ok" && wellKnown.pay_tos.length && payToMatches &&
      accepts.some((x) => /^0x[0-9a-fA-F]{40}$/.test(String(x.pay_to || "")) && !wellKnown.pay_tos.includes(String(x.pay_to).toLowerCase()))) {
    block.push("another_payment_option_pay_to_differs_from_well_known_x402");
  }

  if (trust.status === "ok") {
    if (trust.result.verdict === "block") block.push("trust_check_block");
    else if (trust.result.verdict === "warn") review.push("trust_check_warn");
    if (trust.result.sanctions && trust.result.sanctions.match) block.push("pay_to_on_ofac_snapshot");
  }
  if (domain.status === "ok") {
    if (domain.result.verdict === "block") block.push("domain_trust_block");
    else if (domain.result.verdict === "review") review.push("domain_trust_review");
    if (typeof domain.result.age_days === "number" && domain.result.age_days < YOUNG_DOMAIN_DAYS && !review.includes("domain_trust_review")) review.push("domain_registered_under_30_days_ago");
  }
  let tlsValid = null;
  if (tls.status === "ok") {
    tlsValid = tls.result.verdict !== "expired";
    if (tls.result.verdict === "expired") block.push("tls_certificate_expired");
    else if (tls.result.verdict === "warn") review.push("tls_certificate_expires_soon");
  } else {
    tlsValid = false;
    block.push("tls_handshake_failed");
  }
  const verdict = block.length ? "block" : review.length ? "review" : "allow";
  const risk = Math.min(100, block.length * 50 + review.length * 25);
  return { verdict, risk_score: risk, reasons: { block, review, info }, price_usd: price, pay_to: payTo, pay_to_matches_well_known: payToMatches, within_max_usd: maxUsd == null || price == null ? null : price <= maxUsd, tls_valid: tlsValid };
}

export const agentPayGuardTool = {
  slug: "agent-pay-guard",
  path: "/api/x402/agent-pay-guard",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Agent Pay Guard",
  tags: ["x402", "payments", "ai-agents", "preflight", "trust", "guard"],
  description:
    "Before an AI agent pays an x402 endpoint, get one allow / review / block verdict. Combines Sipiteno's trust check, domain-trust (domain age, DNS), TLS certificate check and 402 header validation (payTo compared with the seller's /.well-known/x402, price compared with your max_usd). The target is never paid. $0.01 USDC; fails closed with $0 charged if the target cannot be checked. Free preview: /api/x402/agent-pay-guard-preview (10 checks per day per IP).",
  params: {
    url: { description: "The x402 endpoint URL the agent wants to pay (public http or https).", pattern: "^https?://" },
    max_usd: { description: "Optional price ceiling in USD per call; a higher quoted price gives block.", pattern: "^[0-9]+(\.[0-9]+)?$" },
    method: { description: "Optional: GET or POST.", enum: ["GET", "POST"] },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/vat-check", max_usd: "0.05" },
  outputExample: {
    verdict: "allow",
    risk_score: 12,
    target_url: "https://sipiteno.com/api/x402/vat-check",
    requested_price_usd: 0.002,
    max_usd: 0.05,
    within_max_usd: true,
    pay_to: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2",
    pay_to_matches_well_known: true,
    checks: { trust: "pass", domain_trust: "pass", tls: "pass", x402_headers: "pass" },
    reasons: { summary: "All checks passed; quoted payTo matches /.well-known/x402." },
    checked_at: "2027-01-02T09:00:00.000Z",
    receipt: { id: "0x", network: "eip155:8453" },
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["allow", "review", "block"] },
      risk_score: { type: "integer", minimum: 0, maximum: 100 },
      target_url: { type: "string" },
      requested_price_usd: { type: ["number", "null"] },
      max_usd: { type: ["number", "null"] },
      within_max_usd: { type: ["boolean", "null"] },
      pay_to: { type: ["string", "null"] },
      pay_to_matches_well_known: { type: ["boolean", "null"] },
      checks: { type: "object" },
      reasons: { type: "object" },
      checked_at: { type: "string" },
      receipt: { type: "object" },
    },
    required: ["verdict", "risk_score", "target_url", "reasons", "checked_at"],
  },
  validate(q) {
    const p = parsePublicUrl(q && q.url);
    if (!p.ok) return { ok: false, error: p.error || "invalid_url", hint: "pass ?url=https://host/path of a public x402 endpoint" };
    let maxUsd = null;
    if (q.max_usd != null && q.max_usd !== "") {
      maxUsd = Number(q.max_usd);
      if (!Number.isFinite(maxUsd) || maxUsd < 0 || maxUsd > 10000) return { ok: false, error: "invalid_max_usd", hint: "max_usd=0.05" };
    }
    const method = q.method ? String(q.method).toUpperCase() : null;
    if (method && !["GET", "POST"].includes(method)) return { ok: false, error: "invalid_method", hint: "method=GET or method=POST" };
    return { ok: true, value: { url: p.url.toString(), maxUsd, method } };
  },
  async run({ url, maxUsd, method }, deps = {}) {
    const host = hostFromUrl(url);
    const origin = new URL(url).origin;
    const httpsTarget = new URL(url).protocol === "https:";
    const [trust, domain, tls, challenge, wellKnown] = await Promise.all([
      runSub(endpointTrustTool, { url, ...(maxUsd != null ? { max_usd: String(maxUsd) } : {}), ...(method ? { method } : {}) }, deps, { timeoutMs: 12000, critical: true }),
      host ? runSub(domainTrustTool, { domain: host }, deps, { timeoutMs: 9000 }) : Promise.resolve({ status: "invalid", result: null }),
      httpsTarget && host ? runSub(sslExpiryVerdictTool, { host }, deps, { timeoutMs: 9000 }) : Promise.resolve({ status: "skipped", result: null }),
      readChallenge(url, method, deps),
      readWellKnownPayTos(origin, deps),
    ]);
    if (trust.status !== "ok") {
      const err = trust.error || "trust_check_unavailable";
      const status = trust.status === "invalid" ? 400 : /host_not_allowed/.test(err) ? 400 : 503;
      return { ok: false, status, error: err, charged: false, note: "the target could not be checked, so no payment was taken" };
    }
    if (!challenge.ok) {
      return { ok: false, status: /host_not_allowed/.test(challenge.error) ? 400 : 503, error: "endpoint_unreachable", charged: false, note: "the target could not be reached, so no payment was taken" };
    }
    if (domain.status !== "ok") {
      return { ok: false, status: 503, error: "domain_check_unavailable", charged: false, note: "domain-trust could not complete, so no payment was taken" };
    }
    const d = decideGuard({ trust, domain, tls: httpsTarget ? tls : { status: "ok", result: { verdict: "ok" } }, challenge, wellKnown, maxUsd });
    if (!httpsTarget) {
      d.reasons.review.push("target_does_not_use_https");
      if (d.verdict === "allow") d.verdict = "review";
      d.risk_score = Math.min(100, d.risk_score + 25);
      d.tls_valid = false;
    }
    const payload = {
      verdict: d.verdict,
      risk_score: d.risk_score,
      target_url: url,
      requested_price_usd: d.price_usd,
      max_usd: maxUsd,
      within_max_usd: d.within_max_usd,
      pay_to: d.pay_to,
      pay_to_matches_well_known: d.pay_to_matches_well_known,
      reasons: d.reasons,
    };
    return {
      ok: true,
      result: {
        ...payload,
        checks: {
          trust_check: { status: trust.status, verdict: trust.result.verdict, score: trust.result.score, http_status: trust.result.http_status },
          domain_trust: { status: domain.status, verdict: domain.result.verdict, age_days: domain.result.age_days, flags: domain.result.flags },
          tls: httpsTarget ? { status: tls.status, verdict: tls.result ? tls.result.verdict : null, days_left: tls.result ? tls.result.days_left : null, valid: d.tls_valid } : { status: "skipped", reason: "target is not https" },
          challenge_402: { http_status: challenge.status, method_used: challenge.method, accepts: (challenge.analysis.accepts || []).length },
          well_known_x402: { status: wellKnown.status, url: wellKnown.url, pay_tos: wellKnown.pay_tos },
        },
        checked_at: new Date().toISOString(),
        receipt: signReceipt(payload),
        disclaimer: "Automated technical pre-payment signals, not a financial or legal guarantee. The target endpoint was not paid.",
      },
    };
  },
};
