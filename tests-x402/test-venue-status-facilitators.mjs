import "./fixtures/legacy-settlement-proof.mjs";
// Facilitator venues (payai / cdp / roundhouse / x402.org) in venue-status.
// Offline checks: all upstream feeds are mocked, time is injected.
// Run: node tests-x402/test-venue-status-facilitators.mjs
import { venueStatusTool, serveVenueStatusPreview, resetVenueStatusCache, VENUE_SOURCES } from "../api/_lib/x402tools/venue-status.mjs";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import handler from "../api/x402/[tool].mjs";

const PAYTO_EXACT = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO_EXACT;

const T0 = Date.parse("2027-01-01T00:00:00Z");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// /supported fixture: the shape verified live on x402.roundhouse.md.
const SUPPORTED = [
  { x402Version: 2, scheme: "exact", network: "eip155:8453", extra: { feePayer: "0xFAC4024325d2960c0Fbb1c0F382296182C9620A7" } },
  { x402Version: 2, scheme: "exact", network: "eip155:56", extra: { assetTransferMethod: "permit2" } },
];
const CREDITS_OK = { status: "available", exhausted: false, remaining: 714 };
const CREDITS_EXHAUSTED = { status: "exhausted", exhausted: true, remaining: 0 };
const CREDITS_UNAVAILABLE = { status: "paused", exhausted: false };

function mkFetch(map, failUrls = []) {
  return async (url, init = {}) => {
    const u = String(url);
    if (failUrls.some((f) => u.includes(f))) throw new Error("connect ECONNREFUSED");
    if (u.includes("/verify") || u.includes("/settle")) return new Response(JSON.stringify({ isValid: true, success: true, payer: "0xpayer", transaction: "0xtx" }));
    for (const [frag, data] of Object.entries(map)) {
      if (u.includes(frag)) {
        if (typeof data === "function") return data(u, init);
        return new Response(JSON.stringify(data));
      }
    }
    return new Response("{}", { status: 200 });
  };
}

const PAYAI_SUPPORTED = VENUE_SOURCES.payai.feeds[0].url;
const PAYAI_CREDITS = VENUE_SOURCES.payai.feeds[1].url;
const ROUNDHOUSE_SUPPORTED = VENUE_SOURCES.roundhouse.feeds[0].url;
const ROUNDHOUSE_RPC = VENUE_SOURCES.roundhouse.relayer.rpc;
const CDP_SUPPORTED = VENUE_SOURCES.cdp.feeds[0].url;
const X402ORG_SUPPORTED = VENUE_SOURCES["x402.org"].feeds[0].url;

ok("payai credits URL uses current payTo", PAYAI_CREDITS === "https://facilitator.payai.network/free-credits?payTo=" + PAYTO_EXACT);

function runTool(query, { fetch, now = T0, reset = true } = {}) {
  if (reset) resetVenueStatusCache();
  const v = venueStatusTool.validate(query);
  if (!v.ok) throw new Error("validate failed: " + v.error);
  return venueStatusTool.run(v.value, { fetch, now });
}

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

function paymentHeader() {
  const accepted = { scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO_EXACT };
  return Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO_EXACT, value: accepted.amount, nonce: "0x01" } } })).toString("base64");
}

// --- validate: facilitator venues accepted ------------------------------------------
ok("payai accepted", venueStatusTool.validate({ venues: "payai" }).ok === true);
ok("cdp accepted", venueStatusTool.validate({ venues: "cdp" }).ok === true);
ok("roundhouse accepted", venueStatusTool.validate({ venues: "roundhouse" }).ok === true);
ok("x402.org accepted", venueStatusTool.validate({ venues: "x402.org" }).ok === true);
ok("unknown facilitator rejected", venueStatusTool.validate({ venues: "lifi" }).error === "unknown_venue");
ok("params venues lists facilitators", ["payai", "cdp", "roundhouse", "x402.org"].every((v) => venueStatusTool.params.venues.description.includes(v)));
ok("available_venues includes facilitators", ["payai", "cdp", "roundhouse", "x402.org"].every((v) => venueStatusTool.outputExample.available_venues.includes(v)));

// --- payai healthy => allow -----------------------------------------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai", action: "payment" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "facilitator.payai.network/free-credits": CREDITS_OK }) });
  ok("payai healthy ok:true", out.ok === true && out.result.decision === "allow" && out.result.can_act === true);
  ok("payai venue allow/normal", out.result.venues[0].decision === "allow" && out.result.venues[0].phase === "normal");
  ok("payai schedule_coverage facilitator", out.result.venues[0].schedule_coverage === "facilitator");
  ok("payai sources both ok", out.result.venues[0].sources.length === 2 && out.result.venues[0].sources.every((s) => s.ok));
}

// --- payai credits exhausted => block --------------------------------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_EXHAUSTED }) });
  ok("payai credits exhausted => block", out.ok === true && out.result.decision === "block" && out.result.can_act === false);
  ok("payai exhausted reason present", out.result.venues[0].reasons.some((r) => r.code === "payai_credits_exhausted"));
}
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_UNAVAILABLE }) });
  ok("payai non-available status => block", out.ok === true && out.result.decision === "block" && out.result.venues[0].reasons.some((r) => r.code === "payai_credits_exhausted"));
}

// --- payai unreachable / malformed => unknown, fail-closed ------------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED }, ["free-credits"]) });
  ok("payai credits endpoint unreachable => unknown 502", out.ok === false && out.status === 502 && out.error === "venue_status_unknown" && out.body.venues[0].decision === "unknown");
}
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": "not-json-string-but-json-of-string" }) });
  ok("payai malformed credits => unknown 502", out.ok === false && out.status === 502 && out.body.venues[0].decision === "unknown");
}
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "facilitator.payai.network": { oops: true } }) });
  ok("payai malformed supported => unknown 502", out.ok === false && out.status === 502 && out.body.venues[0].decision === "unknown");
}

// --- supported without exact/eip155:8453 => block (determinate) --------------------------
resetVenueStatusCache();
{
  const noBase = [{ x402Version: 2, scheme: "exact", network: "eip155:1" }];
  const out = await runTool({ venues: "roundhouse" }, { fetch: mkFetch({ "x402.roundhouse.md/supported": noBase, "mainnet.base.org": () => new Response(JSON.stringify({ error: "no" }), { status: 500 }) }) });
  ok("roundhouse missing base exact => block", out.ok === true && out.result.decision === "block" && out.result.venues[0].reasons.some((r) => r.code === "facilitator_missing_base_exact"));
}

// --- roundhouse healthy with relayer balance sufficient => allow -------------------------
resetVenueStatusCache();
{
  const rpc = (balance) => mkFetch({
    "x402.roundhouse.md/supported": SUPPORTED,
    "mainnet.base.org": (u, init) => {
      const body = JSON.parse(init.body);
      const result = body.method === "eth_getBalance" ? balance : body.method === "eth_gasPrice" ? "0x1" : "0x5208"; // 21000
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    },
  });
  const out = await runTool({ venues: "roundhouse" }, { fetch: rpc("0xde0b6b3a7640000") }); // 1 ETH
  ok("roundhouse relayer funded => allow", out.ok === true && out.result.decision === "allow" && out.result.venues[0].decision === "allow");
  ok("roundhouse relayer ok reason cites balance", out.result.venues[0].reasons.some((r) => r.code === "roundhouse_relayer_ok"));

  resetVenueStatusCache();
  const low = await runTool({ venues: "roundhouse" }, { fetch: rpc("0x0") });
  ok("roundhouse relayer zero balance => block", low.ok === true && low.result.decision === "block" && low.result.venues[0].reasons.some((r) => r.code === "roundhouse_relayer_low_balance"));
}

// --- roundhouse relayer balance NOT obtainable => warn, never fail ------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "roundhouse" }, { fetch: mkFetch({ "x402.roundhouse.md/supported": SUPPORTED }, ["mainnet.base.org"]) });
  ok("roundhouse relayer unknown => allow_with_warning", out.ok === true && out.result.decision === "allow_with_warning" && out.result.can_act === true);
  ok("roundhouse relayer unknown reason", out.result.venues[0].reasons.some((r) => r.code === "roundhouse_relayer_unknown" && /subcheck unknown, venue not failed/i.test(r.message)));
}

// --- cdp + x402.org venues -----------------------------------------------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "cdp" }, { fetch: mkFetch({ "api.cdp.coinbase.com": SUPPORTED }) });
  ok("cdp supported ok => allow", out.ok === true && out.result.decision === "allow");
  resetVenueStatusCache();
  const down = await runTool({ venues: "cdp" }, { fetch: mkFetch({}, ["api.cdp.coinbase.com"]) });
  ok("cdp unreachable => unknown 502 uncharged", down.ok === false && down.status === 502 && down.error === "venue_status_unknown");
  resetVenueStatusCache();
  const org = await runTool({ venues: "x402.org" }, { fetch: mkFetch({ "x402.org": SUPPORTED }) });
  ok("x402.org supported ok => allow", org.ok === true && org.result.decision === "allow");
  resetVenueStatusCache();
  const orgDown = await runTool({ venues: "x402.org" }, { fetch: mkFetch({}, ["x402.org"]) });
  ok("x402.org unreachable => unknown 502", orgDown.ok === false && orgDown.status === 502);
}

// --- mode=any with one usable facilitator venue settles ------------------------------------
resetVenueStatusCache();
{
  const out = await runTool({ venues: "payai,cdp", mode: "any" }, { fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_EXHAUSTED, "api.cdp.coinbase.com": SUPPORTED }) });
  ok("mode any: exhausted payai + healthy cdp => allow_with_warning and charged", out.ok === true && out.result.decision === "allow_with_warning" && out.result.can_act === true);
  ok("mode any keeps payai blocked", out.result.venues.some((v) => v.venue === "payai" && v.decision === "block"));
  resetVenueStatusCache();
  const all = await runTool({ venues: "payai,cdp" }, { fetch: mkFetch({}, ["facilitator.payai.network", "api.cdp.coinbase.com"]) });
  ok("mode all both unknown => 502 uncharged", all.ok === false && all.status === 502 && all.error === "venue_status_unknown");
}

// --- paid handler contract ------------------------------------------------------------------
resetVenueStatusCache();
{
  const res = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status", venues: "payai" } }, res, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_OK }) });
  ok("paid unpaid GET 402 for payai venue", res.code === 402 && res.body && res.body.x402Version === 2);
  ok("402 amount 10000 payTo current wallet", String(res.body.accepts[0].amount) === "10000" && res.body.accepts[0].payTo === PAYTO_EXACT);

  resetVenueStatusCache();
  const calls = [];
  const paidFetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("/verify") || u.includes("/settle")) return new Response(JSON.stringify({ isValid: true, success: true, payer: "0xpayer", transaction: "0xtx" }));
    if (u.includes("free-credits")) return new Response(JSON.stringify(CREDITS_EXHAUSTED));
    if (u.includes("facilitator.payai.network")) return new Response(JSON.stringify(SUPPORTED));
    return new Response("{}", { status: 200 });
  };
  const paidRes = mkRes();
  await servePaid(venueStatusTool, { method: "GET", url: "/api/x402/venue-status?venues=payai", headers: { "payment-signature": paymentHeader() }, query: { venues: "payai" } }, paidRes, { fetch: paidFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid payai credits exhausted => 200 decision block", paidRes.code === 200 && paidRes.body && paidRes.body.decision === "block");
  ok("paid determinate block settles once", calls.filter((u) => u.endsWith("/settle")).length === 1);

  resetVenueStatusCache();
  const unknownRes = mkRes();
  const unknownFetch = async (url) => {
    const u = String(url);
    if (u.includes("/verify") || u.includes("/settle")) return new Response(JSON.stringify({ isValid: true, success: true, payer: "0xpayer", transaction: "0xtx" }));
    throw new Error("down");
  };
  await servePaid(venueStatusTool, { method: "GET", url: "/api/x402/venue-status?venues=payai", headers: { "payment-signature": paymentHeader() }, query: { venues: "payai" } }, unknownRes, { fetch: unknownFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid unreachable facilitator source => 502 charged:false", unknownRes.code === 502 && unknownRes.body && unknownRes.body.charged === false && unknownRes.body.error === "venue_status_unknown");
}

// --- free preview works for facilitator venues ----------------------------------------------
resetVenueStatusCache();
{
  const res = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "payai" } }, res, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_OK }) });
  ok("preview payai 200", res.code === 200 && res.body && res.body.preview === true && res.body.charged === false);
  ok("preview payai decision allow", res.body.result && res.body.result.decision === "allow");
  ok("preview payai official source", res.body.result.official_source === "https://facilitator.payai.network");

  resetVenueStatusCache();
  const exhausted = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "payai" } }, exhausted, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: mkFetch({ "facilitator.payai.network/supported": SUPPORTED, "free-credits": CREDITS_EXHAUSTED }) });
  ok("preview payai exhausted says block", exhausted.code === 200 && exhausted.body.result.decision === "block");

  resetVenueStatusCache();
  const down = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "roundhouse" } }, down, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: mkFetch({}, ["x402.roundhouse.md"]) });
  ok("preview roundhouse unreachable says unknown", down.code === 200 && down.body.result.decision === "unknown" && down.body.result.phase === "unknown");
}

// --- existing exchange venues unaffected ------------------------------------------------------
resetVenueStatusCache();
{
  const summary = {
    page: { status: { indicator: "none" }, updated_at: "2026-12-31T00:00:00Z", url: "https://status.example.com" },
    components: [{ id: "c1", name: "Exchange", status: "operational" }],
    incidents: [],
    scheduled_maintenances: [],
  };
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ "status.coinbase.com": summary }) });
  ok("coinbase statuspage venue still allow", out.ok === true && out.result.decision === "allow" && out.result.venues[0].schedule_coverage === "structured");
}

// --- /supported {kinds:[...]} shape (live PayAI + Roundhouse shape) -------------------
{
  // Real facilitators wrap the kind list in { kinds: [...] } (verified live on
  // facilitator.payai.network and x402.roundhouse.md, 1 Jan 2027). The parser
  // must accept that shape, not only a bare array, or every facilitator venue
  // collapses to unknown.
  const KINDS_WRAPPED = { kinds: SUPPORTED };
  const out = await runTool({ venues: "payai" }, { fetch: mkFetch({ "free-credits": CREDITS_OK, [PAYAI_SUPPORTED.split("/supported")[0].slice("https://".length)]: KINDS_WRAPPED }) });
  if (!(out.ok === true && out.result.decision === "allow")) console.log("DEBUG payai:", JSON.stringify(out).slice(0, 600), VENUE_SOURCES.payai.feeds.map((f) => f.url), VENUE_SOURCES.roundhouse.relayer);
  ok("payai kinds-wrapped supported => allow", out.ok === true && out.result.decision === "allow" && !(out.result.reasons || []).some((r) => r.code === "facilitator_supported_malformed"));
  const roundhouseRpcMock = VENUE_SOURCES.roundhouse.relayer.rpc;
  const rpcHandler = (u, init) => {
    const body = JSON.parse(String(init.body || "{}"));
    const result = body.method === "eth_getBalance" ? "0xDE0B6B3A7640000" : body.method === "eth_gasPrice" ? "0x1" : "0x5208";
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  };
  const out2 = await runTool({ venues: "roundhouse" }, { fetch: mkFetch({ [roundhouseRpcMock.replace("https://", "")]: rpcHandler, [ROUNDHOUSE_SUPPORTED.split("/supported")[0].slice("https://".length)]: KINDS_WRAPPED }) });
  if (!(out2.ok === true && out2.result.decision === "allow")) console.log("DEBUG roundhouse:", JSON.stringify(out2).slice(0, 600));
  ok("roundhouse kinds-wrapped supported => allow", out2.ok === true && out2.result.decision === "allow");
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
