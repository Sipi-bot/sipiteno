// x402 Pay Preflight: read an x402 endpoint's unpaid 402 (no payment is ever made) and tell an agent
// whether it is safe and sensible to pay it. Sources: the endpoint's own 402 response, and the public
// Coinbase x402 Bazaar discovery API (merchant lookup by payTo) for listing + 30-day usage.
import { guardedFetch, parsePublicUrl } from "./net.mjs";

// Native USDC contract per network (lower-case EVM addresses). Source: Circle's published USDC addresses.
export const USDC = {
  "eip155:8453": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", // Base
  "eip155:84532": "0x036cbd53842c5426634e7929541ec2318f3dcf7e", // Base Sepolia (testnet)
  "eip155:56": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", // BNB Smart Chain (18 decimals)
  "eip155:1": "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", // Ethereum
  "eip155:137": "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", // Polygon
  "eip155:42161": "0xaf88d065e77c8cc2239327c5edb3a432268e5831", // Arbitrum
  "eip155:10": "0x0b2c639c533813f4aa9d7837caf62653d097ff85", // Optimism
  "eip155:43114": "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", // Avalanche
  "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // Solana mainnet
};
const USDC_DECIMALS = { "eip155:56": 18 };
const V1_NETWORK = { base: "eip155:8453", "base-sepolia": "eip155:84532", bsc: "eip155:56", bnb: "eip155:56", ethereum: "eip155:1", polygon: "eip155:137", arbitrum: "eip155:42161", optimism: "eip155:10", avalanche: "eip155:43114", solana: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" };
const TESTNETS = new Set(["eip155:84532", "eip155:11155111", "eip155:80002", "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"]);
const DISCOVERY = "https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant";
export const BAZAAR_TIMEOUT_MS = 3000;

export function stableStringify(v) {
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

function decodeB64Json(s) {
  try { return JSON.parse(Buffer.from(String(s), "base64").toString("utf-8")); } catch { return null; }
}

// MPP Tempo challenges are WWW-Authenticate: Payment with auth-params (method="tempo").
// x402 v2 also uses WWW-Authenticate: Payment <base64 blob>; that blob is not an MPP challenge.
export function hasMppChallenge(wwwAuth) {
  const raw = Array.isArray(wwwAuth) ? wwwAuth.join(", ") : String(wwwAuth || "");
  if (!raw) return false;
  return /(?:^|,\s*)Payment\b/i.test(raw) && /method\s*=\s*"?(?:tempo|mpp)"?/i.test(raw);
}

function resourceServiceName(resource) {
  return resource && typeof resource === "object" ? resource.serviceName || null : null;
}

export function normaliseAccept(a) {
  const network = V1_NETWORK[a.network] || a.network || null;
  const asset = a.asset || null;
  const amountRaw = a.amount ?? a.maxAmountRequired ?? null;
  const usdc = network && asset && USDC[network] && String(USDC[network]).toLowerCase() === String(asset).toLowerCase();
  let priceUsd = null;
  const dec = USDC_DECIMALS[network] ?? 6;
  if (usdc && amountRaw != null && /^\d+$/.test(String(amountRaw))) priceUsd = Number(amountRaw) / 10 ** dec;
  return {
    scheme: a.scheme || null,
    network,
    asset,
    asset_is_usdc: Boolean(usdc),
    amount_atomic: amountRaw != null ? String(amountRaw) : null,
    price_usd: priceUsd,
    pay_to: a.payTo || null,
    testnet: TESTNETS.has(network),
    max_timeout_seconds: a.maxTimeoutSeconds ?? null,
  };
}

export function analyse402({ status, headers, bodyText }) {
  const hdr = headers["payment-required"] || headers["x-payment-required"] || null;
  const fromHeader = hdr ? decodeB64Json(hdr) : null;
  let fromBody = null;
  try { fromBody = JSON.parse(bodyText); } catch { /* not JSON */ }
  const ch = (fromHeader && fromHeader.accepts ? fromHeader : null) || (fromBody && fromBody.accepts ? fromBody : null);
  const hasMpp = hasMppChallenge(headers["www-authenticate"]);
  const flags = [];
  if (status !== 402) flags.push(status >= 200 && status < 300 ? "returned_content_without_payment" : "not_a_402_response");
  if (status === 402 && !ch && !hasMpp) flags.push("402_without_x402_challenge");
  if (fromHeader && fromBody && fromBody.accepts && stableStringify(fromHeader.accepts) !== stableStringify(fromBody.accepts)) flags.push("header_and_body_challenge_differ");
  const accepts = ch && Array.isArray(ch.accepts) ? ch.accepts.map(normaliseAccept) : [];
  if (ch && accepts.length === 0) flags.push("no_payment_options");
  return {
    x402_version: ch ? ch.x402Version ?? null : null,
    challenge_in_header: Boolean(fromHeader),
    has_mpp_challenge: hasMpp,
    service_name: resourceServiceName(ch && ch.resource) || resourceServiceName(fromBody && fromBody.resource) || resourceServiceName(fromHeader && fromHeader.resource) || null,
    description: ch ? String((ch.resource && ch.resource.description) || (ch.accepts && ch.accepts[0] && ch.accepts[0].description) || "").slice(0, 300) || null : null,
    has_bazaar_metadata: Boolean(ch && ch.extensions && ch.extensions.bazaar),
    accepts,
    flags,
  };
}

export function decide(a, listing, maxUsd) {
  const flags = [...a.flags];
  const usdcOpts = a.accepts.filter((x) => x.asset_is_usdc && !x.testnet && x.price_usd != null);
  const best = usdcOpts.sort((x, y) => x.price_usd - y.price_usd)[0] || null;
  if (a.accepts.length && !a.accepts.some((x) => x.asset_is_usdc)) flags.push("no_known_usdc_option");
  if (a.accepts.length && a.accepts.every((x) => x.testnet)) flags.push("testnet_only");
  const byNet = {};
  for (const x of a.accepts) (byNet[x.network] ||= new Set()).add(String(x.pay_to || "").toLowerCase());
  if (Object.values(byNet).some((s) => s.size > 1)) flags.push("multiple_pay_to_addresses_on_one_network");
  if (best && best.price_usd > maxUsd) flags.push("price_above_your_max");
  if (best && best.price_usd >= 1) flags.push("price_1_usd_or_more");
  if (listing && listing.listed === false && !listing.truncated) flags.push("not_listed_in_coinbase_bazaar");
  if (listing && listing.listed && listing.payers_30d === 0) flags.push("no_paying_wallets_in_30_days");
  const block = ["not_a_402_response", "402_without_x402_challenge", "no_payment_options", "no_known_usdc_option", "testnet_only", "price_above_your_max", "returned_content_without_payment"];
  const warn = ["header_and_body_challenge_differ", "price_1_usd_or_more", "not_listed_in_coinbase_bazaar", "no_paying_wallets_in_30_days"];
  const verdict = flags.some((f) => block.includes(f)) ? "block" : flags.some((f) => warn.includes(f)) ? "warn" : "allow";
  return { verdict, flags, cheapest_usdc_option: best };
}

export async function bazaarLookup(url, payTo, fetchImpl) {
  if (!payTo || !/^0x[0-9a-fA-F]{40}$/.test(payTo)) return { checked: false, reason: "pay_to_not_evm" };
  try {
    const r = await fetchImpl(`${DISCOVERY}?payTo=${payTo}&limit=100`, { signal: AbortSignal.timeout(BAZAAR_TIMEOUT_MS), headers: { Accept: "application/json" } });
    if (!r.ok) return { checked: false, reason: "discovery_http_" + r.status };
    const d = await r.json();
    const list = Array.isArray(d.resources) ? d.resources : [];
    const norm = (s) => String(s || "").split("?")[0].replace(/\/$/, "").toLowerCase();
    const hit = list.find((x) => norm(x.resource) === norm(url));
    const total = (d.pagination && d.pagination.total) ?? list.length;
    return {
      checked: true,
      listed: Boolean(hit),
      truncated: !hit && total > list.length,
      merchant_resources: total,
      payers_30d: hit && hit.quality ? hit.quality.l30DaysUniquePayers ?? null : null,
      calls_30d: hit && hit.quality ? hit.quality.l30DaysTotalCalls ?? null : null,
      last_called_at: hit && hit.quality ? hit.quality.lastCalledAt ?? null : null,
    };
  } catch (e) {
    return { checked: false, reason: "discovery_unavailable" };
  }
}

export const preflightTool = {
  slug: "preflight",
  path: "/api/x402/preflight",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Pay Preflight",
  tags: ["x402", "preflight", "payments", "ai-agents", "safety"],
  description:
    "Check an x402/MPP endpoint before your agent pays it. Reads the unpaid 402 (never pays it), decodes x402 v1/v2 and MPP Tempo challenges, confirms real USDC (Base, BSC, Ethereum, Polygon, Arbitrum, Optimism, Avalanche, Solana), gives price in USD, payTo, network, and Coinbase x402 Bazaar 30-day usage. Returns allow, warn or block with reasons. $0.005 USDC (Base, BSC, or MPP Tempo). Not charged if the URL cannot be reached.",
  params: {
    url: { description: "The x402 endpoint URL to check (http or https, public host).", pattern: "^https?://" },
    max_usd: { description: "Optional: your max price per call in USD; verdict is block above it. Default 1.", pattern: "^[0-9]+(\\.[0-9]+)?$" },
    method: { description: "Optional: GET or POST. Default: GET, then an empty-JSON POST if GET answers 404/405.", enum: ["GET", "POST"] },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/fx-rate" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      verdict: { type: "string", enum: ["allow", "warn", "block"] },
      flags: { type: "array", items: { type: "string" } },
      http_status: { type: "integer" },
      cheapest_usdc_option: { type: ["object", "null"] },
      accepts: { type: "array" },
      bazaar: { type: "object" },
      checked_at: { type: "string" }, "final_url": { "type": "string" }, "method_used": { "type": "string" }, "latency_ms": { "type": "number" }, "x402_version": { "type": "number" }, "challenge_in_header": { "type": "boolean" }, "has_mpp_challenge": { "type": "boolean" }, "service_name": { "type": "string" }, "description": { "type": "string" }, "has_bazaar_metadata": { "type": "boolean" }, "note": { "type": "string" } },
    required: ["url", "verdict", "flags", "http_status"],
  },
  outputExample: {
      "url": "https://sipiteno.com/api/x402-store-check",
      "checked_at": "2026-12-14T12:48:53.809Z",
      "http_status": 402,
      "method_used": "GET",
      "latency_ms": 730,
      "verdict": "allow",
      "flags": [],
      "x402_version": 2,
      "challenge_in_header": true,
      "service_name": "Sipiteno Store Check",
      "description": "Checks whether an AI shopping agent can get two answers from a Shopify store's /api/mcp endpoint: the last order date for delivery before Christmas, and the return window in days. Returns each answer with a verdict (present, missing or error), the policy page it came from, and a 0-2 readiness score.",
      "has_bazaar_metadata": true,
      "cheapest_usdc_option": {
        "scheme": "exact",
        "network": "eip155:8453",
        "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        "asset_is_usdc": true,
        "amount_atomic": "50000",
        "price_usd": 0.05,
        "pay_to": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
        "testnet": false,
        "max_timeout_seconds": 60
      },
      "accepts": [
        {
          "scheme": "exact",
          "network": "eip155:8453",
          "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          "asset_is_usdc": true,
          "amount_atomic": "50000",
          "price_usd": 0.05,
          "pay_to": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
          "testnet": false,
          "max_timeout_seconds": 60
        }
      ],
      "bazaar": {
        "checked": true,
        "listed": true,
        "merchant_resources": 244,
        "payers_30d": 5,
        "calls_30d": 5,
        "last_called_at": "2026-12-14T00:40:42.369Z"
      },
      "note": "Read-only check of the unpaid 402. Usage numbers come from the Coinbase x402 Bazaar and count only payments settled through the Coinbase facilitator."
    },
  validate(q) {
    const p = parsePublicUrl(q.url);
    if (!p.ok) return { ok: false, error: p.error, hint: "pass ?url=https://host/path of the x402 endpoint" };
    let maxUsd = 1;
    if (q.max_usd != null && q.max_usd !== "") {
      maxUsd = Number(q.max_usd);
      if (!Number.isFinite(maxUsd) || maxUsd < 0 || maxUsd > 10000) return { ok: false, error: "invalid_max_usd" };
    }
    const method = q.method ? String(q.method).toUpperCase() : null;
    if (method && !["GET", "POST"].includes(method)) return { ok: false, error: "invalid_method", hint: "method=GET or method=POST" };
    return { ok: true, value: { url: p.url.toString(), maxUsd, method } };
  },
  async run({ url, maxUsd, method }, { fetch: fetchImpl, lookup }) {
    const t0 = Date.now();
    const headers0 = { Accept: "application/json", "User-Agent": "SipitenoX402Preflight/1.0 (+https://sipiteno.com; read-only, never pays)" };
    const attempt = (m) => guardedFetch(url, m === "POST"
      ? { method: "POST", headers: { ...headers0, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) }
      : { method: "GET", headers: headers0, signal: AbortSignal.timeout(10000) }, { fetch: fetchImpl, lookup });
    let fetched;
    let methodUsed = method || "GET";
    try {
      fetched = await attempt(methodUsed);
      if (!method && [404, 405].includes(fetched.response.status)) {
        const second = await attempt("POST");
        if (second.response.status === 402 || ![404, 405].includes(second.response.status)) { fetched = second; methodUsed = "POST"; }
      }
    } catch (e) {
      const code = String((e && e.message) || e);
      if (code === "host_not_allowed") return { ok: false, status: 400, error: "host_not_allowed", note: "private or local hosts are not checked; no payment was taken" };
      return { ok: false, status: 424, error: "endpoint_unreachable", note: "the URL could not be reached, so no payment was taken", details: code.slice(0, 120) };
    }
    const r = fetched.response;
    const headers = {};
    r.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const bodyText = (await r.text()).slice(0, 200000);
    const a = analyse402({ status: r.status, headers, bodyText });
    const payTo = (a.accepts.find((x) => x.asset_is_usdc) || a.accepts[0] || {}).pay_to;
    const listing = a.accepts.length ? await bazaarLookup(fetched.finalUrl, payTo, fetchImpl) : { checked: false, reason: "no_challenge" };
    const d = decide(a, listing, maxUsd);
    return {
      ok: true,
      result: {
        url,
        final_url: fetched.finalUrl !== url ? fetched.finalUrl : undefined,
        checked_at: new Date().toISOString(),
        http_status: r.status,
        method_used: methodUsed,
        latency_ms: Date.now() - t0,
        verdict: d.verdict,
        flags: d.flags,
        x402_version: a.x402_version,
        challenge_in_header: a.challenge_in_header,
        has_mpp_challenge: a.has_mpp_challenge,
        service_name: a.service_name,
        description: a.description,
        has_bazaar_metadata: a.has_bazaar_metadata,
        cheapest_usdc_option: d.cheapest_usdc_option,
        accepts: a.accepts,
        bazaar: listing,
        note: "Read-only check of the unpaid 402. Usage numbers come from the Coinbase x402 Bazaar and count only payments settled through the Coinbase facilitator.",
      },
    };
  },
};
