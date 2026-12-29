// x402-method-fit: premium verdict on "can GET-first agents see my x402 wall?"
// Paid agents probe with GET first (the x402 discovery convention): a wall that
// answers GET with a bare 405 (POST-only) is invisible to them and silently
// loses buyers. This verdict GET-probes the endpoint, reads the 402 challenge
// (body accepts[], PAYMENT-REQUIRED blob, WWW-Authenticate - shared parser with
// near-rail-fit), and grades what the evidence shows about method reachability.
// Free preview at /api/x402/x402-method-fit-preview returns the same shape with
// the verdict redacted. Charged only when the endpoint answers over HTTP.
// Positioning: a reachability verdict against fetched evidence - NOT formal
// verification and NOT an audit of the seller's business.
import { guardedFetch } from "../ssrf-guard.mjs";
import { extractRequirements } from "./near-rail-fit.mjs";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) sipiteno-x402-method-fit/1.0", Accept: "application/json,*/*" };

// Method-not-allowed families: the endpoint exists but GET buyers get nothing.
const BLOCKED_STATUS = new Set([405, 501]);

function isEvm(p) { return /^0x[a-fA-F0-9]{40}$/.test(String(p || "")); }

// Pure verdict composition - unit-tested offline. evidence: null or {status, source, req, acceptsCount, x402Version}
export function methodFit({ url }, evidence, now = Date.now()) {
  const meta = {
    checked_at: new Date(now).toISOString(),
    source: "Live GET probe of the seller endpoint (402 challenge)",
    formula_note: "verdicts: method_fit (GET probe hits a 402 wall whose challenge agents can quote), method_partial (GET hits a 402 wall but the challenge is not parsable), method_blocked (GET answers 405/501 - the wall exists but GET-first agents never see it), no_wall (endpoint answers but is not x402-monetized on GET), unverifiable (endpoint unreachable). Positioning: reachability verdict from fetched evidence, not formal verification.",
    positioning_note: "This is a reachability verdict based on fetched evidence only - not formal verification and not an audit.",
  };
  const finish = (verdict, confidence, criteria, actions, extra = {}) => ({
    url, verdict, confidence, criteria, actions, ...extra, ...meta,
    headline: `x402-method-fit: ${verdict}${extra.get_status ? ` - GET answered HTTP ${extra.get_status}` : ""}${extra.get_status === 405 ? " (POST-only wall: GET-first agents never see your price)" : ""}`,
  });

  if (!evidence) {
    return finish("unverifiable", "low",
      [{ criterion: "endpoint_answers_get", status: "unverifiable", note: "endpoint did not answer the GET probe over HTTP; nothing else was checked" }],
      ["verify the endpoint URL is public and answers GET from outside your network"]);
  }

  const criteria = [];
  const actions = [];
  criteria.push({ criterion: "endpoint_answers_get", status: "verified", note: `HTTP ${evidence.status} received on GET` });

  // The core question: what does a GET-first buyer see?
  const blocked = BLOCKED_STATUS.has(evidence.status);
  criteria.push({
    criterion: "wall_visible_to_get_buyers",
    status: evidence.status === 402 ? "verified" : "failed",
    note: evidence.status === 402
      ? "GET answered 402 - a GET-first buyer reaches the wall and can start quoting"
      : blocked
        ? `GET answered HTTP ${evidence.status} (method not allowed) - the wall lives on another method, so GET-first agents (the x402 discovery convention) never see a price and leave silently`
        : "no 402 wall on GET - endpoint answered without monetization evidence",
  });
  if (evidence.status !== 402) {
    if (blocked) {
      actions.push("return the same x402 402 challenge on GET too (GET can quote the price without processing payment), or declare the POST-only method explicitly in /.well-known/x402 and your discovery surfaces so agents POST first");
    } else {
      actions.push("monetize the endpoint with an x402 402 wall before method reachability matters");
    }
    return finish(blocked ? "method_blocked" : "no_wall", "high", criteria, actions, { get_status: evidence.status, challenge_source: null });
  }

  const hasChallenge = Boolean(evidence.source);
  criteria.push({
    criterion: "challenge_parsable_on_get",
    status: hasChallenge ? "verified" : "partial",
    note: hasChallenge
      ? `challenge read from ${evidence.source}${evidence.acceptsCount ? ` (${evidence.acceptsCount} accept${evidence.acceptsCount > 1 ? "s" : ""} advertised)` : ""}`
      : "402 arrived but no parsable x402 requirements (no challenge body accepts[], no PAYMENT-REQUIRED blob, no x402 WWW-Authenticate) - buyers cannot quote",
  });
  if (!hasChallenge) {
    actions.push("emit a standard x402 challenge on the 402: x402Version + accepts[] (or a PAYMENT-REQUIRED blob / x402 WWW-Authenticate) so GET-first buyers can quote");
    return finish("method_partial", "medium", criteria, actions, { get_status: evidence.status, challenge_source: null });
  }

  // Completeness of the quoted terms (not a cross-chain audit - method-fit only
  // checks the buyer can actually quote from what GET returns).
  const req = evidence.req || {};
  const complete = ["scheme", "amount", "payTo"].every((k) => req[k] != null && String(req[k]).length > 0)
    && isEvm(req.payTo)
    && Number.isFinite(Number(req.amount)) && Number(req.amount) > 0;
  criteria.push({
    criterion: "quoted_terms_complete",
    status: complete ? "verified" : "partial",
    note: complete
      ? `scheme "${req.scheme}", amount "${req.amount}" and a well-formed payTo are all quotable from the GET challenge`
      : "challenge is present but at least one quote field (scheme, amount, payTo as a 0x+40hex address) is missing or malformed on accepts[0]",
  });
  if (!complete) actions.push("complete accepts[0]: scheme, a positive amount, and payTo as a 0x + 40 hex-char address - GET buyers quote from these fields before any POST");

  return finish("method_fit", complete ? "high" : "medium", criteria, actions, {
    get_status: evidence.status,
    challenge_source: evidence.source,
    x402_version: evidence.x402Version,
  });
}

export const methodFitTool = {
  slug: "x402-method-fit",
  path: "/api/x402/x402-method-fit",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 Method Fit",
  tags: ["x402", "method", "get", "post", "verdict", "reachability", "payments", "agents", "base", "usdc"],
  description:
    "Premium verdict for x402 sellers: a live GET probe grades whether GET-first agents (the x402 discovery convention) can see your 402 wall. Catches POST-only walls that answer bare 405 on GET and silently lose buyers. Reads the challenge from accepts[], PAYMENT-REQUIRED blob and WWW-Authenticate, returns method_fit / method_partial / method_blocked with exact fixes. $0.05 USDC on Base. Free preview at /api/x402/x402-method-fit-preview. Charged only when the endpoint answers.",
  params: {
    url: { type: "string", description: "Public HTTPS URL of the x402 endpoint to probe, e.g. https://example.com/api/paid" },
  },
  required: ["url"],
  exampleQuery: { url: "https://example.com/api/paid" },
  method: "GET",
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" }, verdict: { type: "string" }, confidence: { type: "string" },
      get_status: { type: ["number", "null"] }, challenge_source: { type: ["string", "null"] }, x402_version: { type: ["number", "null"] },
      criteria: { type: "array" }, actions: { type: "array" },
      checked_at: { type: "string" }, headline: { type: "string" }, source: { type: "string" },
      formula_note: { type: "string" }, positioning_note: { type: "string" },
    },
    required: ["url", "verdict", "confidence", "criteria", "actions", "checked_at", "headline"],
  },
  outputExample: {
    url: "https://example.com/api/paid", verdict: "method_blocked", confidence: "high",
    get_status: 405, challenge_source: null,
    criteria: [
      { criterion: "endpoint_answers_get", status: "verified", note: "HTTP 405 received on GET" },
      { criterion: "wall_visible_to_get_buyers", status: "failed", note: "GET answered HTTP 405 (method not allowed) - the wall lives on another method, so GET-first agents (the x402 discovery convention) never see a price and leave silently" },
    ],
    actions: ["return the same x402 402 challenge on GET too (GET can quote the price without processing payment), or declare the POST-only method explicitly in /.well-known/x402 and your discovery surfaces so agents POST first"],
    checked_at: "2026-12-29T21:00:00.000Z",
    headline: "x402-method-fit: method_blocked - GET answered HTTP 405 (POST-only wall: GET-first agents never see your price)",
    source: "Live GET probe of the seller endpoint (402 challenge)",
    formula_note: "verdicts: method_fit / method_partial / method_blocked / no_wall / unverifiable. Positioning: reachability verdict from fetched evidence, not formal verification.",
    positioning_note: "This is a reachability verdict based on fetched evidence only - not formal verification and not an audit.",
  },
  validate(v) {
    const raw = String((v || {}).url || "").trim();
    if (!raw) return { ok: false, error: "URL_REQUIRED (public https url of the x402 endpoint)" };
    if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(raw)) return { ok: false, error: "URL_INVALID (must be an https url)" };
    return { ok: true, value: { url: raw } };
  },
  async run(_q, { fetch: fetchImpl } = {}) {
    const q = _q || {};
    let res;
    try {
      res = await (fetchImpl || guardedFetch)(q.url, { headers: UA }, fetchImpl ? { deadlineMs: 5000 } : undefined);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/blocked|private|Private/.test(msg)) return { ok: false, status: 400, error: "url_blocked_by_ssrf_guard", note: "no payment was taken", charged: false };
      if (/timeout/.test(msg)) return { ok: false, status: 504, error: "endpoint_timeout", note: "no payment was taken", charged: false };
      return { ok: false, status: 502, error: "endpoint_unreachable", note: msg.slice(0, 120), charged: false };
    }
    let bodyText = "";
    try { bodyText = (await res.text()).slice(0, 60000); } catch {}
    const contentType = (res.headers.get("content-type") || "").split(";")[0];
    const ev = extractRequirements({
      status: res.status,
      bodyText,
      contentType,
      payRequiredB64: res.headers.get("payment-required") || "",
      wwwAuthenticate: res.headers.get("www-authenticate") || "",
    });
    return { ok: true, result: methodFit(q, ev) };
  },
};
