// Persistence for card-rail API keys. Primary: Supabase Postgres already used by
// the call log (SOS_SUPABASE_URL / SOS_SUPABASE_KEY / SOS_DB_KEY). Fallback: Upstash /
// Vercel KV REST (KV_REST_API_URL + KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_*).
// Tests inject createMemoryBillingStore().
import { getSql, raceTimeout } from "./pg.mjs";

const ENSURED = new WeakSet();

export function kvCreds(env = process.env) {
  const url = String(env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
  const token = String(env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || "");
  if (!url || !token) return null;
  return { url, token };
}

export function billingStoreKind(env = process.env) {
  if (getSql(env)) return "postgres";
  if (kvCreds(env)) return "kv";
  return null;
}

async function ensureBillingSchema(sql) {
  if (sql && sql.storage === "supabase") return true;
  if (!sql || ENSURED.has(sql)) return true;
  await sql`
    CREATE TABLE IF NOT EXISTS public.billing_api_keys (
      key_hash text PRIMARY KEY,
      key_id text NOT NULL,
      plan text NOT NULL,
      quota_limit integer NOT NULL,
      quota_remaining integer NOT NULL,
      period_start timestamptz NOT NULL,
      period_end timestamptz NOT NULL,
      stripe_customer_id text,
      stripe_subscription_id text UNIQUE,
      status text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      plan_type text,
      credits_remaining_millicents integer,
      stripe_session_id text
    )`;
  await sql`ALTER TABLE public.billing_api_keys ADD COLUMN IF NOT EXISTS plan_type text`;
  await sql`ALTER TABLE public.billing_api_keys ADD COLUMN IF NOT EXISTS credits_remaining_millicents integer`;
  await sql`ALTER TABLE public.billing_api_keys ADD COLUMN IF NOT EXISTS stripe_session_id text`;
  await sql`ALTER TABLE public.billing_api_keys ADD COLUMN IF NOT EXISTS quota_window_start timestamptz`;
  await sql`CREATE INDEX IF NOT EXISTS billing_api_keys_sub_idx ON public.billing_api_keys (stripe_subscription_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS billing_api_keys_session_uidx ON public.billing_api_keys (stripe_session_id) WHERE stripe_session_id IS NOT NULL`;
  await sql`
    CREATE TABLE IF NOT EXISTS public.billing_key_claims (
      session_id text PRIMARY KEY,
      api_key text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS public.billing_audit (
      id bigserial PRIMARY KEY,
      key_id text NOT NULL,
      route text NOT NULL,
      remaining integer,
      at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS billing_audit_key_idx ON public.billing_audit (key_id, at DESC)`;
  await sql`
    CREATE TABLE IF NOT EXISTS public.billing_events (
      event_id text PRIMARY KEY,
      processed_at timestamptz NOT NULL DEFAULT now()
    )`;
  ENSURED.add(sql);
  return true;
}

function rowToRec(row) {
  if (!row) return null;
  return {
    key_hash: row.key_hash,
    key_id: row.key_id,
    plan: row.plan,
    quota_limit: Number(row.quota_limit),
    quota_remaining: Number(row.quota_remaining),
    period_start: row.period_start instanceof Date ? row.period_start.toISOString() : String(row.period_start),
    period_end: row.period_end instanceof Date ? row.period_end.toISOString() : String(row.period_end),
    stripe_customer_id: row.stripe_customer_id || null,
    stripe_subscription_id: row.stripe_subscription_id || null,
    stripe_session_id: row.stripe_session_id || null,
    status: row.status,
    plan_type: row.plan_type || (row.plan === "prepaid_10" || row.plan === "prepaid_29" ? "prepaid" : "subscription"),
    credits_remaining_millicents: row.credits_remaining_millicents == null ? null : Number(row.credits_remaining_millicents),
    quota_window_start: row.quota_window_start
      ? (row.quota_window_start instanceof Date ? row.quota_window_start.toISOString() : String(row.quota_window_start))
      : (row.period_start instanceof Date ? row.period_start.toISOString() : String(row.period_start || "")),
  };
}

function createPostgresStore(env, fetchImpl) {
  const sql = getSql(env, fetchImpl);
  return {
    kind: "postgres",
    async getByHash(hash) {
      await ensureBillingSchema(sql);
      const rows = await raceTimeout(sql`SELECT * FROM public.billing_api_keys WHERE key_hash = ${hash} LIMIT 1`, 4000, []);
      return rowToRec(Array.isArray(rows) ? rows[0] : null);
    },
    async getBySubscription(subId) {
      await ensureBillingSchema(sql);
      const rows = await raceTimeout(sql`SELECT * FROM public.billing_api_keys WHERE stripe_subscription_id = ${subId} LIMIT 1`, 4000, []);
      return rowToRec(Array.isArray(rows) ? rows[0] : null);
    },
    async getBySession(sessionId) {
      await ensureBillingSchema(sql);
      const rows = await raceTimeout(sql`SELECT * FROM public.billing_api_keys WHERE stripe_session_id = ${sessionId} LIMIT 1`, 4000, []);
      return rowToRec(Array.isArray(rows) ? rows[0] : null);
    },
    async upsertKey(rec) {
      await ensureBillingSchema(sql);
      await sql`
        INSERT INTO public.billing_api_keys (
          key_hash, key_id, plan, quota_limit, quota_remaining, period_start, period_end,
          stripe_customer_id, stripe_subscription_id, status, plan_type, credits_remaining_millicents, stripe_session_id,
          quota_window_start
        ) VALUES (
          ${rec.key_hash}, ${rec.key_id}, ${rec.plan}, ${rec.quota_limit}, ${rec.quota_remaining},
          ${rec.period_start}, ${rec.period_end}, ${rec.stripe_customer_id}, ${rec.stripe_subscription_id}, ${rec.status},
          ${rec.plan_type || "subscription"}, ${rec.credits_remaining_millicents == null ? null : rec.credits_remaining_millicents}, ${rec.stripe_session_id || null},
          ${rec.quota_window_start || rec.period_start}
        )
        ON CONFLICT (key_hash) DO UPDATE SET
          plan = EXCLUDED.plan,
          quota_limit = EXCLUDED.quota_limit,
          quota_remaining = EXCLUDED.quota_remaining,
          period_start = EXCLUDED.period_start,
          period_end = EXCLUDED.period_end,
          quota_window_start = COALESCE(EXCLUDED.quota_window_start, public.billing_api_keys.quota_window_start),
          stripe_customer_id = EXCLUDED.stripe_customer_id,
          stripe_subscription_id = EXCLUDED.stripe_subscription_id,
          status = EXCLUDED.status,
          plan_type = EXCLUDED.plan_type,
          credits_remaining_millicents = EXCLUDED.credits_remaining_millicents,
          stripe_session_id = COALESCE(EXCLUDED.stripe_session_id, public.billing_api_keys.stripe_session_id)`;
      return rec;
    },
    async renewSubscription({ subscription_id, plan, quota_limit, period_start, period_end, stripe_customer_id, quota_window_start }) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        UPDATE public.billing_api_keys SET
          plan = ${plan},
          quota_limit = ${quota_limit},
          quota_remaining = ${quota_limit},
          period_start = ${period_start},
          period_end = ${period_end},
          quota_window_start = ${quota_window_start || period_start},
          stripe_customer_id = COALESCE(${stripe_customer_id}, stripe_customer_id),
          status = 'active'
        WHERE stripe_subscription_id = ${subscription_id}
        RETURNING *`;
      return rowToRec(rows && rows[0]);
    },
    async resetMonthlyQuota(hash, { quota_remaining, quota_window_start }) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        UPDATE public.billing_api_keys SET
          quota_remaining = ${quota_remaining},
          quota_window_start = ${quota_window_start}
        WHERE key_hash = ${hash} AND status = 'active' AND period_end > now()
        RETURNING *`;
      return rowToRec(rows && rows[0]);
    },
    async revokeSubscription(subscription_id) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        UPDATE public.billing_api_keys SET status = 'revoked', quota_remaining = 0
        WHERE stripe_subscription_id = ${subscription_id}
        RETURNING key_id`;
      return Array.isArray(rows) ? rows.length : 0;
    },
    async decrement(hash) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        UPDATE public.billing_api_keys
        SET quota_remaining = quota_remaining - 1
        WHERE key_hash = ${hash} AND status = 'active' AND quota_remaining > 0 AND period_end > now()
        RETURNING *`;
      return rowToRec(rows && rows[0]);
    },
    async deductMillicents(hash, amount) {
      await ensureBillingSchema(sql);
      const n = Number(amount);
      if (!Number.isFinite(n) || n <= 0) return null;
      const rows = await sql`
        UPDATE public.billing_api_keys
        SET credits_remaining_millicents = credits_remaining_millicents - ${n}
        WHERE key_hash = ${hash} AND status = 'active' AND plan_type = 'prepaid'
          AND credits_remaining_millicents >= ${n} AND period_end > now()
        RETURNING *`;
      return rowToRec(rows && rows[0]);
    },
    async putClaim(session_id, api_key) {
      await ensureBillingSchema(sql);
      await sql`
        INSERT INTO public.billing_key_claims (session_id, api_key)
        VALUES (${session_id}, ${api_key})
        ON CONFLICT (session_id) DO NOTHING`;
    },
    async takeClaim(session_id) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        DELETE FROM public.billing_key_claims WHERE session_id = ${session_id} RETURNING api_key`;
      return rows && rows[0] ? String(rows[0].api_key) : null;
    },
    async peekClaim(session_id) {
      await ensureBillingSchema(sql);
      const rows = await sql`SELECT api_key FROM public.billing_key_claims WHERE session_id = ${session_id} LIMIT 1`;
      return rows && rows[0] ? String(rows[0].api_key) : null;
    },
    // Immutable owner of an XRPL nonce. Reuses registered billing_key_claims queries.
    async bindXrplNonce(nonce, txHash) {
      const key = "xrpl-nonce-owner:" + nonce;
      await this.putClaim(key, txHash);
      return await this.peekClaim(key);
    },
    async addAudit({ key_id, route, remaining }) {
      await ensureBillingSchema(sql);
      await sql`INSERT INTO public.billing_audit (key_id, route, remaining) VALUES (${key_id}, ${route}, ${remaining})`;
    },
    async listAudit(key_id, limit = 200) {
      await ensureBillingSchema(sql);
      const n = Math.min(Math.max(Number(limit) || 200, 1), 1000);
      const rows = await sql`
        SELECT route, remaining, at FROM public.billing_audit
        WHERE key_id = ${key_id} ORDER BY at DESC LIMIT ${n}`;
      return (rows || []).map((r) => ({
        route: r.route,
        remaining: r.remaining == null ? null : Number(r.remaining),
        at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      }));
    },
    async rememberEvent(event_id) {
      await ensureBillingSchema(sql);
      const rows = await sql`
        INSERT INTO public.billing_events (event_id) VALUES (${event_id})
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id`;
      return Boolean(rows && rows[0]);
    },
    async forgetEvent(event_id) {
      await ensureBillingSchema(sql);
      await sql`DELETE FROM public.billing_events WHERE event_id = ${event_id}`;
    },
  };
}

function combineSignals(a, b) {
  if (a && b) return typeof AbortSignal.any === "function" ? AbortSignal.any([a, b]) : a;
  return a || b || undefined;
}

async function kvCall(creds, fetchImpl, command, signal) {
  const res = await fetchImpl(creds.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + creds.token, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    signal: combineSignals(signal, AbortSignal.timeout(4000)),
  });
  if (!res || res.ok === false) throw new Error("kv_http_" + (res && res.status || "unavailable"));
  const json = await res.json();
  if (json && json.error) throw new Error(String(json.error));
  return json ? json.result : null;
}

// Exported for the XRPL refusal log (P2.5): when the primary Postgres store is
// down, the refusal trail falls back to KV/Upstash if configured.
export function createKvStore(env, fetchImpl = fetch) {
  const creds = kvCreds(env);
  const k = (suffix) => "sipi:bill:" + suffix;
  const parse = (raw) => {
    if (!raw) return null;
    try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
  };
  return {
    kind: "kv",
    async getByHash(hash) {
      return parse(await kvCall(creds, fetchImpl, ["GET", k("key:" + hash)]));
    },
    async getBySubscription(subId) {
      const hash = await kvCall(creds, fetchImpl, ["GET", k("sub:" + subId)]);
      if (!hash) return null;
      return parse(await kvCall(creds, fetchImpl, ["GET", k("key:" + hash)]));
    },
    async getBySession(sessionId) {
      const hash = await kvCall(creds, fetchImpl, ["GET", k("sess:" + sessionId)]);
      if (!hash) return null;
      return parse(await kvCall(creds, fetchImpl, ["GET", k("key:" + hash)]));
    },
    async upsertKey(rec) {
      await kvCall(creds, fetchImpl, ["SET", k("key:" + rec.key_hash), JSON.stringify(rec)]);
      if (rec.stripe_subscription_id) {
        await kvCall(creds, fetchImpl, ["SET", k("sub:" + rec.stripe_subscription_id), rec.key_hash]);
      }
      if (rec.stripe_session_id) {
        await kvCall(creds, fetchImpl, ["SET", k("sess:" + rec.stripe_session_id), rec.key_hash]);
      }
      return rec;
    },
    async renewSubscription({ subscription_id, plan, quota_limit, period_start, period_end, stripe_customer_id, quota_window_start }) {
      const rec = await this.getBySubscription(subscription_id);
      if (!rec) return null;
      rec.plan = plan;
      rec.quota_limit = quota_limit;
      rec.quota_remaining = quota_limit;
      rec.period_start = period_start;
      rec.period_end = period_end;
      rec.quota_window_start = quota_window_start || period_start;
      rec.status = "active";
      if (stripe_customer_id) rec.stripe_customer_id = stripe_customer_id;
      await this.upsertKey(rec);
      return rec;
    },
    async resetMonthlyQuota(hash, { quota_remaining, quota_window_start }) {
      const rec = await this.getByHash(hash);
      if (!rec || rec.status !== "active") return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      rec.quota_remaining = quota_remaining;
      rec.quota_window_start = quota_window_start;
      await this.upsertKey(rec);
      return rec;
    },
    async revokeSubscription(subscription_id) {
      const rec = await this.getBySubscription(subscription_id);
      if (!rec) return 0;
      rec.status = "revoked";
      rec.quota_remaining = 0;
      await this.upsertKey(rec);
      return 1;
    },
    async decrement(hash) {
      const rec = await this.getByHash(hash);
      if (!rec || rec.status !== "active" || rec.quota_remaining <= 0) return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      rec.quota_remaining -= 1;
      await this.upsertKey(rec);
      return rec;
    },
    async deductMillicents(hash, amount) {
      const rec = await this.getByHash(hash);
      const n = Number(amount);
      if (!rec || rec.status !== "active" || rec.plan_type !== "prepaid") return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      if (!Number.isFinite(n) || n <= 0) return null;
      if (!(Number(rec.credits_remaining_millicents) >= n)) return null;
      rec.credits_remaining_millicents = Number(rec.credits_remaining_millicents) - n;
      await this.upsertKey(rec);
      return rec;
    },
    async putClaim(session_id, api_key) {
      const existing = await kvCall(creds, fetchImpl, ["GET", k("claim:" + session_id)]);
      if (!existing) await kvCall(creds, fetchImpl, ["SET", k("claim:" + session_id), api_key, "EX", 86400]);
    },
    async takeClaim(session_id) {
      const key = await kvCall(creds, fetchImpl, ["GET", k("claim:" + session_id)]);
      if (!key) return null;
      await kvCall(creds, fetchImpl, ["DEL", k("claim:" + session_id)]);
      return String(key);
    },
    async peekClaim(session_id) {
      const key = await kvCall(creds, fetchImpl, ["GET", k("claim:" + session_id)]);
      return key ? String(key) : null;
    },
    async bindXrplNonce(nonce, txHash) {
      const key = k("xrpl-nonce-owner:" + nonce);
      const r = await kvCall(creds, fetchImpl, ["SET", key, txHash, "NX", "EX", 604800]);
      if (r === "OK") return txHash;
      if (r != null) throw new Error("kv_invalid_set_response");
      const owner = await kvCall(creds, fetchImpl, ["GET", key]);
      return owner == null ? null : String(owner);
    },
    async addAudit({ key_id, route, remaining }) {
      const item = JSON.stringify({ route, remaining, at: new Date().toISOString() });
      await kvCall(creds, fetchImpl, ["LPUSH", k("audit:" + key_id), item]);
      await kvCall(creds, fetchImpl, ["LTRIM", k("audit:" + key_id), 0, 999]);
    },
    async listAudit(key_id, limit = 200) {
      const n = Math.min(Math.max(Number(limit) || 200, 1), 1000);
      const rows = await kvCall(creds, fetchImpl, ["LRANGE", k("audit:" + key_id), 0, n - 1]);
      return (Array.isArray(rows) ? rows : []).map((raw) => parse(raw)).filter(Boolean);
    },
    async rememberEvent(event_id) {
      const r = await kvCall(creds, fetchImpl, ["SET", k("evt:" + event_id), "1", "NX", "EX", 604800]);
      if (r == null) return false;
      if (r !== "OK") throw new Error("kv_invalid_set_response");
      return true;
    },
    async forgetEvent(event_id) {
      await kvCall(creds, fetchImpl, ["DEL", k("evt:" + event_id)]);
    },
  };
}

export function createMemoryBillingStore() {
  const keys = new Map();
  const bySub = new Map();
  const bySession = new Map();
  const claims = new Map();
  const audit = [];
  const events = new Set();
  return {
    kind: "memory",
    async getByHash(hash) { return keys.get(hash) ? { ...keys.get(hash) } : null; },
    async getBySubscription(subId) {
      const hash = bySub.get(subId);
      return hash && keys.get(hash) ? { ...keys.get(hash) } : null;
    },
    async getBySession(sessionId) {
      const hash = bySession.get(sessionId);
      return hash && keys.get(hash) ? { ...keys.get(hash) } : null;
    },
    async upsertKey(rec) {
      const copy = { ...rec };
      keys.set(copy.key_hash, copy);
      if (copy.stripe_subscription_id) bySub.set(copy.stripe_subscription_id, copy.key_hash);
      if (copy.stripe_session_id) bySession.set(copy.stripe_session_id, copy.key_hash);
      return { ...copy };
    },
    async renewSubscription({ subscription_id, plan, quota_limit, period_start, period_end, stripe_customer_id, quota_window_start }) {
      const hash = bySub.get(subscription_id);
      if (!hash || !keys.has(hash)) return null;
      const rec = keys.get(hash);
      rec.plan = plan;
      rec.quota_limit = quota_limit;
      rec.quota_remaining = quota_limit;
      rec.period_start = period_start;
      rec.period_end = period_end;
      rec.quota_window_start = quota_window_start || period_start;
      rec.status = "active";
      if (stripe_customer_id) rec.stripe_customer_id = stripe_customer_id;
      return { ...rec };
    },
    async resetMonthlyQuota(hash, { quota_remaining, quota_window_start }) {
      const rec = keys.get(hash);
      if (!rec || rec.status !== "active") return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      rec.quota_remaining = quota_remaining;
      rec.quota_window_start = quota_window_start;
      return { ...rec };
    },
    async revokeSubscription(subscription_id) {
      const hash = bySub.get(subscription_id);
      if (!hash || !keys.has(hash)) return 0;
      const rec = keys.get(hash);
      rec.status = "revoked";
      rec.quota_remaining = 0;
      return 1;
    },
    async decrement(hash) {
      const rec = keys.get(hash);
      if (!rec || rec.status !== "active" || rec.quota_remaining <= 0) return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      rec.quota_remaining -= 1;
      return { ...rec };
    },
    async deductMillicents(hash, amount) {
      const rec = keys.get(hash);
      const n = Number(amount);
      if (!rec || rec.status !== "active" || rec.plan_type !== "prepaid") return null;
      if (Date.parse(rec.period_end) <= Date.now()) return null;
      if (!Number.isFinite(n) || n <= 0) return null;
      if (!(Number(rec.credits_remaining_millicents) >= n)) return null;
      rec.credits_remaining_millicents = Number(rec.credits_remaining_millicents) - n;
      return { ...rec };
    },
    async putClaim(session_id, api_key) {
      if (!claims.has(session_id)) claims.set(session_id, api_key);
    },
    async takeClaim(session_id) {
      const key = claims.get(session_id) || null;
      claims.delete(session_id);
      return key;
    },
    async peekClaim(session_id) { return claims.get(session_id) || null; },
    // Immutable owner of an XRPL nonce. Reuses registered billing_key_claims queries.
    async bindXrplNonce(nonce, txHash) {
      const key = "xrpl-nonce-owner:" + nonce;
      await this.putClaim(key, txHash);
      return await this.peekClaim(key);
    },
    async addAudit(row) { audit.push({ ...row, at: new Date().toISOString() }); },
    async listAudit(key_id, limit = 200) {
      return audit.filter((a) => a.key_id === key_id).slice(-limit).reverse();
    },
    async rememberEvent(event_id) {
      if (events.has(event_id)) return false;
      events.add(event_id);
      return true;
    },
    async forgetEvent(event_id) { events.delete(event_id); },
    _dump() { return { keys: [...keys.values()], claims: [...claims.entries()], audit: [...audit] }; },
  };
}

export function getBillingStore(env = process.env, deps = {}) {
  if (deps.billingStore) return deps.billingStore;
  if (getSql(env)) return createPostgresStore(env, deps.postgresFetch);
  if (kvCreds(env)) return createKvStore(env, deps.fetch || fetch);
  return null;
}

// Replay reservation uses the existing billing_events table; only query registrations are new.
// KV: "pending" has a short expiry; before settlement it becomes "settling" without expiry.
// Postgres: pending:<key> is the reservation, retained:<key> is written before settlement,
// and delivered:<key> is written on delivery.
export const PENDING_TTL_SECONDS = 120;
export const DELIVERED_TTL_SECONDS = 604800;

// The RPC raises 'query_not_allowed' (unregistered query) and 'forbidden' (bad
// key) with the SAME errcode 42501. Only query_not_allowed means the
// 20270102 query registration has not been applied yet; it must never be
// confused with a generic outage (which fails closed) or a forbidden key.
export function isQueryNotAllowedError(e) {
  return Boolean(e && typeof e === "object" && e.queryNotAllowed === true);
}

let loggedReservationFallback = false;

export function logReservationFallback() {
  if (loggedReservationFallback) return;
  loggedReservationFallback = true;
  console.error("[replay-store] reservation queries unregistered (42501 query_not_allowed); using legacy reservation fallback");
}

// The base registration has no SELECT on billing_events. The registered
// INSERT ... ON CONFLICT DO NOTHING RETURNING tells whether a marker exists.
// A marker created by this probe is temporary and is the only marker removed.
async function fallbackReservationAvailable(sql, pending, delivered, retained, progress) {
  const owned = progress.fallbackMarkers = [];
  const remove = async (marker) => {
    await sql`DELETE FROM public.billing_events WHERE event_id = ${marker}`;
    const i = owned.indexOf(marker);
    if (i >= 0) owned.splice(i, 1);
  };
  const exists = async (marker) => {
    const rows = await sql`INSERT INTO public.billing_events (event_id) VALUES (${marker}) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
    if (!Array.isArray(rows)) throw new Error("supabase_sql_invalid_response");
    if (rows.length === 0) return true;
    if (rows.length !== 1 || !rows[0] || rows[0].event_id !== marker) throw new Error("supabase_sql_invalid_response");
    owned.push(marker);
    return false;
  };
  const probes = await Promise.allSettled([exists(delivered), exists(retained)]);
  const probeMarkers = [...owned];
  const cleanup = await Promise.allSettled([...owned].map(remove));
  const cleanupFailed = probeMarkers.filter((m, i) => cleanup[i] && cleanup[i].status === "rejected");
  if (cleanupFailed.length) {
    console.error("[replay-store] fallback probe cleanup failed for reconciliation: " + cleanupFailed.join(", "));
  }
  const failure = [...probes, ...cleanup].find((r) => r.status === "rejected");
  if (failure) throw failure.reason;
  if (probes.some((r) => r.value === true)) {
    // Only this request's pending row is removed. Existing markers stay.
    progress.mayHaveInserted = false;
    await sql`DELETE FROM public.billing_events WHERE event_id = ${pending}`;
    return false;
  }
  return true;
}

// After a reservation timeout, remove only temporary markers this request created.
export async function clearFallbackMarkers(env, progress, fetchImpl) {
  const owned = progress && progress.fallbackMarkers;
  if (!owned || !owned.length) return;
  const sql = getSql(env, fetchImpl);
  if (!sql) return;
  const markers = [...owned];
  const results = await Promise.allSettled(markers.map(async (marker) => {
    await sql`DELETE FROM public.billing_events WHERE event_id = ${marker}`;
    const i = owned.indexOf(marker);
    if (i >= 0) owned.splice(i, 1);
  }));
  const failed = markers.filter((m, i) => results[i] && results[i].status === "rejected");
  if (failed.length) {
    console.error("[replay-store] fallback marker cleanup failed for reconciliation: " + failed.join(", "));
  }
}

export async function reserveBillingEvent(env, event_id, fetchImpl, signal, progress = {}) {
  const sql = getSql(env, fetchImpl);
  if (sql) {
    const pending = "pending:" + event_id;
    const delivered = "delivered:" + event_id;
    const retained = "retained:" + event_id;
    const insert = async () => {
      try {
        const rows = await sql`INSERT INTO public.billing_events (event_id) SELECT ${pending} WHERE NOT EXISTS (SELECT 1 FROM public.billing_events WHERE event_id IN (${delivered}, ${retained})) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
        if (!Array.isArray(rows)) throw new Error("supabase_sql_invalid_response");
        return Boolean(rows[0]);
      } catch (e) {
        if (e && typeof e === "object") e.replayInsertUncertain = true;
        throw e;
      }
    };
    // Legacy insert: the only billing_events write registered by the base
    // migration. If the 20270102 registration is missing, the new INSERT..SELECT
    // raises query_not_allowed and this plain insert keeps paid calls alive.
    const legacyInsert = async () => {
      const rows = await sql`INSERT INTO public.billing_events (event_id) VALUES (${pending}) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
      if (!Array.isArray(rows)) throw new Error("supabase_sql_invalid_response");
      return Boolean(rows[0]);
    };
    progress.mayHaveInserted = true;
    let inserted;
    try {
      inserted = await insert();
    } catch (e) {
      if (!isQueryNotAllowedError(e)) throw e;
      logReservationFallback();
      inserted = await legacyInsert();
      if (inserted) return await fallbackReservationAvailable(sql, pending, delivered, retained, progress);
      progress.mayHaveInserted = false;
      return false;
    }
    if (inserted) return true;
    progress.mayHaveInserted = false;
    let removed;
    try {
      removed = await sql`DELETE FROM public.billing_events WHERE event_id = ${pending} AND processed_at < now() - interval '5 minutes' AND NOT EXISTS (SELECT 1 FROM public.billing_events WHERE event_id IN (${delivered}, ${retained})) RETURNING event_id`;
    } catch (e) {
      if (!isQueryNotAllowedError(e)) throw e;
      // The existing pending row still blocks this payment.
      logReservationFallback();
      return false;
    }
    if (!Array.isArray(removed)) throw new Error("supabase_sql_invalid_response");
    if (!removed.length) return false;
    progress.mayHaveInserted = true;
    return await insert();
  }
  const creds = kvCreds(env);
  if (!creds) throw new Error("replay_store_unavailable");
  const r = await kvCall(creds, fetchImpl || fetch, ["SET", "sipi:bill:evt:" + event_id, "pending", "NX", "EX", PENDING_TTL_SECONDS], signal);
  if (r == null) return false;
  if (r !== "OK") throw new Error("kv_invalid_set_response");
  return true;
}

// Persist before calling settle, so a crash or an unknown outcome cannot expire the reservation.
export async function retainBillingEvent(env, event_id, fetchImpl, signal) {
  const sql = getSql(env, fetchImpl);
  if (sql) {
    const rows = await sql`
        INSERT INTO public.billing_events (event_id) VALUES (${"retained:" + event_id})
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id`;
    return Boolean(Array.isArray(rows) && rows[0]);
  }
  const creds = kvCreds(env);
  if (!creds) throw new Error("replay_store_unavailable");
  const r = await kvCall(creds, fetchImpl || fetch, ["SET", "sipi:bill:evt:" + event_id, "settling", "XX"], signal);
  return r === "OK";
}

export async function releaseBillingEvent(env, event_id, fetchImpl, signal, retained = false) {
  const sql = getSql(env, fetchImpl);
  if (sql) {
    await sql`DELETE FROM public.billing_events WHERE event_id = ${"pending:" + event_id}`;
    if (retained && retained !== "preserve") await sql`DELETE FROM public.billing_events WHERE event_id = ${"retained:" + event_id}`;
    return;
  }
  const creds = kvCreds(env);
  if (!creds) return;
  // KV stores the reservation and its settlement state in the same key.
  if (retained === "preserve") return;
  await kvCall(creds, fetchImpl || fetch, ["DEL", "sipi:bill:evt:" + event_id], signal);
}

export async function markBillingEventDelivered(env, event_id, fetchImpl, signal) {
  const sql = getSql(env, fetchImpl);
  if (sql) {
    const rows = await sql`
        INSERT INTO public.billing_events (event_id) VALUES (${"delivered:" + event_id})
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id`;
    return Array.isArray(rows);
  }
  const creds = kvCreds(env);
  if (!creds) return true;
  // XX: only promote a reservation that still exists. If the pending TTL already
  // expired, recreate the delivered marker so the replay stays blocked.
  const r = await kvCall(creds, fetchImpl || fetch, ["SET", "sipi:bill:evt:" + event_id, "delivered", "XX", "EX", DELIVERED_TTL_SECONDS], signal);
  if (r === "OK") return true;
  const again = await kvCall(creds, fetchImpl || fetch, ["SET", "sipi:bill:evt:" + event_id, "delivered", "NX", "EX", DELIVERED_TTL_SECONDS], signal);
  return again === "OK" || again == null;
}

// Read-only reachability check before a buyer can be charged.
// SELECT 1 AS ok is registered in supabase/migrations/20261231_sipiteno_app.sql.
export async function pingBillingStore(env = process.env, fetchImpl, signal) {
  const sql = getSql(env, fetchImpl);
  if (sql) {
    const rows = await sql`SELECT 1 AS ok`;
    return Array.isArray(rows) && rows.length === 1 && rows[0] && rows[0].ok === 1;
  }
  const creds = kvCreds(env);
  if (!creds) return false;
  const result = await kvCall(creds, fetchImpl || fetch, ["PING"], signal);
  return result === "PONG";
}
