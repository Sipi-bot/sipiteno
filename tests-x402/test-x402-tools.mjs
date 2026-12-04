// Tests for api/x402/[tool].mjs: payment flow (mocked facilitator) + tool logic (mocked and live upstreams).
// Run: node tests/test-x402-tools.mjs   (live=1 env runs the live-upstream cases too)
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { editDistance, nearestPopular, verdictFor } from "../api/_lib/x402tools/package-guard.mjs";
import { analyse402, decide, normaliseAccept } from "../api/_lib/x402tools/preflight.mjs";
import { extractAll } from "../api/_lib/x402tools/store-policy.mjs";
import { isPrivateIp, parsePublicUrl } from "../api/_lib/x402tools/net.mjs";
import { dohLookup } from "./doh-lookup.mjs";
import Ajv2020 from "ajv/dist/2020.js";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
const LIVE = process.env.live === "1";
const realFetch = globalThis.fetch;
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const sig = Buffer.from(JSON.stringify({ x402Version: 2, accepted: {}, payload: { signature: "0x00", authorization: {} } })).toString("base64");
const publicLookup = async () => [{ address: "93.184.215.14", family: 4 }];

async function call(tool, query, { headers = {}, upstream, verify = { isValid: true, payer: "0xabc" }, settle = { success: true, transaction: "0xtx", network: "eip155:8453" }, env = { SIPI_X402_PAY_TO_WALLET: PAYTO }, lookup = publicLookup, method = "GET" } = {}) {
  const calls = []; const sent = {};
  const f = async (u, o = {}) => {
    u = String(u);
    if (u.includes("facilitator") || u.includes("/platform/v2/x402/verify") || u.includes("/platform/v2/x402/settle")) {
      const ep = u.split("/").pop(); calls.push(ep); sent[ep] = { url: u, ...o };
      return new Response(JSON.stringify(ep === "verify" ? verify : settle));
    }
    calls.push("upstream");
    return upstream(u, o);
  };
  const res = mkRes();
  await handler({ method, headers, query: { tool, ...query } }, res, { fetch: f, env, lookup });
  return { res, calls, sent };
}

// ---------- 1. challenge + Bazaar metadata for each tool ----------
const ajv = new Ajv2020({ strict: false });
for (const [slug, tool] of Object.entries(TOOLS)) {
  const { res, calls } = await call(slug, {}, { upstream: () => { throw new Error("should not fetch"); } });
  ok(res.code === 402 && calls.length === 0, `${slug}: unpaid -> 402, nothing fetched`);
  const b = res.body;
  ok(b.accepts[0].payTo === PAYTO && b.accepts[0].network === "eip155:8453" && b.accepts[0].asset === "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", `${slug}: payTo from env, Base USDC`);
  ok(b.accepts[0].amount === String(tool.priceAtomic), `${slug}: amount ${b.accepts[0].amount} = $${tool.priceLabel}`);
  ok(Number(tool.priceLabel) * 1e6 === tool.priceAtomic, `${slug}: priceLabel matches priceAtomic`);
  const hdr = JSON.parse(Buffer.from(res.h["payment-required"], "base64").toString());
  ok(JSON.stringify(hdr) === JSON.stringify(b), `${slug}: PAYMENT-REQUIRED header == body`);
  const v = ajv.compile(b.extensions.bazaar.schema);
  ok(v(b.extensions.bazaar.info), `${slug}: bazaar info validates against its own schema ${JSON.stringify(v.errors || "")}`);
  const vo = ajv.compile(tool.outputSchema);
  ok(vo(tool.outputExample), `${slug}: output example matches output schema ${JSON.stringify(vo.errors || "")}`);
  ok(b.resource.description.length <= 500, `${slug}: description ${b.resource.description.length} <= 500 chars`);
  ok(b.resource.url === "https://sipiteno.com" + tool.path, `${slug}: resource url ${b.resource.url}`);
  ok(res.h["cache-control"].includes("no-store") && res.h["access-control-expose-headers"].includes("PAYMENT-REQUIRED"), `${slug}: no-store + CORS expose`);
}
{
  const res = mkRes(); await handler({ method: "GET", headers: {}, query: { tool: "nope" } }, res, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  ok(res.code === 404 && res.body.tools.length === 3, "unknown tool -> 404 with tool list");
  const r2 = await call("preflight", {}, { env: {}, upstream: () => null });
  ok(r2.res.code === 503, "no payTo env -> 503 not_configured");
  const r3 = await call("preflight", {}, { method: "POST", upstream: () => null });
  ok(r3.res.code === 405, "POST -> 405");
}

// ---------- 2. payment flow ----------
// invalid input -> 400, verify never called
for (const [slug, q] of [["preflight", { url: "ftp://x" }], ["preflight", { url: "http://127.0.0.1/a" }], ["preflight", { url: "http://localhost/a" }], ["package-guard", { ecosystem: "maven", name: "x" }], ["package-guard", { ecosystem: "npm", name: "../etc" }], ["store-policy", { domain: "not a domain" }]]) {
  const r = await call(slug, q, { headers: { "payment-signature": sig }, upstream: () => { throw new Error("no"); } });
  ok(r.res.code === 400 && r.calls.length === 0 && /no payment/.test(r.res.body.note), `${slug} ${JSON.stringify(q)}: invalid -> 400 before verify`);
}
// bad signature -> 402
{
  const r = await call("package-guard", { ecosystem: "npm", name: "express" }, { headers: { "payment-signature": "%%%" }, upstream: () => null });
  ok(r.res.code === 402 && r.res.body.error === "invalid_payment_signature", "garbage signature -> 402 invalid_payment_signature");
  const r2 = await call("package-guard", { ecosystem: "npm", name: "express" }, { headers: { "payment-signature": sig }, verify: { isValid: false, invalidReason: "insufficient_funds" }, upstream: () => { throw new Error("no"); } });
  ok(r2.res.code === 402 && r2.res.body.error === "insufficient_funds" && !r2.calls.includes("upstream"), "verify fails -> 402, tool not run");
}
// upstream down -> no settle (each tool)
{
  const down = () => { throw new Error("ECONNREFUSED"); };
  let r = await call("package-guard", { ecosystem: "npm", name: "express" }, { headers: { "payment-signature": sig }, upstream: down });
  ok(r.res.code === 502 && !r.calls.includes("settle") && r.res.body.charged === false, "package-guard: registry down -> 502, settle NOT called");
  r = await call("preflight", { url: "https://api.example.org/x" }, { headers: { "payment-signature": sig }, upstream: down });
  ok(r.res.code === 424 && !r.calls.includes("settle") && r.res.body.charged === false, "preflight: endpoint unreachable -> 424, settle NOT called");
  r = await call("store-policy", { domain: "shop.example.org" }, { headers: { "payment-signature": sig }, upstream: down });
  ok(r.res.code === 424 && !r.calls.includes("settle") && r.res.body.charged === false, "store-policy: /api/mcp unreachable -> 424, settle NOT called");
  r = await call("store-policy", { domain: "shop.example.org" }, { headers: { "payment-signature": sig }, upstream: () => new Response("nope", { status: 404 }) });
  ok(r.res.code === 424 && !r.calls.includes("settle"), "store-policy: non-Shopify (404 on /api/mcp) -> 424, no settle");
  r = await call("preflight", { url: "https://internal.example.org/x" }, { headers: { "payment-signature": sig }, lookup: async () => [{ address: "10.0.0.5", family: 4 }], upstream: () => { throw new Error("must not fetch"); } });
  ok(r.res.code === 400 && !r.calls.includes("upstream") && !r.calls.includes("settle"), "preflight: hostname resolving to 10.x -> 400, never fetched, no settle");
  r = await call("preflight", { url: "https://redir.example.org/x" }, { headers: { "payment-signature": sig }, lookup: async (h) => [{ address: h === "redir.example.org" ? "93.184.215.14" : "169.254.169.254", family: 4 }], upstream: (u) => (u.includes("redir") ? new Response("", { status: 302, headers: { location: "http://metadata.example.org/latest" } }) : new Response("secret")) });
  ok(r.res.code === 400 && !r.calls.includes("settle"), "preflight: redirect to metadata IP blocked -> 400, no settle");
}
// happy path, mocked upstream -> verify > upstream > settle, receipt
{
  const challenge = { x402Version: 2, accepts: [{ scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0x1111111111111111111111111111111111111111", maxTimeoutSeconds: 60 }], resource: { url: "https://api.example.org/x", serviceName: "Ex" } };
  const up = (u) => {
    if (u.includes("discovery/merchant")) return new Response(JSON.stringify({ pagination: { total: 1 }, resources: [{ resource: "https://api.example.org/x", quality: { l30DaysUniquePayers: 12, l30DaysTotalCalls: 40, lastCalledAt: "2026-12-04T00:00:00Z" } }] }));
    return new Response(JSON.stringify(challenge), { status: 402, headers: { "payment-required": Buffer.from(JSON.stringify(challenge)).toString("base64") } });
  };
  const r = await call("preflight", { url: "https://api.example.org/x" }, { headers: { "payment-signature": sig }, upstream: up });
  ok(r.res.code === 200 && r.calls[0] === "verify" && r.calls[r.calls.length - 1] === "settle", "preflight paid: verify > upstream > settle -> 200 (" + r.calls.join(">") + ")");
  ok(r.res.body.verdict === "allow" && r.res.body.cheapest_usdc_option.price_usd === 0.01 && r.res.body.bazaar.payers_30d === 12, "preflight result: allow, $0.01, 12 payers");
  ok(r.res.body.x402.paid && r.res.body.x402.amount === "0.005" && r.res.h["payment-response"], "x402 receipt block + PAYMENT-RESPONSE header");
  const settleBody = JSON.parse(r.sent.settle.body);
  ok(settleBody.paymentRequirements.payTo === PAYTO && settleBody.paymentPayload.extensions.bazaar && settleBody.paymentPayload.resource.url.endsWith("/api/x402/preflight"), "settle carries our payTo + bazaar + resource");
  ok(r.sent.verify.url.startsWith("https://facilitator.payai.network"), "no CDP keys -> payai facilitator");
  const r2 = await call("preflight", { url: "https://api.example.org/x" }, { headers: { "x-payment": sig }, settle: { success: false, errorReason: "settle_failed" }, upstream: up });
  ok(r2.res.code === 402 && r2.res.body.error === "settle_failed", "settle failure -> 402, no product returned");
}

// ---------- 3. unit logic ----------
ok(editDistance("expresss", "express") === 1 && editDistance("lodahs", "lodash") === 1 && editDistance("react", "vue", 2) > 2, "edit distance (incl. transposition)");
ok(nearestPopular("npm", "expresss").nearest.name === "express", "typo of express detected");
ok(nearestPopular("npm", "express").is_popular === true, "express is popular");
ok(nearestPopular("npm", "@types/node").skipped === "scoped_package", "scoped names skip lookalike check");
ok(nearestPopular("pypi", "python_dateutil").is_popular === true, "PyPI name normalisation (python_dateutil == python-dateutil)");
ok(verdictFor("npm", "nope-zz", { exists: false }, { checked: false }, {}).verdict === "block", "nonexistent package -> block");
ok(verdictFor("npm", "x", { exists: true, first_published: "2010-01-01", weekly_downloads: 5e6 }, { checked: true, malware_advisories: [{ id: "MAL-1" }], advisories_listing_latest_version: [] }, { is_popular: false }).verdict === "block", "malware advisory -> block");
ok(verdictFor("npm", "x", { exists: true, first_published: new Date().toISOString(), weekly_downloads: 3 }, { checked: true, malware_advisories: [], advisories_listing_latest_version: [] }, { is_popular: false }).verdict === "review", "new + tiny downloads -> review");
ok(verdictFor("npm", "x", { exists: true, first_published: "2012-01-01", weekly_downloads: 5e6, install_scripts: [] }, { checked: true, malware_advisories: [], advisories_listing_latest_version: [] }, { is_popular: true }).verdict === "install", "established clean -> install");
ok(isPrivateIp("10.2.3.4") && isPrivateIp("169.254.169.254") && isPrivateIp("::1") && isPrivateIp("::ffff:127.0.0.1") && isPrivateIp("fd00::1") && !isPrivateIp("76.76.21.21"), "private IP detection");
ok(!parsePublicUrl("http://user:pw@example.com/").ok && !parsePublicUrl("https://example.com:8443/").ok && parsePublicUrl("https://example.com/x").ok, "URL guard: creds/ports refused");
{
  const v1 = normaliseAccept({ scheme: "exact", network: "base", maxAmountRequired: "20000", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", payTo: "0xabc" });
  ok(v1.network === "eip155:8453" && v1.price_usd === 0.02 && v1.asset_is_usdc, "v1 accept normalised (base, maxAmountRequired)");
  const fake = normaliseAccept({ network: "eip155:8453", amount: "1000000", asset: "0x0000000000000000000000000000000000000001", payTo: "0xabc" });
  ok(!fake.asset_is_usdc && fake.price_usd === null, "unknown token is not treated as USDC");
  const a = analyse402({ status: 402, headers: {}, bodyText: JSON.stringify({ x402Version: 2, accepts: [{ network: "eip155:8453", amount: "1000000", asset: "0x0000000000000000000000000000000000000001", payTo: "0xabc" }] }) });
  ok(decide(a, { checked: true, listed: true, payers_30d: 3 }, 1).verdict === "block", "no USDC option -> block");
  const a2 = analyse402({ status: 200, headers: {}, bodyText: "<html>" });
  ok(decide(a2, null, 1).verdict === "block" && a2.flags.includes("returned_content_without_payment"), "200 without payment -> block (not an x402 endpoint)");
  const h = { x402Version: 2, accepts: [{ amount: "1", network: "eip155:8453" }] };
  const a3 = analyse402({ status: 402, headers: { "payment-required": Buffer.from(JSON.stringify(h)).toString("base64") }, bodyText: JSON.stringify({ x402Version: 2, accepts: [{ network: "eip155:8453", amount: "1" }] }) });
  ok(!a3.flags.includes("header_and_body_challenge_differ"), "key order differences are not a header/body mismatch");
}
{
  const answers = extractAll({
    refund: { items: [{ type: "Policy", policy_type: "refund", url: "https://s/policies/refund-policy", body: "You have 30 days from the date of delivery to return your item. We do not offer exchanges. The customer is responsible for return shipping." }] },
    shipping: { items: [{ answer: "The store ships to the following locations: US, CA, GB" }, { type: "Policy", policy_type: "shipping", url: "https://s/policies/shipping-policy", body: "Free standard shipping on orders over $75. Order by December 15 for delivery before Christmas." }] },
  });
  const g = Object.fromEntries(answers.map((a) => [a.key, a]));
  ok(g.returns_window.window_days === 30 && g.exchanges.value === "no" && g.return_shipping.paid_by === "customer", "refund extraction: 30 days, no exchanges, customer pays");
  ok(g.international_shipping.value === "yes" && g.international_shipping.ships_to.length === 3, "ships-to zones parsed");
  ok(g.free_shipping_threshold.threshold === 75 && g.free_shipping_threshold.currency === "USD", "free shipping over $75");
  ok(g.holiday_cutoff.verdict === "present", "dated holiday cutoff found");
  const err = extractAll({ refund: { items: [], error: "ERROR: x" }, shipping: { items: [] } });
  ok(err.filter((a) => a.verdict === "error").length === 3, "refund call error -> its 3 answers marked error");
  const kylie = extractAll({ refund: { items: [{ type: "Policy", body: "If you pay with a card in a different currency, an exchange rate may apply to your order refund." }] }, shipping: { items: [] } });
  ok(kylie.find((a) => a.key === "exchanges").verdict === "missing", "currency 'exchange rate' is not an exchange policy");
}

// ---------- 4. live upstreams through the full handler (mock facilitator only) ----------
if (LIVE) {
  const liveUp = (u, o) => realFetch(u, o);
  let r = await call("package-guard", { ecosystem: "npm", name: "unused-imports" }, { headers: { "payment-signature": sig }, upstream: liveUp });
  ok(r.res.code === 200 && r.res.body.verdict === "block" && r.res.body.advisories.malware_advisories.some((m) => m.id === "MAL-2025-48781"), "LIVE package-guard unused-imports -> block (MAL-2025-48781), settled");
  r = await call("package-guard", { ecosystem: "pypi", name: "reqeusts" }, { headers: { "payment-signature": sig }, upstream: liveUp });
  ok(r.res.code === 200 && r.res.body.verdict === "block" && r.res.body.reasons.includes("did_you_mean:requests"), "LIVE package-guard pypi reqeusts -> block, did_you_mean requests");
  r = await call("package-guard", { ecosystem: "npm", name: "express" }, { headers: { "payment-signature": sig }, upstream: liveUp });
  ok(r.res.code === 200 && r.res.body.verdict === "install", "LIVE package-guard express -> install");
  r = await call("preflight", { url: "https://sipiteno.com/api/x402-store-check" }, { headers: { "payment-signature": sig }, upstream: liveUp, lookup: dohLookup });
  ok(r.res.code === 200 && r.res.body.verdict === "allow" && r.res.body.cheapest_usdc_option.pay_to === PAYTO && r.res.body.bazaar.listed === true, "LIVE preflight on our Store Check -> allow, listed, $" + (r.res.body.cheapest_usdc_option || {}).price_usd);
  r = await call("preflight", { url: "https://example.com/" }, { headers: { "payment-signature": sig }, upstream: liveUp, lookup: dohLookup });
  ok(r.res.code === 200 && r.res.body.verdict === "block", "LIVE preflight example.com (not x402) -> block (charged: it is an answer)");
  r = await call("store-policy", { domain: "allbirds.com" }, { headers: { "payment-signature": sig }, upstream: liveUp, lookup: dohLookup });
  ok(r.res.code === 200 && r.res.body.score >= 3 && r.calls.includes("settle"), "LIVE store-policy allbirds.com -> score " + r.res.body.score + ", settled");
  r = await call("store-policy", { domain: "example.com" }, { headers: { "payment-signature": sig }, upstream: liveUp, lookup: dohLookup });
  ok(r.res.code === 424 && !r.calls.includes("settle"), "LIVE store-policy example.com (no /api/mcp) -> 424, NOT settled");
  r = await call("store-policy", { domain: "nonexistent-store-zzzq.com" }, { headers: { "payment-signature": sig }, upstream: liveUp, lookup: dohLookup });
  ok(r.res.code === 424 && !r.calls.includes("settle"), "LIVE store-policy nonexistent domain -> 424, NOT settled");
}

console.log(`\n${passes} passed, ${fails} failed${LIVE ? " (with live upstreams)" : ""}`);
process.exit(fails ? 1 : 0);
