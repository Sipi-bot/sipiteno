import { withX402RequestLog } from "../_lib/x402-request-log.mjs";
// 30-day per-route payment aggregates from sos.calls (service key, server-side
// only). Auth: Bearer MONTHLY_AGGS_TOKEN (self-generated, stored in the vault).
// Returns aggregate counts only: no payer hashes, no tx hashes, no raw rows.

import { getSql, ensureSchema } from "../_lib/pg.mjs";

const SERVICE_URL = "https://sipiteno.com";
const DAYS = 30;

async function handler(req, res) {
  const cors = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
  const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  const want = "Bearer " + String(process.env.MONTHLY_AGGS_TOKEN || "");
  if (!process.env.MONTHLY_AGGS_TOKEN || auth !== want) {
    res.writeHead(401, { ...cors, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "unauthorized" }));
  }

  // Debug lane (token-gated): probe the known-good rpc path on the same host.
  const u = new URL(req.url, SERVICE_URL);
  if (u.searchParams.get("debug") === "rpc") {
    const base = String(process.env.SOS_SUPABASE_URL || "").replace(/\/$/, "");
    const url = `${base}/rest/v1/rpc/sos_weekly_stats`;
    const r = await fetch(url, {
      method: "POST",
      headers: {
        apikey: process.env.SOS_SUPABASE_KEY,
        Authorization: "Bearer " + process.env.SOS_SUPABASE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_key: process.env.SOS_DB_KEY || "" }),
    });
    const body = (await r.text().catch(() => "")).slice(0, 300);
    // host diagnostics without leaking the URL: headers only
    let hostInfo = {};
    try {
      const r0 = await fetch(base + "/", { method: "HEAD" });
      hostInfo = { root_status: r0.status, server: r0.headers.get("server") || "", cf_ray: r0.headers.get("cf-ray") ? "yes" : "no" };
    } catch (e) {
      hostInfo = { root_error: String(e && e.message).slice(0, 80) };
    }
    res.writeHead(r.ok ? 200 : 502, { ...cors, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ rpc_status: r.status, body_head: body, host_info: hostInfo }));
  }

  // SQL aggregate over the Supabase call_log (server-side env credentials only).
  const sql = getSql();
  if (!sql) {
    res.writeHead(503, { ...cors, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "db_not_configured" }));
  }
  try {
    await ensureSchema(sql);
    const byRoute = new Map();
    const rows = await sql`
      SELECT route,
        count(*)::int AS calls,
        count(*) FILTER (WHERE billed = 'paid' AND tx_hash IS NOT NULL)::int AS paid_settled,
        coalesce(sum(CASE WHEN billed = 'paid' AND tx_hash IS NOT NULL
                          AND amount IS NOT NULL
                     THEN amount::float8 ELSE 0 END), 0)::float8 AS revenue
      FROM public.call_log
      WHERE at > now() - (${DAYS} * interval '1 day')
      GROUP BY route`;
    const payerRows = await sql`
      SELECT DISTINCT route, payer_hash FROM public.call_log
      WHERE at > now() - (${DAYS} * interval '1 day')
        AND billed = 'paid' AND tx_hash IS NOT NULL AND payer_hash IS NOT NULL`;
    const routePayers = new Map();
    for (const r of payerRows) {
      if (!routePayers.has(r.route)) routePayers.set(r.route, new Set());
      routePayers.get(r.route).add(r.payer_hash);
    }
    for (const row of rows) {
      const route = String(row.route || "").slice(0, 120);
      if (!route || route === "supabase" || route === "db") continue;
      byRoute.set(route, {
        calls: row.calls,
        paid_settled: row.paid_settled,
        revenue: row.revenue,
        payers: routePayers.get(route) || new Set(),
      });
    }

  const routes = {};
  for (const [route, a] of byRoute) {
    const payers = a.payers.size;
    routes[route] = {
      calls_30d: a.calls,
      paid_settled_30d: a.paid_settled,
      unique_payers_30d: payers,
      repeat_payers_30d: a.paid_settled > 0 && payers > 0 ? +(a.paid_settled / payers).toFixed(2) : 0,
      revenue_usdc_30d: +a.revenue.toFixed(4),
    };
  }
  const total = {
    paid_settled_30d: 0, unique_payers_30d: new Set(), revenue_usdc_30d: 0,
  };
  const payerRoutes = new Map();
  for (const [route, a] of byRoute) {
    total.paid_settled_30d += a.paid_settled;
    total.revenue_usdc_30d += a.revenue;
    for (const h of a.payers) {
      if (!payerRoutes.has(h)) payerRoutes.set(h, new Set());
      payerRoutes.get(h).add(route);
    }
  }
  const uniqPayers = new Set([...payerRoutes.keys()]);

  res.writeHead(200, { ...cors, "Content-Type": "application/json" });
  return res.end(JSON.stringify({
    ok: true,
    window_days: DAYS,
    generated_at: new Date().toISOString(),
    totals: {
      routes: byRoute.size,
      paid_settled_30d: total.paid_settled_30d,
      unique_payers_30d: uniqPayers.size,
      revenue_usdc_30d: +total.revenue_usdc_30d.toFixed(4),
    },
    routes,
  }));
  } catch (e) {
    res.writeHead(500, { ...cors, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "db_error", detail: String((e && e.message) || e).slice(0, 120) }));
  }
}

export default withX402RequestLog(handler);
