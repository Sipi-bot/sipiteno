// 30-day per-route payment aggregates from sos.calls (service key, server-side
// only). Auth: Bearer MONTHLY_AGGS_TOKEN (self-generated, stored in the vault).
// Returns aggregate counts only: no payer hashes, no tx hashes, no raw rows.

const SERVICE_URL = "https://sipiteno.com";
const DAYS = 30;

export default async function handler(req, res) {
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

  // Paginated read of the last 30 days via PostgREST (service key bypasses RLS).
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString();
  const byRoute = new Map();
  let page = 0;
  for (; page < 20; page++) {
    const qs = new URLSearchParams({
      at: `gte.${since}`,
      select: "route,billed,amount,tx_hash,payer_hash",
      order: "at.asc",
      limit: "1000",
    });
    if (page > 0) qs.set("offset", String(page * 1000));
    const url = `${String(process.env.SOS_SUPABASE_URL || "").replace(/\/$/, "")}/rest/v1/sos.calls?${qs}`;
    const r = await fetch(url, {
      headers: {
        apikey: process.env.SOS_SUPABASE_KEY,
        Authorization: "Bearer " + process.env.SOS_SUPABASE_KEY,
      },
    });
    if (!r.ok) {
      const bodyHead = (await r.text().catch(() => "")).slice(0, 120);
      res.writeHead(502, { ...cors, "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "upstream_error", status: r.status, body_head: bodyHead }));
    }
    const rows = await r.json();
    for (const row of rows) {
      const route = String(row.route || "").slice(0, 120);
      if (!route || route === "supabase") continue;
      let a = byRoute.get(route);
      if (!a) { a = { calls: 0, paid_settled: 0, unique_payers: new Set(), revenue: 0 }; byRoute.set(route, a); }
      a.calls++;
      const settled = row.billed === "paid" && row.tx_hash;
      if (settled) {
        a.paid_settled++;
        if (row.payer_hash) a.unique_payers.add(row.payer_hash);
        if (row.amount && /^[0-9]+(\.[0-9]+)?$/.test(row.amount)) a.revenue += parseFloat(row.amount);
      }
    }
    if (rows.length < 1000) break;
  }

  const routes = {};
  for (const [route, a] of byRoute) {
    const payers = a.unique_payers.size;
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
    for (const h of a.unique_payers) {
      if (!payerRoutes.has(h)) payerRoutes.set(h, new Set());
      payerRoutes.get(h).add(route);
    }
  }
  for (const [h, set] of payerRoutes) for (const r of set) total.unique_payers_30d.add(h + "@" + r);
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
}
