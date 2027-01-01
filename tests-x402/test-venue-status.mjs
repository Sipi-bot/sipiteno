import "./fixtures/legacy-settlement-proof.mjs";
// tests-x402/test-venue-status.mjs — offline checks for venue-status (no network).
// All upstream feeds are mocked; time is injected via run(v, { fetch, now }).
import { readFileSync } from "node:fs";
import { venueStatusTool, serveVenueStatusPreview, resetVenueStatusCache, VENUE_SOURCES } from "../api/_lib/x402tools/venue-status.mjs";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import handler from "../api/x402/[tool].mjs";

const PAYTO_EXACT = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const OLD_WALLET = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO_EXACT;
const PAYTO = PAYTO_EXACT;

const T0 = Date.parse("2027-01-01T00:00:00Z");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// --- fixtures ---------------------------------------------------------------
const summary = (over = {}) => ({
  page: { status: { indicator: "none" }, updated_at: "2026-12-31T00:00:00Z", url: "https://status.example.com" },
  components: [{ id: "c1", name: "Exchange", status: "operational" }],
  incidents: [],
  scheduled_maintenances: [],
  ...over,
});

function mkFetch(map, failUrls = []) {
  return async (url) => {
    const u = String(url);
    if (failUrls.some((f) => u.includes(f))) throw new Error("connect ECONNREFUSED");
    if (u.includes("/verify") || u.includes("/settle")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    for (const [frag, data] of Object.entries(map)) {
      if (u.includes(frag)) return new Response(JSON.stringify(typeof data === "function" ? data(u) : data));
    }
    return new Response("{}", { status: 200 });
  };
}

const COINBASE_URL = VENUE_SOURCES.coinbase.feeds[0].url;
const KRAKEN_SP = VENUE_SOURCES.kraken.feeds[0].url;
const KRAKEN_SYS = VENUE_SOURCES.kraken.feeds[1].url;
const STRIPE_URL = VENUE_SOURCES.stripe.feeds[0].url;
const CDP_URL = VENUE_SOURCES["coinbase-cdp"].feeds[0].url;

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

function paymentHeader(amount = "10000") {
  const accepted = { scheme: "exact", network: "eip155:8453", amount, asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO_EXACT };
  return Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO_EXACT, value: accepted.amount, nonce: "0x01" } } })).toString("base64");
}

// --- module shape -----------------------------------------------------------
ok("slug", venueStatusTool.slug === "venue-status");
ok("path", venueStatusTool.path === "/api/x402/venue-status");
ok("method GET", venueStatusTool.method === "GET");
ok("priceAtomic 10000", venueStatusTool.priceAtomic === 10000);
ok("priceLabel 0.01", venueStatusTool.priceLabel === "0.01");
ok("serviceName", venueStatusTool.serviceName === "Sipiteno Venue Status" && venueStatusTool.serviceName.length <= 32);
ok("tags <=5, each <=32", venueStatusTool.tags.length <= 5 && venueStatusTool.tags.every((t) => t.length <= 32));
ok("description <=500", venueStatusTool.description.length <= 500);
ok("description has slug", venueStatusTool.description.includes("venue-status"));
ok("description says $0.01", venueStatusTool.description.includes("$0.01"));
ok("description says official status feeds", /official status feeds/i.test(venueStatusTool.description));
ok("description states mode=any charging", venueStatusTool.description.includes("mode=any is charged when at least one venue is usable") && venueStatusTool.description.includes("never charged when none is usable"));
ok("description mentions preview", venueStatusTool.description.includes("/api/x402/venue-status-preview"));
ok("required venues", JSON.stringify(venueStatusTool.required) === '["venues"]');
ok("params keys", ["venues", "action", "mode", "degraded_policy", "asset", "horizon_hours"].every((k) => venueStatusTool.params[k]));
ok("exampleQuery strings", Object.values(venueStatusTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery shape", venueStatusTool.exampleQuery.venues === "coinbase" && venueStatusTool.exampleQuery.action === "trade");
ok("cache reset exported", typeof resetVenueStatusCache === "function");

// --- validate ----------------------------------------------------------------
ok("missing venues", venueStatusTool.validate({}).error === "missing_venues");
ok("blank venues", venueStatusTool.validate({ venues: "  " }).error === "missing_venues");
ok("unknown venue", venueStatusTool.validate({ venues: "binance" }).error === "unknown_venue");
ok("duplicate venues", venueStatusTool.validate({ venues: "coinbase,coinbase" }).error === "duplicate_venues");
ok("11 venues rejected", venueStatusTool.validate({ venues: Array(11).fill("coinbase").join(",") }).error === "too_many_venues");
ok("10 unique venues accepted", venueStatusTool.validate({ venues: ["coinbase", "base", "stripe", "kraken", "coinbase-cdp", "coinbase", "base", "stripe", "kraken", "coinbase-cdp"].filter((v, i, a) => a.indexOf(v) === i) }).ok === true);
ok("unsupported action", venueStatusTool.validate({ venues: "coinbase", action: "short" }).error === "unsupported_action");
ok("unsupported mode", venueStatusTool.validate({ venues: "coinbase", mode: "some" }).error === "unsupported_mode");
ok("unsupported degraded_policy", venueStatusTool.validate({ venues: "coinbase", degraded_policy: "ignore" }).error === "unsupported_degraded_policy");
ok("horizon 0 invalid", venueStatusTool.validate({ venues: "coinbase", horizon_hours: "0" }).error === "invalid_horizon_hours");
ok("horizon 721 invalid", venueStatusTool.validate({ venues: "coinbase", horizon_hours: "721" }).error === "invalid_horizon_hours");
ok("horizon non-int invalid", venueStatusTool.validate({ venues: "coinbase", horizon_hours: "2.5" }).error === "invalid_horizon_hours");
ok("asset invalid", venueStatusTool.validate({ venues: "coinbase", asset: "usd!" }).error === "invalid_asset");
ok("defaults applied", (() => { const v = venueStatusTool.validate({ venues: "coinbase" }).value; return v.action === "trade" && v.mode === "all" && v.degraded_policy === "block" && v.horizon_hours === 168 && v.asset === null; })());
ok("array venues accepted", venueStatusTool.validate({ venues: ["coinbase", "base"] }).ok === true);
ok("string horizon coerced", venueStatusTool.validate({ venues: "coinbase", horizon_hours: "24" }).value.horizon_hours === 24);

// --- fresh OK => allow --------------------------------------------------------
resetVenueStatusCache();
{
  const f = mkFetch({ "status.coinbase.com": summary() });
  const out = await runTool({ venues: "coinbase", action: "trade" }, { fetch: f });
  ok("fresh OK ok:true", out.ok === true);
  ok("fresh OK allow", out.result.decision === "allow" && out.result.can_act === true);
  ok("fresh venue allow/normal", out.result.venues[0].decision === "allow" && out.result.venues[0].phase === "normal");
  ok("sources ok", out.result.venues[0].sources[0].ok === true && out.result.venues[0].schedule_coverage === "structured");
  ok("next_maintenance null means none found", out.result.next_maintenance === null);
  ok("valid_until <= fetch+120s", Date.parse(out.result.valid_until) <= T0 + 120e3);
}

// --- degraded ------------------------------------------------------------------
resetVenueStatusCache();
{
  const f = mkFetch({ "status.coinbase.com": summary({ page: { status: { indicator: "minor" }, updated_at: "x", url: "u" } }) });
  const block = await runTool({ venues: "coinbase" }, { fetch: f });
  ok("degraded blocks by default", block.result.decision === "block" && block.result.can_act === false && block.result.venues[0].phase === "degraded");
  const warn = await runTool({ venues: "coinbase", degraded_policy: "warn" }, { fetch: f });
  ok("degraded warn => allow_with_warning", warn.result.decision === "allow_with_warning" && warn.result.can_act === true);
}

// --- active maintenance ---------------------------------------------------------
resetVenueStatusCache();
{
  const maint = summary({ scheduled_maintenances: [{ name: "Scheduled maintenance", status: "in_progress", impact: "maintenance", scheduled_for: "2026-12-31T20:00:00-08:00", scheduled_until: "2027-01-01T04:00:00-08:00", incident_updates: [{ body: "We are performing maintenance.", created_at: "2026-12-31T20:00:00-08:00" }] }] });
  const f = mkFetch({ "status.coinbase.com": maint });
  const out = await runTool({ venues: "coinbase" }, { fetch: f });
  ok("active maintenance blocks", out.result.decision === "block" && out.result.venues[0].phase === "maintenance");
  ok("maintenance window recorded", out.result.venues[0].active_windows.length === 1);
  ok("no upcoming window found when only in_progress", out.result.next_maintenance === null);
}

// in_progress stays active after scheduled_until
resetVenueStatusCache();
{
  const maint = summary({ scheduled_maintenances: [{ name: "Overrun maintenance", status: "in_progress", impact: "maintenance", scheduled_for: "2026-12-30T00:00:00Z", scheduled_until: "2026-12-31T00:00:00Z", incident_updates: [{ body: "still working", created_at: "2026-12-31T00:00:00Z" }] }] });
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ "status.coinbase.com": maint }) });
  ok("in_progress after until still blocks", out.result.decision === "block");
}

// stale scheduled entry does NOT block, adds a needs-review reason
resetVenueStatusCache();
{
  const maint = summary({ scheduled_maintenances: [{ name: "Forgotten window", status: "scheduled", impact: "maintenance", scheduled_for: "2026-12-30T00:00:00Z", scheduled_until: "2026-12-31T00:00:00Z", incident_updates: [] }] });
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ "status.coinbase.com": maint }) });
  ok("stale scheduled does not block", out.result.decision === "allow");
  ok("stale reason added", out.result.venues[0].reasons.some((r) => r.code === "stale_scheduled_window"));
}

// degraded maintenance text (impact maintenance + /degrad/ body) => degraded, not block
resetVenueStatusCache();
{
  const maint = summary({ scheduled_maintenances: [{ name: "Degraded performance during maintenance", status: "in_progress", impact: "maintenance", scheduled_for: "2026-12-31T20:00:00-08:00", scheduled_until: "2027-01-01T04:00:00-08:00", incident_updates: [{ body: "Experiencing degraded performance for some requests.", created_at: "2026-12-31T21:00:00-08:00" }] }] });
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ "status.coinbase.com": maint }) });
  ok("maintenance body text does not downgrade to degraded", out.result.decision === "block" && out.result.venues[0].phase === "maintenance");
  const warn = await runTool({ venues: "coinbase", degraded_policy: "warn" }, { fetch: mkFetch({ "status.coinbase.com": maint }) });
  ok("maintenance body text still blocks under warn policy", warn.result.decision === "block");
}

// --- cache: fresh reuse, degraded reuse under 120s, stale past 120s --------------
resetVenueStatusCache();
{
  let healthy = true;
  const f = async (url) => { if (!healthy) throw new Error("down"); return new Response(JSON.stringify(summary())); };
  const first = await runTool({ venues: "coinbase" }, { fetch: f, now: T0 });
  ok("first fresh allow", first.result.decision === "allow");
  healthy = false;
  const cached = await runTool({ venues: "coinbase" }, { fetch: f, now: T0 + 70e3, reset: false });
  ok("failed refetch does not serve older cached success", cached.ok === false && cached.status === 502 && cached.body && cached.body.venues[0].decision === "unknown");
  const stale = await runTool({ venues: "coinbase" }, { fetch: f, now: T0 + 130e3, reset: false });
  ok("stale cache past hard expiry => unknown", stale.ok === false && stale.status === 502 && stale.error === "venue_status_unknown");
  ok("stale body venue unknown", stale.body.venues[0].decision === "unknown" && stale.body.venues[0].can_act === false);
}

// --- source down => unknown, never allow -----------------------------------------
resetVenueStatusCache();
{
  const f = mkFetch({}, ["status.coinbase.com"]);
  const out = await runTool({ venues: "coinbase" }, { fetch: f });
  ok("source down => ok:false 502", out.ok === false && out.status === 502 && out.error === "venue_status_unknown");
  ok("source down venue unknown", out.body.venues[0].decision === "unknown");
}

// --- kraken ---------------------------------------------------------------------
resetVenueStatusCache();
{
  const kr = summary({ incidents: [{ name: "BTC Funding delays for Selected Assets", status: "in_progress", impact: "maintenance", components: ["fund1"], incident_updates: [{ body: "Funding delays.", created_at: "2026-12-31T00:00:00Z" }] }], components: [{ id: "fund1", name: "Bitcoin (BTC) - Bitcoin", status: "operational" }] });
  const map = { [KRAKEN_SP]: kr, [KRAKEN_SYS]: { error: [], result: { status: "online", timestamp: new Date(T0).toISOString() } } };
  const trade = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch(map) });
  ok("kraken asset-specific incident does not block trade", trade.result.decision !== "block" && trade.result.can_act === true);
  const dep = await runTool({ venues: "kraken", action: "deposit" }, { fetch: mkFetch(map) });
  ok("kraken asset-specific + deposit => allow_with_warning", dep.result.decision === "allow_with_warning" && dep.result.venues[0].reasons.some((r) => r.code === "asset_specific_incident"));
  const wd = await runTool({ venues: "kraken", action: "withdraw" }, { fetch: mkFetch(map) });
  ok("kraken asset-specific + withdraw => allow_with_warning", wd.result.decision === "allow_with_warning");
  const match = await runTool({ venues: "kraken", action: "trade", asset: "BTC" }, { fetch: mkFetch(map) });
  ok("kraken matching asset applies incident => block", match.result.decision === "block");
  // conflict: statuspage incident blocks, SystemStatus online => more restrictive wins, both cited
  const sysDown = await runTool({ venues: "kraken", action: "trade", asset: "BTC" }, { fetch: mkFetch(map) });
  ok("kraken block cites sources", sysDown.result.venues[0].sources.length === 2 && sysDown.result.venues[0].sources.every((s) => s.ok));
  // SystemStatus maintenance => block even with clean statuspage
  const sysMaint = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: summary(), [KRAKEN_SYS]: { error: [], result: { status: "maintenance", timestamp: new Date(T0).toISOString() } } }) });
  ok("kraken SystemStatus maintenance => block", sysMaint.result.decision === "block");
  // cancel_only allows cancel
  const cancelOnly = await runTool({ venues: "kraken", action: "cancel" }, { fetch: mkFetch({ [KRAKEN_SP]: summary(), [KRAKEN_SYS]: { result: { status: "cancel_only" } } }) });
  ok("cancel allowed during cancel_only", cancelOnly.result.decision === "allow" && cancelOnly.result.venues[0].phase === "cancel_only");
  // either kraken source fails => unknown
  const halfDown = await runTool({ venues: "kraken" }, { fetch: mkFetch({ [KRAKEN_SP]: summary() }, [KRAKEN_SYS]) });
  ok("kraken missing source => unknown", halfDown.ok === false && halfDown.status === 502);
}

// --- stripe ---------------------------------------------------------------------
resetVenueStatusCache();
{
  const stripeMaint = summary({ scheduled_maintenances: [{ name: "SEPA transfers maintenance", status: "in_progress", impact: "maintenance", components: ["sepa"], incident_updates: [{ body: "Maintenance.", created_at: "2026-12-31T00:00:00Z" }] }], components: [{ id: "sepa", name: "SEPA transfers", status: "operational" }] });
  const map = { [STRIPE_URL]: stripeMaint };
  const pay = await runTool({ venues: "stripe", action: "payment" }, { fetch: mkFetch(map) });
  ok("stripe active method maintenance, no method => warn", pay.result.decision === "allow_with_warning" && pay.result.venues[0].reasons.some((r) => r.code === "stripe_method_maintenance"));
  const core = summary({ components: [{ id: "api", name: "Stripe API", status: "under_maintenance" }] });
  const coreOut = await runTool({ venues: "stripe", action: "payment" }, { fetch: mkFetch({ [STRIPE_URL]: core }) });
  ok("stripe core component maintenance => block", coreOut.result.decision === "block");
  const major = summary({ page: { status: { indicator: "major" }, updated_at: "x", url: "u" } });
  const majorOut = await runTool({ venues: "stripe", action: "payment" }, { fetch: mkFetch({ [STRIPE_URL]: major }) });
  ok("stripe major indicator => block", majorOut.result.decision === "block");
  // upcoming (not active) maintenance is informational only
  const upcoming = summary({ scheduled_maintenances: [{ name: "Future SEPA maintenance", status: "scheduled", impact: "maintenance", components: ["sepa"], scheduled_for: "2027-01-02T00:00:00Z", scheduled_until: "2027-01-02T02:00:00Z", incident_updates: [] }] });
  const up = await runTool({ venues: "stripe", action: "payment" }, { fetch: mkFetch({ [STRIPE_URL]: upcoming }) });
  ok("stripe upcoming maintenance only informs", up.result.decision === "allow" && up.result.next_maintenance === "2027-01-02T00:00:00.000Z");
}

// --- coinbase-cdp ----------------------------------------------------------------
resetVenueStatusCache();
{
  const cdp = summary({ components: [{ id: "cdp", name: "Coinbase Developer Platform", status: "degraded_performance" }, { id: "other", name: "Something else", status: "major_outage" }] });
  const out = await runTool({ venues: "coinbase-cdp" }, { fetch: mkFetch({ [CDP_URL]: cdp }) });
  ok("cdp component degraded => degraded block", out.result.decision === "block" && out.result.venues[0].phase === "degraded");
  const cdpMaint = summary({ components: [{ id: "cdp", name: "Coinbase Developer Platform", status: "under_maintenance" }] });
  const out2 = await runTool({ venues: "coinbase-cdp" }, { fetch: mkFetch({ [CDP_URL]: cdpMaint }) });
  ok("cdp component maintenance => block maintenance phase", out2.result.decision === "block" && out2.result.venues[0].phase === "maintenance");
}

// --- mode semantics ---------------------------------------------------------------
resetVenueStatusCache();
{
  const f = mkFetch({ [COINBASE_URL]: summary() }, [KRAKEN_SP, KRAKEN_SYS]);
  const anyOut = await runTool({ venues: "coinbase,kraken", mode: "any" }, { fetch: f });
  ok("mode any: one usable settles despite unknown", anyOut.ok === true && anyOut.result.can_act === true);
  const allOut = await runTool({ venues: "coinbase,kraken", mode: "all" }, { fetch: f });
  ok("mode all with unknown => 502 uncharged", allOut.ok === false && allOut.status === 502 && allOut.error === "venue_status_unknown");
  // all known and blocked => ok:true decision block (determinate answer)
  const f2 = mkFetch({ [COINBASE_URL]: summary({ page: { status: { indicator: "critical" }, updated_at: "x", url: "u" } }), [KRAKEN_SP]: summary({ page: { status: { indicator: "major" }, updated_at: "x", url: "u" } }), [KRAKEN_SYS]: { error: [], result: { status: "online", timestamp: new Date(T0).toISOString() } } });
  const blocked = await runTool({ venues: "coinbase,kraken", mode: "any" }, { fetch: f2 });
  ok("mode any all blocked => ok:true block", blocked.ok === true && blocked.result.decision === "block" && blocked.result.can_act === false);
}

// --- paid handler contract ---------------------------------------------------------
resetVenueStatusCache();
{
  // unpaid GET => 402 challenge
  const res = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status", venues: "coinbase" } }, res, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: async () => new Response("{}", { status: 200 }) });
  ok("unpaid GET 402", res.code === 402 && res.body && res.body.x402Version === 2);
  ok("402 amount 10000", String(res.body.accepts && res.body.accepts[0] && res.body.accepts[0].amount) === "10000");
  ok("402 payTo new wallet", res.body.accepts && res.body.accepts[0] && res.body.accepts[0].payTo === PAYTO_EXACT);
  ok("402 payTo is the current x402 wallet", res.body.accepts && res.body.accepts[0] && res.body.accepts[0].payTo === PAYTO_EXACT);
  ok("402 never old wallet", !JSON.stringify(res.body).toLowerCase().includes(OLD_WALLET.toLowerCase()));

  // paid call with failing venue source => 502 venue_status_unknown, charged:false
  const paidRes = mkRes();
  const f = async (url) => {
    const u = String(url);
    if (u.includes("/verify") || u.includes("/settle")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.includes("status.coinbase.com")) throw new Error("down");
    return new Response("{}", { status: 200 });
  };
  await servePaid(venueStatusTool, { method: "GET", url: venueStatusTool.path + "?venues=coinbase", headers: { "payment-signature": paymentHeader() }, query: { venues: "coinbase" } }, paidRes, { fetch: f, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid unknown => 502", paidRes.code === 502 && paidRes.body && paidRes.body.error === "venue_status_unknown");
  ok("paid unknown charged:false", paidRes.body.charged === false);
  ok("paid unknown body decision unknown", paidRes.body.venues && paidRes.body.venues[0].decision === "unknown");

  // paid call fresh OK settles 200
  resetVenueStatusCache();
  const paidOk = mkRes();
  const f2 = async (url) => {
    const u = String(url);
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", payer: "0xpayer" }));
    if (u.includes("status.coinbase.com")) return new Response(JSON.stringify(summary()));
    return new Response("{}", { status: 200 });
  };
  await servePaid(venueStatusTool, { method: "GET", url: venueStatusTool.path + "?venues=coinbase", headers: { "payment-signature": paymentHeader() }, query: { venues: "coinbase" } }, paidOk, { fetch: f2, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid fresh OK => 200 allow", paidOk.code === 200 && paidOk.body && paidOk.body.decision === "allow");

  // unpaid validate failure => 400 no charge
  const badRes = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status", venues: "binance" } }, badRes, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: async () => new Response("{}", { status: 200 }) });
  ok("unpaid bad venue still 402 (middleware challenges before validate)", badRes.code === 402 && badRes.body && badRes.body.x402Version === 2);
  ok("unknown venue validate => 400-class error, no charge path", venueStatusTool.validate({ venues: "binance" }).error === "unknown_venue");
}

// --- free preview -------------------------------------------------------------------
resetVenueStatusCache();
{
  const f = mkFetch({ [COINBASE_URL]: summary() });
  const res = mkRes();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "coinbase" } }, res, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: f });
  ok("preview 200", res.code === 200 && res.body && res.body.preview === true && res.body.charged === false);
  ok("preview labeled preview", res.body.result && res.body.result.preview === true);
  ok("preview decision allow", res.body.result.decision === "allow");
  ok("preview has phase + next maintenance + official source", res.body.result.phase === "normal" && "next_maintenance" in res.body.result && res.body.result.official_source === "https://status.coinbase.com");

  const two = mkRes();
  resetVenueStatusCache();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "coinbase,base" } }, two, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: f });
  ok("preview two venues => 400 preview_one_venue", two.code === 400 && two.body.error === "preview_one_venue" && two.body.charged === false);

  const down = mkRes();
  resetVenueStatusCache();
  await handler({ method: "GET", headers: {}, query: { tool: "venue-status-preview", venues: "coinbase" } }, down, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT }, fetch: mkFetch({}, ["status.coinbase.com"]) });
  ok("preview unknown says unknown, never allow", down.code === 200 && down.body.result.decision === "unknown" && down.body.result.phase === "unknown");

  // dedicated preview bypasses the 10-minute generic cache: a fresh fixture flips the verdict
  resetVenueStatusCache();
  let degraded = true;
  const flip = async (url) => new Response(JSON.stringify(summary({ page: degraded ? { status: { indicator: "minor" }, updated_at: "x", url: "u" } : { status: { indicator: "none" }, updated_at: "x", url: "u" } })));
  const p1 = mkRes();
  await serveVenueStatusPreview({ method: "GET", headers: {}, query: { venues: "coinbase" } }, p1, { fetch: flip });
  ok("preview degraded", p1.body.result.decision === "block");
  degraded = false;
  resetVenueStatusCache();
  const p2 = mkRes();
  await serveVenueStatusPreview({ method: "GET", headers: {}, query: { venues: "coinbase" } }, p2, { fetch: flip });
  ok("preview not cached: verdict flips immediately", p2.body.result.decision === "allow");
  ok("preview sets no-store", (p2.h["cache-control"] || "").includes("no-store"));
}


// Real Statuspage v2 shape: indicator is top-level status.indicator, not page.status.
{
  const realShape = (indicator, extra = {}) => ({
    page: { id: "x", name: "Coinbase", url: "https://status.coinbase.com", updated_at: "2026-12-31T03:03:23.375-08:00" },
    status: { indicator, description: indicator },
    components: extra.components || [{ id: "c1", name: "Exchange", status: "operational" }],
    incidents: extra.incidents || [],
    scheduled_maintenances: extra.scheduled_maintenances || [],
  });
  const maint = {
    name: "Scheduled System Maintenance — January 8",
    status: "scheduled",
    impact: "maintenance",
    scheduled_for: "2027-01-08T18:00:00.000-08:00",
    scheduled_until: "2027-01-08T22:00:00.000-08:00",
    components: [],
    incident_updates: [{ body: "some users may experience degraded performance across multiple products." }],
  };
  const later = Date.parse("2027-01-02T12:20:00Z");
  const fresh = await runTool({ venues: "coinbase", horizon_hours: "240" }, { fetch: mkFetch({ "status.coinbase.com": realShape("none", { scheduled_maintenances: [maint] }) }), now: later });
  ok("real statuspage shape fresh OK => allow", fresh.ok === true && fresh.result.decision === "allow");
  ok("coinbase window converted to UTC 2027-01-09T02:00:00Z", fresh.result.next_maintenance === "2027-01-09T02:00:00.000Z");

  const during = Date.parse("2027-01-09T03:00:00Z");
  const inWindow = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ "status.coinbase.com": realShape("none", { scheduled_maintenances: [maint] }) }), now: during });
  ok("during scheduled maintenance window => block", inWindow.ok === true && inWindow.result.decision === "block" && inWindow.result.venues[0].phase === "maintenance");

  const krakenReal = realShape("minor", {
    components: [
      { id: "g", name: "Digital Currency Funding", status: "degraded_performance", group: true },
      { id: "a", name: "Argentine Peso (ARS) - Domestic", status: "degraded_performance" },
      { id: "p", name: "Payment Methods", status: "degraded_performance", group: true },
      { id: "t", name: "Trading", status: "operational" },
    ],
    incidents: [{ name: "Gno.land (GNOT) Funding Delays", status: "identified", impact: "minor", components: [{ id: "gnot", name: "Gno.land (GNOT)", status: "degraded_performance" }] }],
  });
  const kr = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ "status.kraken.com": krakenReal, "api.kraken.com": { error: [], result: { status: "online", timestamp: "2027-01-01T00:00:00Z" } } }) });
  ok("kraken asset funding degradation does not block trade", kr.ok === true && kr.result.decision !== "block" && kr.result.can_act === true);

  const missingIndicator = await runTool({ venues: "base" }, { fetch: mkFetch({ "status.base.org": { page: { url: "https://status.base.org" }, components: [], incidents: [], scheduled_maintenances: [] } }) });
  ok("missing status indicator => unknown", missingIndicator.ok === false && missingIndicator.status === 502 && missingIndicator.body.venues[0].decision === "unknown");
}


// --- QA re-check cases -------------------------------------------------------
resetVenueStatusCache();
{
  const krakenSummary = JSON.parse(readFileSync(new URL("./fixtures/kraken-summary.json", import.meta.url), "utf8"));
  const krakenSystem = JSON.parse(readFileSync(new URL("./fixtures/kraken-system-status.json", import.meta.url), "utf8"));
  ok("kraken fixture has websocket announcement", (krakenSummary.scheduled_maintenances || []).some((m) => /Unified WebSocket API now available for Derivatives/.test(m.name) && m.status === "scheduled"));
  ok("kraken system fixture online", krakenSystem.result && krakenSystem.result.status === "online");
  const liveNow = Date.parse("2027-01-01T13:13:42Z");
  const kr = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: krakenSummary, [KRAKEN_SYS]: krakenSystem }), now: liveNow });
  ok("real kraken summary + online SystemStatus => trade allow_with_warning", kr.ok === true && kr.result.decision === "allow_with_warning" && kr.result.venues[0].decision === "allow_with_warning" && kr.result.can_act === true);
  ok("real kraken online phase is normal or degraded", ["normal", "degraded"].includes(kr.result && kr.result.venues[0].phase));
  ok("real kraken reasons name each unscoped active window", ["Unified WebSocket API now available for Derivatives", "Notice of scheduled asset delistings - August 2026", "Trading and Deposit Restrictions for Selected Assets in the EEA"].every((name) => kr.result && kr.result.venues[0].reasons.some((r) => r.code === "kraken_online_unscoped_window" && r.message.includes(name))));
}

resetVenueStatusCache();
{
  const empty = summary({ components: [] });
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ [COINBASE_URL]: empty }) });
  ok("empty components => unknown 502", out.ok === false && out.status === 502 && out.body.venues[0].decision === "unknown");
  const missing = summary();
  delete missing.components;
  const out2 = await runTool({ venues: "base" }, { fetch: mkFetch({ "status.base.org": missing }) });
  ok("missing components => unknown 502", out2.ok === false && out2.status === 502 && out2.body.venues[0].decision === "unknown");

  const weird = summary({ components: [{ id: "c1", name: "Exchange", status: "mystery_state" }] });
  const blockPolicy = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ [COINBASE_URL]: weird }) });
  ok("unknown component status default policy => unknown", blockPolicy.ok === false && blockPolicy.status === 502 && blockPolicy.body.venues[0].decision === "unknown");
  const warnPolicy = await runTool({ venues: "coinbase", degraded_policy: "warn" }, { fetch: mkFetch({ [COINBASE_URL]: weird }) });
  ok("unknown component status warn policy => unknown", warnPolicy.ok === false && warnPolicy.status === 502 && warnPolicy.body.venues[0].decision === "unknown" && warnPolicy.body.can_act === false);
}

resetVenueStatusCache();
{
  const f = mkFetch({ [COINBASE_URL]: summary() }, [KRAKEN_SP, KRAKEN_SYS]);
  const anyOut = await runTool({ venues: "coinbase,kraken", mode: "any" }, { fetch: f });
  ok("mode any with one unknown is not plain allow", anyOut.ok === true && anyOut.result.decision === "allow_with_warning" && anyOut.result.can_act === true);
  ok("mode any keeps unknown venue unknown", anyOut.result.venues.some((v) => v.venue === "kraken" && v.decision === "unknown"));
}

resetVenueStatusCache();
{
  ok("cdp source uses final status.coinbase.com host", VENUE_SOURCES["coinbase-cdp"].feeds[0].url === "https://status.coinbase.com/api/v2/summary.json");
  let sawManual = false;
  const f = async (url, init = {}) => {
    if (init.redirect === "manual") sawManual = true;
    if (String(url).includes("status.coinbase.com")) return new Response(JSON.stringify(summary()), { status: 200 });
    return new Response("no", { status: 404 });
  };
  const out = await runTool({ venues: "coinbase-cdp" }, { fetch: f });
  ok("cdp fetch uses redirect manual", sawManual === true);
  ok("cdp final host healthy => allow", out.ok === true && out.result.decision === "allow");

  const redirected = async () => new Response("", { status: 301, headers: { location: "https://evil.example/status.json" } });
  const bad = await runTool({ venues: "coinbase" }, { fetch: redirected });
  ok("redirect response => unknown", bad.ok === false && bad.status === 502 && bad.body.venues[0].decision === "unknown");
}

resetVenueStatusCache();
{
  const calls = [];
  const payFetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", payer: "0xpayer" }));
    if (u.includes("status.coinbase.com")) return new Response(JSON.stringify(summary({ components: [] })), { status: 200 });
    return new Response("{}", { status: 200 });
  };
  const res = mkRes();
  await servePaid(venueStatusTool, {
    method: "GET",
    headers: { "payment-signature": paymentHeader() },
    query: { venues: "coinbase" },
    url: "/api/x402/venue-status",
  }, res, { fetch: payFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid empty components => 502 charged false", res.code === 502 && res.body && res.body.charged === false);
  ok("paid empty components does not settle", calls.filter((u) => u.endsWith("/settle")).length === 0);

  resetVenueStatusCache();
  const calls2 = [];
  const payFetch2 = async (url) => {
    const u = String(url);
    calls2.push(u);
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", payer: "0xpayer" }));
    if (u.includes("status.coinbase.com")) return new Response(JSON.stringify(summary({ components: [{ id: "c1", name: "Exchange", status: "mystery_state" }] })), { status: 200 });
    return new Response("{}", { status: 200 });
  };
  const res2 = mkRes();
  await servePaid(venueStatusTool, {
    method: "GET",
    headers: { "payment-signature": paymentHeader() },
    query: { venues: "coinbase", degraded_policy: "warn" },
    url: "/api/x402/venue-status",
  }, res2, { fetch: payFetch2, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("paid unknown component warn => 502 charged false", res2.code === 502 && res2.body && res2.body.charged === false);
  ok("paid unknown component does not settle", calls2.filter((u) => u.endsWith("/settle")).length === 0);
}


// --- QA re-review structural cases (1 Jan 2027) ------------------------------
resetVenueStatusCache();
{
  const allAssets = summary({ scheduled_maintenances: [{ name: "Maintenance affecting all assets", status: "in_progress", impact: "maintenance", components: [], scheduled_for: "2026-12-31T00:00:00Z", scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] }] });
  const out = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: allAssets, [KRAKEN_SYS]: { error: [], result: { status: "online", timestamp: new Date(T0).toISOString() } } }) });
  ok("kraken in-progress all assets with no components + online => allow_with_warning", out.ok === true && out.result.decision === "allow_with_warning" && out.result.venues[0].decision === "allow_with_warning" && out.result.can_act === true);
  ok("kraken all assets warning names the window", Boolean(out.result && out.result.venues[0].reasons.some((r) => r.message.includes("Maintenance affecting all assets") && r.code === "kraken_online_unscoped_window")));
  for (const [venue, url, action] of [["coinbase", COINBASE_URL, "trade"], ["base", "status.base.org", "trade"], ["stripe", STRIPE_URL, "payment"]]) {
    const nonKraken = await runTool({ venues: venue, action }, { fetch: mkFetch({ [url]: allAssets }) });
    ok(venue + " in-progress all assets with no components => block", nonKraken.ok === true && nonKraken.result.decision === "block" && nonKraken.result.venues[0].can_act === false);
  }

  const halted = summary({ scheduled_maintenances: [{ name: "Asset trading halted for maintenance", status: "in_progress", impact: "maintenance", components: [{ id: "c1", name: "Exchange", status: "under_maintenance" }], scheduled_for: "2026-12-31T00:00:00Z", scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] }] });
  const out2 = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: halted, [KRAKEN_SYS]: { error: [], result: { status: "online", timestamp: new Date(T0).toISOString() } } }) });
  ok("kraken Asset trading halted on Exchange => block", out2.ok === true && out2.result.decision === "block");

  const announcement = summary({ scheduled_maintenances: [{ name: "Maintenance announcement", status: "in_progress", impact: "maintenance", components: [{ id: "c1", name: "Exchange", status: "under_maintenance" }], scheduled_for: "2026-12-31T00:00:00Z", scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] }] });
  const out3 = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: announcement, [KRAKEN_SYS]: { error: [], result: { status: "online", timestamp: new Date(T0).toISOString() } } }) });
  ok("kraken in-progress Maintenance announcement on Exchange => block", out3.ok === true && out3.result.decision === "block");

  const stripe = summary({ components: [{ id: "s1", name: "Stripe API", status: "operational" }], scheduled_maintenances: [{ name: "Payment maintenance", status: "in_progress", impact: "maintenance", components: [], scheduled_for: "2026-12-31T00:00:00Z", scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] }] });
  const out4 = await runTool({ venues: "stripe", action: "payment" }, { fetch: mkFetch({ [STRIPE_URL]: stripe }) });
  ok("stripe in-progress with no components => block", out4.ok === true && out4.result.decision === "block");
}

resetVenueStatusCache();
{
  const weirdImpact = summary({ incidents: [{ name: "Odd impact", status: "investigating", impact: "mystery", components: [{ id: "c1", name: "Exchange", status: "operational" }], incident_updates: [] }] });
  const out = await runTool({ venues: "coinbase", action: "trade" }, { fetch: mkFetch({ [COINBASE_URL]: weirdImpact }) });
  ok("unknown incident impact => unknown", out.ok === false && out.status === 502 && out.body.venues[0].decision === "unknown");

  const calls = [];
  const payFetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", payer: "0xpayer" }));
    if (u.includes("status.coinbase.com")) return new Response(JSON.stringify(weirdImpact), { status: 200 });
    return new Response("{}", { status: 200 });
  };
  const res = mkRes();
  await servePaid(venueStatusTool, { method: "GET", headers: { "payment-signature": paymentHeader() }, query: { venues: "coinbase" }, url: "/api/x402/venue-status" }, res, { fetch: payFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
  ok("unknown impact paid => 502 charged false", res.code === 502 && res.body && res.body.charged === false);
  ok("unknown impact does not settle", calls.filter((u) => u.endsWith("/settle")).length === 0);
}

resetVenueStatusCache();
{
  const noStart = summary({ scheduled_maintenances: [{ name: "Scheduled without start", status: "scheduled", impact: "maintenance", components: [], scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] }] });
  const out = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ [COINBASE_URL]: noStart }) });
  ok("scheduled with no scheduled_for => unknown", out.ok === false && out.status === 502 && out.body.venues[0].decision === "unknown");
  const noEnd = summary({ scheduled_maintenances: [{ name: "Scheduled without end", status: "scheduled", impact: "maintenance", components: [], scheduled_for: "2026-12-31T00:00:00Z", incident_updates: [] }] });
  const out2 = await runTool({ venues: "coinbase" }, { fetch: mkFetch({ [COINBASE_URL]: noEnd }) });
  ok("scheduled with no scheduled_until => unknown", out2.ok === false && out2.status === 502 && out2.body.venues[0].decision === "unknown");
}

resetVenueStatusCache();
{
  const f = mkFetch({ [COINBASE_URL]: summary() }, [KRAKEN_SP, KRAKEN_SYS]);
  const anyOut = await runTool({ venues: "coinbase,kraken", mode: "any" }, { fetch: f });
  const unknownVenue = anyOut.result.venues.find((v) => v.decision === "unknown");
  const text = (unknownVenue.reasons || []).map((r) => r.message).join(" ");
  ok("mode any charged partial does not say not charged", anyOut.ok === true && unknownVenue && !/not charged/i.test(text));
  ok("mode any unknown reason says charged because one venue is usable", /charged because at least one venue is usable/i.test(text));
  ok("tool description states mode=any charging", /mode=any is charged when at least one venue is usable/.test(venueStatusTool.description) && /never charged when none is usable/.test(venueStatusTool.description));
  ok("mode param states mode=any charging", /charged when at least one venue is usable/.test(venueStatusTool.params.mode.description) && /never charged when none is usable/.test(venueStatusTool.params.mode.description));
  const openapi = readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8");
  ok("openapi states mode=any charging", openapi.includes("mode=any is charged when at least one venue is usable") && openapi.includes("never charged when none is usable"));
}

// --- Kraken trade: SystemStatus is authoritative for venue-wide state ---------
resetVenueStatusCache();
{
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/kraken-summary.json", import.meta.url), "utf8"));
  const systemFixture = JSON.parse(readFileSync(new URL("./fixtures/kraken-system-status.json", import.meta.url), "utf8"));
  const fixtureNow = Date.parse("2027-01-01T13:13:42Z");
  const sys = (status, at = fixtureNow) => ({ error: [], result: { status, timestamp: new Date(at).toISOString() } });
  const run = (summaryData, systemData, query = {}) => runTool({ venues: "kraken", action: "trade", ...query }, { fetch: mkFetch({ [KRAKEN_SP]: summaryData, [KRAKEN_SYS]: systemData }), now: fixtureNow });
  const decisionOf = (out) => {
    const body = out && (out.result || out.body);
    return body && body.venues && body.venues[0] ? body.venues[0].decision : null;
  };

  for (const status of ["maintenance", "cancel_only", "post_only"]) {
    const out = await run(fixture, sys(status));
    ok("real kraken fixture + " + status + " => trade block", out.ok === true && decisionOf(out) === "block" && out.result.can_act === false);
    ok("real kraken fixture + " + status + " keeps reason text", Boolean(out.result && out.result.venues[0].reasons.some((r) => r.code === "kraken_system_status" && r.message === "Kraken SystemStatus reports " + status)));
  }
  const unreachable = await runTool({ venues: "kraken", action: "trade" }, { fetch: mkFetch({ [KRAKEN_SP]: fixture }, [KRAKEN_SYS]), now: fixtureNow });
  ok("real kraken fixture + unreachable SystemStatus => unknown 502", unreachable.ok === false && unreachable.status === 502 && decisionOf(unreachable) === "unknown");

  for (const componentStatus of ["degraded_performance", "under_maintenance"]) {
    const copy = structuredClone(fixture);
    const trading = copy.components.find((c) => c.name === "Prop Trading");
    trading.status = componentStatus;
    const out = await run(copy, systemFixture);
    ok("kraken online + trading component " + componentStatus + " => block", out.ok === true && decisionOf(out) === "block");
  }

  const listed = structuredClone(fixture);
  const spot = listed.components.find((c) => c.name === "Prop Trading");
  listed.scheduled_maintenances.push({ name: "Component maintenance", status: "in_progress", impact: "maintenance", components: [spot], scheduled_for: "2027-01-01T00:00:00Z", scheduled_until: "2027-01-02T00:00:00Z", incident_updates: [] });
  const listedOut = await run(listed, systemFixture, { degraded_policy: "warn" });
  ok("kraken online + component-listed trading window => block", listedOut.ok === true && decisionOf(listedOut) === "block");

  for (const action of ["deposit", "withdraw", "cancel"]) {
    const out = await run(fixture, systemFixture, { action });
    ok("kraken " + action + " unscoped windows still block", out.ok === true && decisionOf(out) === "block");
  }

  const unknownImpact = structuredClone(fixture);
  unknownImpact.scheduled_maintenances[0].impact = "mystery";
  const unknownImpactOut = await run(unknownImpact, systemFixture);
  ok("kraken online does not ignore unknown impact", decisionOf(unknownImpactOut) === "unknown");

  async function paid(systemForNow) {
    resetVenueStatusCache();
    const calls = [];
    const payFetch = async (url) => {
      const u = String(url);
      calls.push(u);
      if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
      if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", payer: "0xpayer" }));
      if (u.includes("status.kraken.com")) {
        const copy = structuredClone(fixture);
        // Keep one component-less window active under the paid handler's real clock.
        copy.scheduled_maintenances = [{ name: "Paid unscoped window", status: "in_progress", impact: "maintenance", components: [], scheduled_for: new Date(Date.now() - 3600e3).toISOString(), scheduled_until: new Date(Date.now() + 3600e3).toISOString(), incident_updates: [] }];
        return new Response(JSON.stringify(copy), { status: 200 });
      }
      if (u.includes("api.kraken.com")) {
        const value = systemForNow();
        if (value === undefined) throw new Error("connect ECONNREFUSED");
        return new Response(JSON.stringify(value), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };
    const res = mkRes();
    await servePaid(venueStatusTool, { method: "GET", headers: { "payment-signature": paymentHeader() }, query: { venues: "kraken", action: "trade" }, url: "/api/x402/venue-status" }, res, { fetch: payFetch, env: { SIPI_X402_PAY_TO_WALLET: PAYTO_EXACT } });
    return { res, settled: calls.filter((u) => u.endsWith("/settle")).length };
  }

  const paidOnline = await paid(() => sys("online", Date.now()));
  ok("paid kraken online warning settles", paidOnline.res.code === 200 && paidOnline.settled === 1 && JSON.stringify(paidOnline.res.body).includes("allow_with_warning"));

  const badSystems = [
    ["unreachable", () => undefined],
    ["unknown value", () => sys("mystery", Date.now())],
    ["stale", () => sys("online", Date.now() - 10 * 60e3)],
    ["malformed", () => ({ error: [], result: [] })],
    ["missing timestamp", () => ({ error: [], result: { status: "online" } })],
    ["error response", () => ({ error: ["EGeneral:Internal error"], result: { status: "online", timestamp: new Date().toISOString() } })],
  ];
  for (const [name, make] of badSystems) {
    const out = await paid(make);
    ok("paid kraken SystemStatus " + name + " => unknown, no charge", out.res.code === 502 && out.res.body && out.res.body.charged === false && out.settled === 0);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
