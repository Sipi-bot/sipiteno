// x402 Trust Check: before an agent pays an unknown x402 endpoint, combine every public signal we can read
// without paying it into one 0-100 score and an allow / warn / block verdict with reasons.
// Sources (all read-only, the checked endpoint is never paid):
//  1. the endpoint's own unpaid 402 challenge (same parser as Pay Preflight),
//  2. Coinbase x402 Bazaar discovery API, merchant lookup by payTo (30-day payers / calls, number of resources),
//  3. PayAPI Market public search (is the host listed, and settlement-verified by PayAPI),
//  4. RDAP registration date of the host's domain,
//  5. OFAC SDN EVM-address snapshot for the payTo address,
//  6. price percentile against the Bazaar price distribution of listings with >= 2 payers (snapshot 2026-12-04).
// It reports signals, not guarantees: a high score does not mean the API returns correct data.
import { guardedFetch, parsePublicUrl } from "./net.mjs";
import { analyse402, decide as preflightDecide } from "./preflight.mjs";
import { fetchJson } from "./common.mjs";
import { rdapSummary } from "./domain-trust.mjs";
import { OFAC_EVM, OFAC_EVM_SNAPSHOT_DATE } from "./ofac-evm.mjs";

const DISCOVERY = "https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant";
const PAYAPI_SEARCH = "https://payapi.market/agent/search";
const UA = "SipitenoX402TrustCheck/1.0 (+https://sipiteno.com; read-only, never pays)";

// Price percentiles (USD) of USDC-on-Base Bazaar listings with >= 2 distinct payers in 30 days,
// computed from the full discovery pull of 2026-12-04 (7,395 listings).
export const PRICE_BENCHMARK = { snapshot: "2026-12-04", listings: 7395, p25: 0.002, p50: 0.005, p75: 0.01, p90: 0.048, p99: 0.49 };
const ZERO = "0x0000000000000000000000000000000000000000";
const KNOWN_TOKEN_CONTRACTS = new Set([
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", // USDC Base
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", // USDC Ethereum
]);

export function registrableDomain(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  // common two-label public suffixes
  const two = parts.slice(-2).join(".");
  if (/^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(two)) return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}

export async function bazaarMerchant(payTo, url, fetchImpl) {
  if (!payTo || !/^0x[0-9a-fA-F]{40}$/.test(payTo)) return { checked: false, reason: "pay_to_not_evm" };
  try {
    const r = await fetchImpl(`${DISCOVERY}?payTo=${payTo}&limit=100`, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) return { checked: false, reason: "discovery_http_" + r.status };
    const d = await r.json();
    const list = Array.isArray(d.resources) ? d.resources : [];
    const norm = (s) => String(s || "").split("?")[0].replace(/\/$/, "").toLowerCase();
    const hit = list.find((x) => norm(x.resource) === norm(url));
    let merchantPayersMax = 0, merchantCalls = 0;
    for (const x of list) {
      const q = x.quality || {};
      merchantPayersMax = Math.max(merchantPayersMax, Number(q.l30DaysUniquePayers || 0));
      merchantCalls += Number(q.l30DaysTotalCalls || 0);
    }
    return {
      checked: true,
      listed: Boolean(hit),
      merchant_resources: (d.pagination && d.pagination.total) ?? list.length,
      payers_30d: hit && hit.quality ? hit.quality.l30DaysUniquePayers ?? null : null,
      calls_30d: hit && hit.quality ? hit.quality.l30DaysTotalCalls ?? null : null,
      last_called_at: hit && hit.quality ? hit.quality.lastCalledAt ?? null : null,
      merchant_max_payers_30d: merchantPayersMax,
      merchant_calls_30d_first_100: merchantCalls,
    };
  } catch {
    return { checked: false, reason: "discovery_unavailable" };
  }
}

export async function payapiLookup(host, fetchImpl, lookup) {
  try {
    const u = `${PAYAPI_SEARCH}?q=${encodeURIComponent(host)}&verified_only=false&limit=50`;
    const r = await fetchJson(fetchImpl, u, { timeout: 8000, headers: { "User-Agent": UA }, lookup });
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.results)) return { checked: false, reason: "payapi_http_" + r.status };
    const mine = r.json.results.filter((x) => { try { return new URL(x.base_url).hostname.toLowerCase() === host; } catch { return false; } });
    const verified = mine.filter((x) => x.payment_verified && !x.verification_paused);
    return {
      checked: true,
      listed: mine.length > 0,
      listings_on_host: mine.length,
      settlement_verified_listings: verified.length,
      example: mine[0] ? { name: String(mine[0].name || "").slice(0, 120), url: "https://payapi.market/api/" + mine[0].slug } : null,
    };
  } catch {
    return { checked: false, reason: "payapi_unavailable" };
  }
}

export async function domainAge(host, fetchImpl, now = Date.now(), lookup) {
  const dom = registrableDomain(host);
  try {
    const r = await fetchJson(fetchImpl, "https://rdap.org/domain/" + encodeURIComponent(dom), { timeout: 8000, headers: { Accept: "application/rdap+json, application/json" }, lookup });
    if (r.status !== 200 || !r.json) return { checked: false, domain: dom, reason: "rdap_http_" + r.status };
    const s = rdapSummary(r.json);
    const age = s && s.registered ? Math.floor((now - Date.parse(s.registered)) / 86400e3) : null;
    return { checked: true, domain: dom, registered: s && s.registered, age_days: Number.isFinite(age) ? age : null, registrar: s && s.registrar };
  } catch {
    return { checked: false, domain: dom, reason: "rdap_unavailable" };
  }
}

export function sanctionsCheck(payTo) {
  const a = String(payTo || "").toLowerCase();
  return { list: "OFAC SDN (EVM addresses)", snapshot_date: OFAC_EVM_SNAPSHOT_DATE, checked: /^0x[0-9a-f]{40}$/.test(a), match: OFAC_EVM.has(a) };
}

// Pure scoring: inputs are the gathered facts, output { score, verdict, signals }.
export function score({ url, a, pre, bazaar, payapi, domain, sanctions, best }) {
  const signals = [];
  let s = 50;
  const add = (id, effect, points, detail) => { signals.push({ id, effect, points, detail }); s += points; };

  for (const f of pre.flags) {
    if (["not_a_402_response", "402_without_x402_challenge", "no_payment_options", "no_known_usdc_option", "testnet_only", "returned_content_without_payment", "price_above_your_max"].includes(f)) add(f, "block", -30, "from the endpoint's own 402 response");
  }
  if (a.accepts.length) {
    if (a.x402_version >= 2 && a.challenge_in_header) add("x402_v2_challenge", "plus", 10, "valid x402 v2 challenge in the PAYMENT-REQUIRED header");
    else add("x402_challenge_present", "plus", 5, "x402 challenge present (v1 or body only)");
  }
  if (pre.flags.includes("header_and_body_challenge_differ")) add("header_and_body_challenge_differ", "warn", -10, "header and body ask for different payments");
  if (pre.flags.includes("multiple_pay_to_addresses_on_one_network")) add("multiple_pay_to_addresses_on_one_network", "warn", -5, "more than one payTo on the same network");
  if (!/^https:/i.test(url)) add("not_https", "warn", -10, "endpoint is plain http");

  const payTo = best && best.pay_to ? String(best.pay_to).toLowerCase() : null;
  if (payTo && (payTo === ZERO || KNOWN_TOKEN_CONTRACTS.has(payTo))) add("pay_to_is_burn_or_token_contract", "block", -40, "funds sent there are lost");
  if (sanctions.match) add("pay_to_on_ofac_sdn_list", "block", -50, `payTo is on the OFAC SDN list (snapshot ${sanctions.snapshot_date})`);

  if (bazaar.checked) {
    if (!bazaar.listed) add("not_listed_in_coinbase_bazaar", "warn", -10, "no settled payment through the Coinbase facilitator in ~30 days");
    else {
      const p = Number(bazaar.payers_30d || 0), c = Number(bazaar.calls_30d || 0);
      if (bazaar.payers_30d == null) add("bazaar_usage_not_published", "info", 0, "listed in the Bazaar, but no 30-day usage numbers are published for this resource");
      else if (p >= 10) add("ten_or_more_payers_30d", "plus", 20, `${p} distinct payers in 30 days`);
      else if (p >= 3) add("three_to_nine_payers_30d", "plus", 12, `${p} distinct payers in 30 days`);
      else if (p >= 1) add("one_or_two_payers_30d", "info", 3, `${p} payer(s) in 30 days; can be the seller keeping the listing alive`);
      else add("no_paying_wallets_in_30_days", "warn", -5, "listed but nobody paid in 30 days");
      if (p >= 3 && c / p <= 1.05) add("one_call_per_payer", "info", -8, `${c} calls from ${p} payers: almost every payer called once, typical of crawlers and raters rather than repeat customers`);
      if (p > 0 && p <= 5 && c / p > 100) add("concentrated_traffic", "warn", -5, `${c} calls from ${p} payer(s): loop-shaped or a single embedded integration`);
    }
    if (Number(bazaar.merchant_resources || 0) > 1000) add("mass_listing_host", "info", -5, `${bazaar.merchant_resources} resources share this payTo`);
  }
  if (payapi.checked) {
    if (payapi.settlement_verified_listings > 0) add("payapi_settlement_verified", "plus", 10, "PayAPI Market paid a route on this host and published the receipt");
    else if (payapi.listed) add("payapi_listed_unverified", "info", 2, "listed on PayAPI Market without a paid check");
  }
  if (domain.checked && domain.age_days != null) {
    if (domain.age_days < 30) add("domain_registered_under_30_days_ago", "warn", -15, `${domain.domain} is ${domain.age_days} days old`);
    else if (domain.age_days < 180) add("domain_registered_under_180_days_ago", "info", -5, `${domain.domain} is ${domain.age_days} days old`);
    else if (domain.age_days >= 365) add("domain_older_than_one_year", "plus", 5, `${domain.domain} is ${domain.age_days} days old`);
  }
  if (best && best.price_usd != null) {
    if (best.price_usd > PRICE_BENCHMARK.p99) add("price_in_top_1_percent", "warn", -10, `$${best.price_usd} is above the 99th percentile ($${PRICE_BENCHMARK.p99}) of Bazaar listings with real payers`);
    else if (best.price_usd > PRICE_BENCHMARK.p90) add("price_in_top_10_percent", "info", 0, `$${best.price_usd} is above the 90th percentile ($${PRICE_BENCHMARK.p90})`);
    if (best.price_usd >= 1) add("price_1_usd_or_more", "warn", 0, "one call costs $1 or more");
  }
  const scoreClamped = Math.max(0, Math.min(100, Math.round(s)));
  const hasBlock = signals.some((x) => x.effect === "block");
  const hasWarn = signals.some((x) => x.effect === "warn");
  const verdict = hasBlock ? "block" : hasWarn || scoreClamped < 50 ? "warn" : "allow";
  return { score: hasBlock ? Math.min(scoreClamped, 20) : scoreClamped, verdict, signals };
}

export const endpointTrustTool = {
  slug: "trust-check",
  path: "/api/x402/trust-check",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Trust Check",
  tags: ["x402", "payments", "ai-agents"],
  description:
    "Public-signal check of an x402 endpoint (never pays it): 402 challenge, Coinbase Bazaar 30-day payers and calls, PayAPI Market listed or settlement-verified flag, domain age, OFAC SDN ETH-address snapshot of payTo (123 addresses, 2026-12-04, 0xB10C list) and price vs the market. Returns a 0-100 score with reasons. Signals, not guarantees: a high score does not prove the API returns correct data. $0.005 USDC on Base. Not charged if the URL cannot be reached.",
  params: {
    url: { description: "The x402 endpoint URL to check (http or https, public host).", pattern: "^https?://" },
    max_usd: { description: "Optional: your max price per call in USD; the score notes if the listed price is above this. Default 1.", pattern: "^[0-9]+(\\.[0-9]+)?$" },
    method: { description: "Optional: GET or POST. Default: GET, then an empty-JSON POST if GET answers 404/405.", enum: ["GET", "POST"] },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/email-check" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer", minimum: 0, maximum: 100 },
      verdict: { type: "string", enum: ["allow", "warn", "block"] },
      signals: { type: "array", items: { type: "object", properties: { id: { type: "string" }, effect: { type: "string" }, points: { type: "number" }, detail: { type: "string" } }, required: ["id", "effect"] } },
      payment: { type: ["object", "null"] },
      bazaar: { type: "object" },
      payapi: { type: "object" },
      domain: { type: "object" },
      sanctions: { type: "object" },
      checked_at: { type: "string" }, "final_url": { "type": "string" }, "http_status": { "type": "number" }, "method_used": { "type": "string" }, "latency_ms": { "type": "number" }, "price_benchmark": { "type": "object" }, "note": { "type": "string" } },
    required: ["url", "score", "verdict", "signals", "checked_at"],
  },
  outputExample: {
      "url": "https://sipiteno.com/api/x402/email-check",
      "checked_at": "2026-12-14T12:48:39.873Z",
      "http_status": 402,
      "method_used": "GET",
      "latency_ms": 1301,
      "score": 65,
      "verdict": "warn",
      "signals": [
        {
          "id": "x402_v2_challenge",
          "effect": "plus",
          "points": 10,
          "detail": "valid x402 v2 challenge in the PAYMENT-REQUIRED header"
        },
        {
          "id": "not_listed_in_coinbase_bazaar",
          "effect": "warn",
          "points": -10,
          "detail": "no settled payment through the Coinbase facilitator in ~30 days"
        },
        {
          "id": "payapi_settlement_verified",
          "effect": "plus",
          "points": 10,
          "detail": "PayAPI Market paid a route on this host and published the receipt"
        },
        {
          "id": "domain_older_than_one_year",
          "effect": "plus",
          "points": 5,
          "detail": "sipiteno.com is 2799 days old"
        }
      ],
      "payment": {
        "price_usd": 0.005,
        "network": "eip155:8453",
        "asset_is_usdc": true,
        "pay_to": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
        "x402_version": 2,
        "service_name": "Sipiteno Email Check"
      },
      "bazaar": {
        "checked": true,
        "listed": false,
        "merchant_resources": 244,
        "payers_30d": null,
        "calls_30d": null,
        "last_called_at": null,
        "merchant_max_payers_30d": 6,
        "merchant_calls_30d_first_100": 201
      },
      "payapi": {
        "checked": true,
        "listed": true,
        "listings_on_host": 29,
        "settlement_verified_listings": 29,
        "example": {
          "name": "Sipiteno x402 Seller Compare",
          "url": "https://payapi.market/api/sipiteno-x402-seller-compare"
        }
      },
      "domain": {
        "checked": true,
        "domain": "sipiteno.com",
        "registered": "2019-04-16T11:58:33Z",
        "age_days": 2799,
        "registrar": "GoDaddy.com, LLC"
      },
      "sanctions": {
        "list": "OFAC SDN (EVM addresses)",
        "snapshot_date": "2026-12-04",
        "checked": true,
        "match": false
      },
      "price_benchmark": {
        "snapshot": "2026-12-04",
        "listings": 7395,
        "p25": 0.002,
        "p50": 0.005,
        "p75": 0.01,
        "p90": 0.048,
        "p99": 0.49
      },
      "note": "Signals, not guarantees: a high score does not prove the API returns correct data. The endpoint was not paid. Bazaar counts only payments settled through the Coinbase facilitator."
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
    const headers0 = { Accept: "application/json", "User-Agent": UA };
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
    const pre = preflightDecide(a, null, maxUsd);
    const best = pre.cheapest_usdc_option || a.accepts[0] || null;
    const payTo = best ? best.pay_to : null;
    const host = new URL(fetched.finalUrl).hostname.toLowerCase();
    const [bazaar, payapi, domain] = await Promise.all([
      a.accepts.length ? bazaarMerchant(payTo, fetched.finalUrl, fetchImpl) : Promise.resolve({ checked: false, reason: "no_challenge" }),
      payapiLookup(host, fetchImpl, lookup),
      domainAge(host, fetchImpl, Date.now(), lookup),
    ]);
    const sanctions = sanctionsCheck(payTo);
    const sc = score({ url: fetched.finalUrl, a, pre, bazaar, payapi, domain, sanctions, best });
    return {
      ok: true,
      result: {
        url,
        final_url: fetched.finalUrl !== url ? fetched.finalUrl : undefined,
        checked_at: new Date().toISOString(),
        http_status: r.status,
        method_used: methodUsed,
        latency_ms: Date.now() - t0,
        score: sc.score,
        verdict: sc.verdict,
        signals: sc.signals,
        payment: best ? { price_usd: best.price_usd, network: best.network, asset_is_usdc: best.asset_is_usdc, pay_to: best.pay_to, x402_version: a.x402_version, service_name: a.service_name } : null,
        bazaar,
        payapi,
        domain,
        sanctions,
        price_benchmark: PRICE_BENCHMARK,
        note: "Signals, not guarantees: a high score does not prove the API returns correct data. The endpoint was not paid. Bazaar counts only payments settled through the Coinbase facilitator.",
      },
    };
  },
};
