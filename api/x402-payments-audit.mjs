// Token-gated payments audit for the x402 API portfolio.
// Reads sipiteno_app.call_log (Supabase Postgres), returns aggregates per route/rail:
// settled payment counts, USDC totals, distinct payer HMACs, tx hashes with
// route+amount+network. Token via env PAYMENTS_AUDIT_TOKEN (also in Fernet
// vault as sipiteno:PAYMENTS_AUDIT_TOKEN). Wrong/missing token -> 401.
import { getSql, ensureSchema } from "./_lib/pg.mjs";

export default async function handler(req, res) {
  const token = String((req.query && req.query.token) || "").trim();
  const expected = String(process.env.PAYMENTS_AUDIT_TOKEN || "").trim();
  if (!expected || !token || token !== expected) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const sql = getSql(process.env);
  if (!sql) return res.status(503).json({ error: "db_not_configured" });
  try {
    await ensureSchema(sql);
    const byRail = await sql`
      SELECT COALESCE(network, 'unknown') AS network,
             COALESCE(billed, 'unknown') AS billed,
             COUNT(*) AS calls,
             SUM(CASE WHEN billed = 'paid' THEN COALESCE(amount::numeric, 0) ELSE 0 END) AS usdc,
             COUNT(DISTINCT payer_hash) FILTER (WHERE billed = 'paid') AS payers,
             MIN(at) AS first_at, MAX(at) AS last_at
      FROM public.call_log
      GROUP BY 1, 2 ORDER BY 3 DESC`;
    const byRoute = await sql`
      SELECT route,
             COUNT(*) FILTER (WHERE billed = 'paid') AS paid_calls,
             COALESCE(SUM(CASE WHEN billed = 'paid' THEN COALESCE(amount::numeric, 0) ELSE 0 END), 0) AS usdc,
             COUNT(DISTINCT payer_hash) FILTER (WHERE billed = 'paid') AS distinct_payers,
             MIN(at) FILTER (WHERE billed = 'paid') AS first_paid_at,
             MAX(at) FILTER (WHERE billed = 'paid') AS last_paid_at
      FROM public.call_log
      GROUP BY 1 HAVING COUNT(*) FILTER (WHERE billed = 'paid') > 0
      ORDER BY paid_calls DESC`;
    const settlements = await sql`
      SELECT at, route, amount::text AS amount, network, tx_hash, payer_hash
      FROM public.call_log
      WHERE billed = 'paid'
      ORDER BY at ASC`;
    const distinct = await sql`
      SELECT COUNT(DISTINCT payer_hash) AS payers FROM public.call_log WHERE billed = 'paid'`;
    const totals = await sql`
      SELECT COUNT(*) AS paid_calls, COALESCE(SUM(amount::numeric), 0) AS usdc
      FROM public.call_log WHERE billed = 'paid'`;
    const repeat = await sql`
      SELECT payer_count FROM (
        SELECT payer_hash, COUNT(*) AS payer_count
        FROM public.call_log WHERE billed = 'paid' AND payer_hash IS NOT NULL
        GROUP BY payer_hash
      ) x WHERE payer_count > 1`;
    return res.status(200).json({
      ok: true,
      as_of: new Date().toISOString(),
      totals: totals[0] || { paid_calls: 0, usdc: 0 },
      distinct_payers: (distinct[0] || {}).payers || 0,
      repeat_payers: repeat.length,
      by_rail: byRail,
      routes_with_payments: byRoute,
      settlements: settlements.map((s) => ({ at: s.at, route: s.route, amount: s.amount, network: s.network, tx: s.tx_hash, payer_ref: s.payer_hash ? s.payer_hash.slice(0, 10) + "..." : null })),
    });
  } catch (e) {
    return res.status(502).json({ error: "audit_failed", detail: String(e && e.message || e).slice(0, 160) });
  }
}
