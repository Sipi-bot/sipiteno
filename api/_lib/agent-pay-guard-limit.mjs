// Durable daily limit for the free agent-pay-guard preview, shared across serverless instances.
// Stores only an HMAC of the client IP, never the raw IP. Rows older than 3 days are pruned.
import crypto from "node:crypto";
import * as defaultPg from "./pg.mjs";

export const APG_DAY_CAP = 10;
const memory = new Map();
let schemaPromise = null;

function memoryTake(key) {
  const n = memory.get(key) || 0;
  if (n >= APG_DAY_CAP) return null;
  memory.set(key, n + 1);
  for (const k of memory.keys()) if (memory.size > 5000) memory.delete(k);
  return n + 1;
}

export async function agentPayGuardDailyLimit(req, res, deps = {}) {
  const env = deps.env || process.env;
  const now = deps.now ? new Date(deps.now) : new Date();
  const day = now.toISOString().slice(0, 10);
  const h = req.headers || {};
  const ip = String(h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || h["x-real-ip"] || "").split(",")[0].trim() || "unknown";
  const environment = String(env.VERCEL_ENV || "local");
  const scope = environment === "production" ? "production" : environment + ":" + String(env.VERCEL_DEPLOYMENT_ID || env.VERCEL_URL || "local");
  let hits;
  try {
    if (!deps.sql && !deps.pg && env.SOS_SUPABASE_URL && env.SOS_SUPABASE_KEY && env.SOS_DB_KEY) {
      const key = crypto.createHmac("sha256", String(env.SOS_DB_KEY)).update("agent-pay-guard:" + day + ":" + ip).digest("hex");
      const f = deps.fetch || fetch;
      const response = await f(String(env.SOS_SUPABASE_URL).replace(/\/$/, "") + "/rest/v1/rpc/sos_agent_pay_guard_preview_take", {
        method: "POST",
        headers: { apikey: env.SOS_SUPABASE_KEY, Authorization: "Bearer " + env.SOS_SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ p_key: env.SOS_DB_KEY, p_scope: scope.slice(0, 200), p_ip_hash: key }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("limit_store_unavailable");
      const data = await response.json();
      if (!data || data.ok !== true || typeof data.allowed !== "boolean") throw new Error("limit_store_unavailable");
      if (data.allowed) {
        hits = Number(data.hits);
        if (!Number.isInteger(hits) || hits < 1 || hits > APG_DAY_CAP) throw new Error("limit_store_unavailable");
      } else {
        hits = null;
      }
    } else {
    const pg = deps.pg || defaultPg;
    const sql = deps.sql || pg.getSql(env);
    if (sql) {
      const secret = String(env.RECEIPT_HMAC_SECRET || pg.pgUrl(env) || "agent-pay-guard-preview");
      const key = crypto.createHmac("sha256", secret).update("agent-pay-guard:" + day + ":" + ip).digest("hex");
      const work = (async () => {
        if (deps.sql) {
          // Injected test database.
        } else {
          if (!schemaPromise) {
            schemaPromise = (async () => {
              await sql`CREATE TABLE IF NOT EXISTS public.agent_pay_guard_preview_usage (
                scope text NOT NULL,
                day date NOT NULL,
                ip_hash text NOT NULL,
                hits integer NOT NULL,
                PRIMARY KEY (scope, day, ip_hash)
              )`;
              try { await sql`DELETE FROM public.agent_pay_guard_preview_usage WHERE day < CURRENT_DATE - 3`; } catch { /* pruning is best-effort */ }
            })().catch((e) => { schemaPromise = null; throw e; });
          }
          await schemaPromise;
        }
        return sql`INSERT INTO public.agent_pay_guard_preview_usage (scope, day, ip_hash, hits)
          VALUES (${scope}, ${day}::date, ${key}, 1)
          ON CONFLICT (scope, day, ip_hash)
          DO UPDATE SET hits = public.agent_pay_guard_preview_usage.hits + 1
          WHERE public.agent_pay_guard_preview_usage.hits < ${APG_DAY_CAP}
          RETURNING hits`;
      })();
      const rows = await pg.raceTimeout(work, 10000, null);
      if (!Array.isArray(rows)) throw new Error("limit_store_unavailable");
      hits = rows.length ? Number(rows[0].hits) : null;
    } else {
      const kv = await import("./billing-store.mjs").then((m) => m.kvCreds(env)).catch(() => null);
      if (kv) {
        const key = crypto.createHmac("sha256", kv.token).update("agent-pay-guard:" + day + ":" + ip).digest("hex");
        const redisKey = "agent-pay-guard:" + scope + ":" + day + ":" + key;
        const f = deps.fetch || fetch;
        const r = await f(kv.url + "/pipeline", {
          method: "POST",
          headers: { Authorization: "Bearer " + kv.token, "Content-Type": "application/json" },
          body: JSON.stringify([["INCR", redisKey], ["EXPIRE", redisKey, 172800]]),
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) throw new Error("limit_store_unavailable");
        const out = await r.json();
        const n = Number(out?.[0]?.result);
        if (!Number.isFinite(n)) throw new Error("limit_store_unavailable");
        hits = n <= APG_DAY_CAP ? n : null;
      } else if (env.VERCEL) {
        throw new Error("limit_store_not_configured");
      } else {
        hits = memoryTake(scope + ":" + day + ":" + crypto.createHash("sha256").update(ip).digest("hex"));
      }
    }
    }
  } catch (e) {
    const code = String((e && (e.code || e.name)) || "unknown").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 60);
    const known = ["limit_store_unavailable", "limit_store_not_configured"].includes(e && e.message) ? e.message : "";
    console.error("[agent-pay-guard-limit]", code, known);
    res.setHeader("Cache-Control", "no-store");
    res.status(503).json({ ok: false, preview: true, charged: false, error: "preview_limit_unavailable", paid_endpoint: "/api/x402/agent-pay-guard" });
    return false;
  }
  res.setHeader("X-RateLimit-Limit", String(APG_DAY_CAP));
  if (hits == null) {
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const retry = Math.max(1, Math.ceil((end - now.getTime()) / 1000));
    res.setHeader("X-RateLimit-Remaining", "0");
    res.setHeader("Retry-After", String(retry));
    res.setHeader("Cache-Control", "no-store");
    res.status(429).json({ ok: false, preview: true, charged: false, error: "preview_daily_limit", limit: "10 free checks per UTC day per IP", paid_endpoint: "/api/x402/agent-pay-guard", retry_after_s: retry });
    return false;
  }
  res.setHeader("X-RateLimit-Remaining", String(Math.max(0, APG_DAY_CAP - hits)));
  return true;
}
