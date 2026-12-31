// Neon Postgres (Vercel Postgres) access for the call log. Replaces the dead
// Supabase sos.calls path. Server-side only: the pooled connection string lives
// in Vercel env, never in the repo or chat.
// Schema is ensured lazily on first use per lambda instance (idempotent).
import { neon } from "@neondatabase/serverless";

const ENSURED = new WeakMap();
const CLIENTS = new Map();

export function pgUrl(env = process.env) {
  return String(env.DATABASE_URL_POSTGRES_URL || env.POSTGRES_URL || "") || null;
}

export function getSql(env = process.env) {
  const url = pgUrl(env);
  if (!url) return null;
  // Cache one client per URL per lambda instance. A fresh neon() client on
  // every call defeated the ensureSchema cache below, so every logCall ran
  // five DDL statements against Neon and kept compute awake.
  if (!CLIENTS.has(url)) CLIENTS.set(url, neon(url));
  return CLIENTS.get(url);
}

export async function ensureSchema(sql) {
  if (!sql) return true;
  if (ENSURED.has(sql)) return ENSURED.get(sql);
  const run = (async () => {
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
  return true;
  })();
  ENSURED.set(sql, run);
  try {
    return await run;
  } catch (e) {
    ENSURED.delete(sql);
    throw e;
  }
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
