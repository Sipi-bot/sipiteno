// near-rail-fit: premium verdict on "can cross-chain buyers reach my x402 endpoint
// through the NEAR Intents scheme?" Official scheme (specs/schemes/exact/scheme_exact_nearintents.md,
// merged into x402-foundation/x402 on 21 Dec 2026) lets an agent pay from funds on one chain
// into the destination network the seller's wall declares, via a solver network.
// This verdict fetches the seller's endpoint, reads the 402 wall (challenge body accepts[],
// PAYMENT-REQUIRED blob, WWW-Authenticate), and grades what the evidence shows about
// cross-chain reachability. Free preview at /api/x402/near-rail-fit-preview returns the
// same shape with the verdict redacted. Charged only when the endpoint answers over HTTP.
// Positioning: a reachability/provenance verdict against fetched evidence - NOT formal
// verification and NOT an audit of the seller's business.
import { guardedFetch } from "../ssrf-guard.mjs";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) sipiteno-near-rail-fit/1.0", Accept: "application/json,*/*" };

// Networks the NEAR Intents solver network can settle into (USDC rails).
// Verified against the official scheme spec + NEAR Intents announcement (Dec 2026).
const INTENTS_SETTLEABLE = new Set([
  "base", "ethereum", "arbitrum", "optimism", "polygon", "avalanche", "bsc", "aurora", "near",
]);
const ALIASES = { "arbitrum-one": "arbitrum", "ethereum-mainnet": "ethereum", "base-mainnet": "base" };
const CHAIN_IDS = { "8453": "base", "1": "ethereum", "42161": "arbitrum", "10": "optimism", "137": "polygon", "43114": "avalanche", "56": "bsc" };
const EVM_ADDR = /^0x[a-fA-F0-9]{40}$/;
const USDC_ADDRS = { base: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", ethereum: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", arbitrum: "0xaf88d066e678a3c11e1941e6bbe68e287fc626d0", polygon: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", bsc: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580" };

function normNetwork(net) {
  let n = String(net || "").toLowerCase().trim();
  const eip = n.match(/^eip155:(\d+)$/);
  if (eip) n = CHAIN_IDS[eip[1]] || n;
  else if (CHAIN_IDS[n]) n = CHAIN_IDS[n];
  return ALIASES[n] || n;
}

// Extract the strongest available payment requirements from a 402 response.
// Priority: challenge JSON body accepts[] -> PAYMENT-REQUIRED base64 blob -> WWW-Authenticate params.
export function extractRequirements({ status, bodyText, contentType, payRequiredB64, wwwAuthenticate }) {
  if (status !== 402) return { status, source: null };
  // 1. challenge body (x402 v2: { x402Version, accepts: [...] })
  if (contentType && contentType.includes("json")) {
    try {
      const j = JSON.parse(bodyText);
      if (Array.isArray(j.accepts) && j.accepts.length) return { status, source: "challenge_body", req: j.accepts[0], acceptsCount: j.accepts.length, x402Version: j.x402Version ?? null };
    } catch {}
  }
  // 2. PAYMENT-REQUIRED slim base64 blob (B1 convention: base64 JSON with accepts)
  if (payRequiredB64) {
    try {
      const j = JSON.parse(Buffer.from(String(payRequiredB64).replace(/^Payment\s*/i, "").trim(), "base64").toString("utf8"));
      if (Array.isArray(j.accepts) && j.accepts.length) return { status, source: "payment_required_header", req: j.accepts[0], acceptsCount: j.accepts.length, x402Version: j.x402Version ?? null };
    } catch {}
  }
  // 3. classic WWW-Authenticate with inline params
  const wa = String(wwwAuthenticate || "").match(/^\s*x402\s+(.*)$/i);
  if (wa) {
    const out = {};
    const re = /([A-Za-z0-9_]+)=(?:"([^"]*)"|([^,\s]+))/g;
    let mm;
    while ((mm = re.exec(wa[1]))) out[mm[1].toLowerCase()] = (mm[2] ?? mm[3] ?? "").trim();
    if (Object.keys(out).length) return { status, source: "www_authenticate", req: out, acceptsCount: 1, x402Version: null };
  }
  return { status, source: null };
}

// Pure verdict composition - unit-tested offline. evidence: null or {status, source, req, acceptsCount, x402Version}
export function nearRailFit({ url }, evidence, now = Date.now()) {
  const meta = {
    checked_at: new Date(now).toISOString(),
    source: "Live GET probe of the seller endpoint (402 challenge)",
    formula_note: "verdicts: rail_fit (402 wall whose accepts[0] scheme/network/payTo/price evidence is consistent with what NEAR Intents can settle), rail_partial (wall present but a reachability field is missing or unparseable), rail_blocked (evidence contradicts Intents reachability), no_wall (endpoint answers but is not x402-monetized), unverifiable (endpoint unreachable). Positioning: reachability/provenance verdict from fetched evidence, not formal verification.",
    positioning_note: "This is a reachability and provenance verdict based on fetched evidence only - not formal verification and not an audit.",
  };
  const finish = (verdict, confidence, criteria, actions, extra = {}) => ({
    url, verdict, confidence, criteria, actions, ...extra, ...meta,
    headline: `near-rail-fit: ${verdict}${extra.declared_network ? ` - network "${extra.declared_network}"${extra.intents_settleable ? " is Intents-settleable" : " is outside the Intents-settleable set"}` : ""}`,
  });

  if (!evidence) {
    return finish("unverifiable", "low",
      [{ criterion: "endpoint_responds_over_http", status: "unverifiable", note: "endpoint did not answer over HTTP; nothing else was checked" }],
      ["verify the endpoint URL is public and answers GET from outside your network"]);
  }

  const criteria = [];
  const actions = [];
  criteria.push({ criterion: "endpoint_responds_over_http", status: "verified", note: `HTTP ${evidence.status} received` });

  const hasWall = Boolean(evidence.source);
  criteria.push({
    criterion: "x402_wall_present",
    status: hasWall ? "verified" : evidence.status === 402 ? "failed" : "failed",
    note: hasWall
      ? `402 challenge read from ${evidence.source}${evidence.acceptsCount ? ` (${evidence.acceptsCount} accept${evidence.acceptsCount > 1 ? "s" : ""} advertised)` : ""}`
      : evidence.status === 402
        ? "402 arrived but no parsable x402 requirements (no challenge body accepts[], no PAYMENT-REQUIRED blob, no x402 WWW-Authenticate)"
        : `no 402 wall - endpoint answered HTTP ${evidence.status} without monetization headers`,
  });
  if (!hasWall) {
    return finish(evidence.status === 402 ? "rail_blocked" : "no_wall", "high", criteria,
      evidence.status === 402
        ? ["emit a standard x402 challenge: 402 body with x402Version + accepts[] (or a PAYMENT-REQUIRED blob / x402 WWW-Authenticate) so buyers can quote"]
        : ["monetize the endpoint with an x402 wall before cross-chain reachability matters"]);
  }

  const req = evidence.req || {};
  criteria.push({
    criterion: "scheme_declared",
    status: String(req.scheme || "").toLowerCase() === "exact" ? "verified" : "partial",
    note: req.scheme
      ? String(req.scheme).toLowerCase() === "exact"
        ? `accepts[0].scheme "${req.scheme}" - the exact scheme NEAR Intents extends`
        : `accepts[0].scheme "${req.scheme}" is not the exact scheme; solver-based buyers may not recognize the wall`
      : "no scheme field in accepts[0]",
  });
  if (String(req.scheme || "").toLowerCase() !== "exact") actions.push("declare scheme \"exact\" on the primary accept entry (that is the scheme the NEAR Intents spec extends)");

  // network - the core cross-chain question
  const net = normNetwork(req.network);
  const settleable = INTENTS_SETTLEABLE.has(net);
  criteria.push({
    criterion: "network_declared",
    status: req.network ? (settleable ? "verified" : "failed") : "unverifiable",
    note: req.network
      ? settleable
        ? `declared network "${req.network}" -> "${net}", inside the set NEAR Intents can settle into`
        : `declared network "${req.network}" -> "${net}", outside the known Intents-settleable set (base, ethereum, arbitrum, optimism, polygon, avalanche, bsc, aurora, near)`
      : "no network field on accepts[0] - a cross-chain buyer cannot tell where settlement lands",
  });
  if (!req.network) actions.push("add accepts[0].network (e.g. \"eip155:8453\" for Base) - it is the field cross-chain buyers route on");
  else if (!settleable) actions.push(`declared network "${net}" is not in the Intents-settleable set - either move the wall to a settleable chain or keep a native-rail path for Intents buyers`);

  // payTo
  const payToRaw = req.payTo ?? req.payto ?? req.recipient;
  const payToOk = EVM_ADDR.test(String(payToRaw || ""));
  criteria.push({
    criterion: "payto_address_valid",
    status: payToRaw ? (payToOk ? "verified" : "failed") : "unverifiable",
    note: payToRaw ? (payToOk ? "payTo is a well-formed EVM address" : "payTo does not parse as a 0x + 40 hex EVM address - settlement would fail at the solver") : "no payTo on accepts[0] - no settlement destination",
  });
  if (payToRaw && !payToOk) actions.push("fix accepts[0].payTo: it must be a 0x + 40 hex-char address on the declared network");

  // amount
  const amtOk = Number.isFinite(Number(req.amount)) && Number(req.amount) > 0;
  criteria.push({
    criterion: "price_declared",
    status: req.amount != null ? (amtOk ? "verified" : "failed") : "unverifiable",
    note: req.amount != null ? (amtOk ? `amount "${req.amount}" parses as a positive number` : `amount "${req.amount}" does not parse as a positive number`) : "no amount on accepts[0] - buyers cannot quote before routing funds",
  });
  if (req.amount == null) actions.push("add accepts[0].amount so buyers can quote before they route funds across chains");

  // asset sanity (only a soft signal: is the asset USDC on the declared network)
  let assetNote = null;
  if (req.asset && settleable && USDC_ADDRS[net]) {
    const isUsdc = String(req.asset).toLowerCase() === USDC_ADDRS[net];
    assetNote = isUsdc
      ? `asset matches native USDC on ${net} - the token Intents solvers route natively`
      : `asset "${req.asset}" is not the native USDC contract on ${net} - solvers may still route it but quote differently`;
    criteria.push({ criterion: "asset_matches_network_usdc", status: "verified", note: assetNote });
  } else if (req.asset && settleable) {
    criteria.push({ criterion: "asset_matches_network_usdc", status: "unverifiable", note: `asset "${req.asset}" declared but no USDC reference for "${net}" - left unjudged` });
  }

  const failed = criteria.some((c) => c.status === "failed");
  const unverifiable = criteria.some((c) => c.status === "unverifiable");
  const partial = criteria.some((c) => c.status === "partial");
  const verdict = failed ? "rail_blocked" : unverifiable || partial ? "rail_partial" : "rail_fit";
  const confidence = failed ? "high" : unverifiable ? "medium" : "high";

  return finish(verdict, confidence, criteria, actions, {
    declared_network: net || null,
    intents_settleable: settleable,
    payto_valid: payToOk,
    x402_version: evidence.x402Version,
    wall_source: evidence.source,
  });
}

export const nearRailFitTool = {
  slug: "near-rail-fit",
  path: "/api/x402/near-rail-fit",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno NEAR Rail Fit",
  tags: ["x402", "near-intents", "cross-chain", "verdict", "reachability", "payments", "agents", "base", "usdc"],
  description:
    "Premium verdict for x402 sellers: a live GET probe grades whether cross-chain agents can reach your 402 wall through the NEAR Intents scheme (official since 21 Dec 2026). Reads the challenge accepts[], PAYMENT-REQUIRED blob and WWW-Authenticate, checks scheme, network vs the Intents-settleable set, payTo and price, returns rail_fit / rail_partial / rail_blocked with the exact fixes. $0.05 USDC on Base. Free preview at /api/x402/near-rail-fit-preview. Charged only when the endpoint answers.",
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
      declared_network: { type: ["string", "null"] }, intents_settleable: { type: "boolean" }, payto_valid: { type: "boolean" },
      x402_version: { type: ["number", "null"] }, wall_source: { type: ["string", "null"] },
      criteria: { type: "array" }, actions: { type: "array" },
      checked_at: { type: "string" }, headline: { type: "string" }, source: { type: "string" },
      formula_note: { type: "string" }, positioning_note: { type: "string" },
    },
    required: ["url", "verdict", "confidence", "criteria", "actions", "checked_at", "headline"],
  },
  outputExample: {
    url: "https://example.com/api/paid", verdict: "rail_partial", confidence: "medium",
    declared_network: "base", intents_settleable: true, payto_valid: true, x402_version: 2, wall_source: "challenge_body",
    criteria: [
      { criterion: "endpoint_responds_over_http", status: "verified", note: "HTTP 402 received" },
      { criterion: "x402_wall_present", status: "verified", note: "402 challenge read from challenge_body (2 accepts advertised)" },
      { criterion: "scheme_declared", status: "verified", note: "accepts[0].scheme \"exact\" - the exact scheme NEAR Intents extends" },
      { criterion: "network_declared", status: "verified", note: "declared network \"eip155:8453\" -> \"base\", inside the set NEAR Intents can settle into" },
    ],
    actions: [],
    checked_at: "2026-12-29T17:00:00.000Z",
    headline: "near-rail-fit: rail_partial - network \"base\" is Intents-settleable",
    source: "Live GET probe of the seller endpoint (402 challenge)",
    formula_note: "verdicts: rail_fit / rail_partial / rail_blocked / no_wall / unverifiable. Positioning: reachability/provenance verdict from fetched evidence, not formal verification.",
    positioning_note: "This is a reachability and provenance verdict based on fetched evidence only - not formal verification and not an audit.",
  },
  validate(v) {
    const raw = String(v.url || "").trim();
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
    const payRequiredB64 = res.headers.get("payment-required") || "";
    const wwwAuthenticate = res.headers.get("www-authenticate") || "";
    const ev = extractRequirements({ status: res.status, bodyText, contentType, payRequiredB64, wwwAuthenticate });
    return { ok: true, result: nearRailFit(q, res.status === 402 ? ev : null) };
  },
};
