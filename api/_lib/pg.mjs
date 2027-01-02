// sipiteno.com persistence in the existing free Supabase project (private schema sipiteno_app).
// Uses the existing server-side SOS_SUPABASE_URL, SOS_SUPABASE_KEY and SOS_DB_KEY.
// The database accepts only the exact application queries registered by the migration.
const ENSURED = new WeakSet();
const CLIENTS = new Map();

function supabaseConfig(env) {
  const url = String(env.SOS_SUPABASE_URL || "").replace(/\/$/, "");
  const apikey = String(env.SOS_SUPABASE_KEY || "");
  const key = String(env.SOS_DB_KEY || "");
  return url && apikey && key ? { url, apikey, key } : null;
}

export function pgUrl(env = process.env) {
  const c = supabaseConfig(env);
  return c ? c.url : null;
}

const TIMESTAMP_FIELDS = new Set(["at", "period_start", "period_end", "created_at", "processed_at", "quota_window_start", "first_at", "last_at", "first_paid_at", "last_paid_at"]);
function normalizeRow(row) {
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (TIMESTAMP_FIELDS.has(k) && typeof v === "string") {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) out[k] = d;
    }
  }
  return out;
}

function convertRows(rows, query) {
  return rows.map((row) => {
    const out = normalizeRow(row);
    for (const k of Object.keys(out)) {
      if (typeof out[k] !== "number") continue;
      if (["amount", "amount_usd", "usdc", "payers", "paid_calls", "distinct_payers", "payer_count"].includes(k)) out[k] = String(out[k]);
      if (k === "calls" && /COUNT\(\*\)\s+AS\s+calls/i.test(query) && !/count\(\*\)::int/i.test(query)) out[k] = String(out[k]);
    }
    return out;
  });
}

export function getSql(env = process.env, fetchImpl) {
  const c = supabaseConfig(env);
  if (!c) return null;
  const cacheKey = c.url + "\n" + c.apikey + "\n" + c.key;
  if (!fetchImpl && CLIENTS.has(cacheKey)) return CLIENTS.get(cacheKey);
  const sql = async (strings, ...values) => {
    let query = strings[0];
    for (let i = 0; i < values.length; i++) query += "$" + (i + 1) + strings[i + 1];
    query = query.replace(/\s+/g, " ").trim();
    // Schema is created by supabase/migrations/20261231_sipiteno_app.sql.
    if (/^(CREATE|ALTER)\s/i.test(query)) return [];
    const params = values.map((v) => {
      if (v === undefined || v === null) return null;
      if (v instanceof Date) return v.toISOString();
      if (typeof v === "bigint") return String(v);
      return v;
    });
    const f = fetchImpl || globalThis.fetch;
    const r = await f(c.url + "/rest/v1/rpc/sos_sipiteno_pg", {
      method: "POST",
      headers: { apikey: c.apikey, Authorization: "Bearer " + c.apikey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: c.key, p_query: query, p_params: params }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) {
      let code = "";
      let pgMessage = "";
      try {
        const j = await r.json();
        code = String(j.code || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 20);
        // The RPC raises 'query_not_allowed' and 'forbidden' with the SAME errcode
        // (42501). Retain only whether this is the unregistered-query error.
        pgMessage = j && j.message === "query_not_allowed" ? "query_not_allowed" : "";
      } catch {}
      const e = new Error("supabase_sql_failed HTTP " + r.status + (code ? " " + code : ""));
      e.code = code || "SUPABASE_HTTP_" + r.status;
      if (code === "42501" && pgMessage === "query_not_allowed" && [400, 401, 403, 500].includes(r.status)) {
        e.queryNotAllowed = true;
      }
      throw e;
    }
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error("supabase_sql_invalid_response");
    return convertRows(rows, query);
  };
  sql.storage = "supabase";
  if (!fetchImpl) {
    if (CLIENTS.size >= 20) CLIENTS.clear();
    CLIENTS.set(cacheKey, sql);
  }
  return sql;
}

export async function ensureSchema(sql) {
  if (!sql || ENSURED.has(sql)) return true;
  if (sql.storage === "supabase") return true;
  await sql`
    CREATE TABLE IF NOT EXISTS public.call_log (
      at timestamptz NOT NULL DEFAULT now(),
      route text NOT NULL,
      http_status integer NOT NULL DEFAULT 0,
      billed text,
      amount numeric,
      network text,
      tx_hash text,
      payer_hash text,
      marker text,
      payment_header_present boolean,
      payment_header_name text
    )`;
  await sql`ALTER TABLE public.call_log
    ADD COLUMN IF NOT EXISTS marker text,
    ADD COLUMN IF NOT EXISTS payment_header_present boolean,
    ADD COLUMN IF NOT EXISTS payment_header_name text`;
  await sql`CREATE INDEX IF NOT EXISTS call_log_at_idx ON public.call_log (at)`;
  await sql`CREATE INDEX IF NOT EXISTS call_log_route_idx ON public.call_log (route)`;
  await sql`CREATE INDEX IF NOT EXISTS call_log_marker_at_idx ON public.call_log (marker, at) WHERE marker IS NOT NULL`;
  ENSURED.add(sql);
  return true;
}

export function raceTimeout(promise, ms, fallback = { error: "timeout" }) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function pgPing(sql, timeoutMs = 4000) {
  if (!sql) return { error: "not_configured" };
  try {
    const rows = await raceTimeout(sql`SELECT 1 AS ok`, timeoutMs);
    if (rows && rows[0] && rows[0].ok === 1) return { data: { ok: true } };
    return { error: rows && rows.error ? rows.error : "unavailable" };
  } catch (e) {
    return { error: "unavailable", detail: String((e && e.message) || e).slice(0, 80) };
  }
}

export async function pgPrune(sql, days, timeoutMs = 8000) {
  if (!sql) return { error: "not_configured" };
  try {
    const d = Number(days) || 90;
    const rows = await raceTimeout(
      sql`DELETE FROM public.call_log WHERE at < now() - (${d} * interval '1 day') RETURNING route`,
      timeoutMs
    );
    return { data: { deleted: Array.isArray(rows) ? rows.length : 0 } };
  } catch (e) {
    return { error: "unavailable", detail: String((e && e.message) || e).slice(0, 80) };
  }
}
