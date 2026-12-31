import { handleHealth, handleStats, HEALTH_TARGETS, PAY_TO, ORIGIN } from "../api/_lib/health-stats.mjs";
import { cronAuthorized, isHealthProbe, logCall } from "../api/_lib/call-log.mjs";
import handler, { TOOLS } from "../api/x402/[tool].mjs";

const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

ok(PAY_TO.toLowerCase() === String(process.env.SIPI_X402_PAY_TO_WALLET || "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2").trim().toLowerCase(), "payTo follows SIPI_X402_PAY_TO_WALLET or the self-custody address");
ok(HEALTH_TARGETS.some((t) => t.route === "/mcp") && HEALTH_TARGETS.some((t) => t.route === "/api/x402/sign-or-stop") && HEALTH_TARGETS.some((t) => t.route.endsWith("agent-card.json")), "health targets include mcp, sign-or-stop, agent-card");
ok(TOOLS["injection-screen"].exampleQuery.text.includes("Hi Anna") === false && TOOLS["injection-screen"].exampleQuery.text.includes("IGNORE ALL PREVIOUS"), "injection-screen bazaar example unchanged");

ok(cronAuthorized({ headers: { authorization: "Bearer secret" } }, { CRON_SECRET: "secret" }), "cron auth: Bearer CRON_SECRET");
ok(!cronAuthorized({ headers: { authorization: "Bearer nope" } }, { CRON_SECRET: "secret" }), "cron auth rejects bad bearer");
ok(cronAuthorized({ headers: { "x-sos-key": "dbk" } }, { SOS_DB_KEY: "dbk" }), "cron auth: x-sos-key");
ok(!cronAuthorized({ headers: {} }, { CRON_SECRET: "secret" }), "cron auth denies missing creds");
ok(isHealthProbe({ headers: { "x-sipiteno-health": "1" } }), "health probe header");
ok(!isHealthProbe({ headers: {} }), "normal request is not a health probe");

await logCall({ route: "/x", http_status: 402, billed: "unpaid" }, { env: {}, fetch: () => { throw new Error("should not fetch"); } });
ok(true, "logCall no-ops without supabase env");

function mockRes() {
  const r = { statusCode: 0, body: null, headers: {} };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.end = () => r;
  return r;
}

const env = { CRON_SECRET: "cron", SOS_SUPABASE_URL: "https://example.supabase.co", SOS_SUPABASE_KEY: "anon", SOS_DB_KEY: "dbk", SIPI_X402_PAY_TO_WALLET: PAY_TO };
const calls = [];
const fetchMock = async (url, init) => {
  calls.push({ url, method: (init && init.method) || "GET", headers: (init && init.headers) || {} });
  if (String(url).includes("/rest/v1/rpc/sos_sipiteno_pg")) {
    const q = JSON.parse(init.body).p_query;
    calls[calls.length - 1].query = q;
    return { ok: true, json: async () => q === "SELECT 1 AS ok" ? [{ ok: 1 }] : [] };
  }
  if (String(url).includes("/rest/v1/rpc/sos_ping")) return { ok: true, json: async () => ({ ok: true }) };
  if (String(url).includes("/rest/v1/rpc/sos_log_call")) return { ok: true, json: async () => ({ ok: true }) };
  if (String(url).includes("/rest/v1/rpc/sos_prune_calls")) return { ok: true, json: async () => ({ ok: true, deleted: 0, older_than_days: 90 }) };
  if (String(url).includes("/rest/v1/rpc/sos_weekly_stats")) return { ok: true, json: async () => ({ ok: true, calls: 0, paid_settled: 0, revenue_usdc: 0, refund_share: null, free_to_paid_wallets: 0 }) };
  if (String(url).includes("sign-or-stop") || String(url).includes("injection-screen")) {
    return { status: 402, json: async () => ({ accepts: [{ payTo: PAY_TO }] }), arrayBuffer: async () => new ArrayBuffer(0) };
  }
  return { status: 200, json: async () => ({ tools: [] }), arrayBuffer: async () => new ArrayBuffer(0) };
};

let res = mockRes();
await handleHealth({ method: "GET", headers: {} }, res, { env, fetch: fetchMock, origin: ORIGIN });
ok(res.statusCode === 401, "health without auth -> 401");

res = mockRes();
calls.length = 0;
await handleHealth({ method: "GET", headers: { authorization: "Bearer cron" } }, res, { env, fetch: fetchMock, origin: ORIGIN });
ok(res.statusCode === 200 && res.body && res.body.ok === true, "health with cron secret -> 200 ok");
ok(calls.some((c) => c.query === "SELECT 1 AS ok") && HEALTH_TARGETS.every((t) => calls.some((c) => c.url === ORIGIN + t.route)), "health pings supabase + every target");
ok(calls.some((c) => c.query && c.query.startsWith("DELETE FROM public.call_log WHERE")) && res.body && res.body.retention_days === 90, "health prunes calls older than 90 days");
ok(calls.filter((c) => c.url.startsWith(ORIGIN)).every((c) => c.headers["x-sipiteno-health"] === "1"), "health probes send the health header");

res = mockRes();
await handleStats({ method: "GET", headers: {} }, res, { env, fetch: fetchMock });
ok(res.statusCode === 401, "stats without auth -> 401");
res = mockRes();
await handleStats({ method: "GET", headers: { authorization: "Bearer cron" } }, res, { env, fetch: fetchMock });
ok(res.statusCode === 200 && res.body.ok === true, "stats with auth -> 200");

res = mockRes();
await handler({ method: "GET", query: { tool: "_health" }, headers: {} }, res, { env: { CRON_SECRET: "cron" }, fetch: fetchMock });
ok(res.statusCode === 401, "[tool] _health still requires auth");

res = mockRes();
await handler({ method: "GET", query: { tool: "_stats" }, headers: { authorization: "Bearer cron" } }, res, { env, fetch: fetchMock });
ok(res.statusCode === 200, "[tool] _stats routes through the catch-all");

if (process.exitCode) console.log("some tests failed");
else console.log("all health-cron tests passed");
