import { configuredPayTo } from "./pay-to.mjs";
// Daily health cron + read-only weekly stats. Both are private (Vercel CRON_SECRET or SOS_DB_KEY).
import { logCall, rpc, cronAuthorized, HEALTH_HEADER } from "./call-log.mjs";
import { getSql, pgPing, pgPrune } from "./pg.mjs";

export const PAY_TO = configuredPayTo();
export const ORIGIN = "https://sipiteno.com";
export const RETENTION_DAYS = 90;

export const HEALTH_TARGETS = [
  { route: "/llms.txt", method: "GET", expect: 200 },
  { route: "/.well-known/agent-card.json", method: "GET", expect: 200 },
  { route: "/api/a2a", method: "GET", expect: 200 },
  { route: "/mcp", method: "POST", expect: 200, headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } },
  { route: "/api/x402/sign-or-stop", method: "POST", expect: 402, headers: { "content-type": "application/json" }, body: {}, checkPayTo: true },
  { route: "/api/x402/injection-screen", method: "POST", expect: 402, headers: { "content-type": "application/json" }, body: {}, checkPayTo: true },
];

function deny(res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(401).json({ error: "unauthorized" });
}

export async function handleHealth(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  const origin = deps.origin || ORIGIN;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!cronAuthorized(req, env)) return deny(res);

  const checks = [];
  const sql = getSql(env, deps.fetch);
  const ping = sql ? await pgPing(sql, 4000) : await rpc(env, fetchImpl, "sos_ping", {}, 4000);
  const dbUp = Boolean(ping.data && ping.data.ok);
  checks.push({ route: sql ? "db" : "supabase", up: dbUp, http_status: dbUp ? 200 : 0 });
  if (!dbUp) {
    await logCall({ route: sql ? "db" : "supabase", http_status: 0, billed: "health" }, { env, fetch: fetchImpl }).catch(() => {});
  }

  for (const t of HEALTH_TARGETS) {
    let status = 0, up = false, detail = null;
    try {
      const r = await fetchImpl(origin + t.route, {
        method: t.method,
        headers: { ...(t.headers || {}), [HEALTH_HEADER]: "1" },
        body: t.body !== undefined ? JSON.stringify(t.body) : undefined,
        signal: AbortSignal.timeout(5000),
      });
      status = r.status;
      let payToOk = true;
      if (t.checkPayTo) {
        const j = await r.json().catch(() => ({}));
        const got = j && j.accepts && j.accepts[0] && j.accepts[0].payTo;
        payToOk = String(got || "") === PAY_TO;
        if (!payToOk) detail = "payTo_mismatch";
      } else {
        await r.arrayBuffer().catch(() => {});
      }
      up = status === t.expect && payToOk;
    } catch (e) {
      detail = String((e && e.message) || e).slice(0, 80);
    }
    checks.push({ route: t.route, up, http_status: status, expect: t.expect, ...(detail ? { detail } : {}) });
    await logCall({ route: t.route, http_status: status || 0, billed: "health" }, { env, fetch: fetchImpl });
  }

  const prune = sql
    ? await pgPrune(sql, RETENTION_DAYS, 8000)
    : await rpc(env, fetchImpl, "sos_prune_calls", { p_days: RETENTION_DAYS }, 8000);
  const ok = checks.every((c) => c.up);
  return res.status(ok ? 200 : 503).json({
    ok,
    checked_at: new Date().toISOString(),
    retention_days: RETENTION_DAYS,
    pruned: prune.data || { error: prune.error || "unavailable" },
    checks,
  });
}

export async function handleStats(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });
  if (!cronAuthorized(req, env)) return deny(res);
  const r = await rpc(env, fetchImpl, "sos_weekly_stats", {}, 8000);
  if (!r.data || r.data.ok === false) {
    return res.status(r.error === "not_configured" ? 503 : 502).json({ error: r.error || "stats_unavailable", reason: r.data && r.data.reason });
  }
  return res.status(200).json(r.data);
}
