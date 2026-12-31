// Best-effort call log for x402 routes. Fields are minimised (GDPR): route, time, HTTP status,
// free/paid/unpaid/health flag, settled amount + network, settlement tx hash, and a payer HMAC
// (never the raw address) so we can compute free→paid conversion and attribute refunds.
// No IP, no user-agent, no request/response bodies.
import crypto from "node:crypto";
import { getSql, ensureSchema, raceTimeout } from "./pg.mjs";
import { requestLogFields } from "./referral.mjs";

export const HEALTH_HEADER = "x-sipiteno-health";

export function isHealthProbe(req) {
  return String((req && req.headers && (req.headers[HEALTH_HEADER] || req.headers["X-Sipiteno-Health"])) || "") === "1";
}

function hmac(key, s) {
  if (!key || !s) return null;
  return crypto.createHmac("sha256", String(key)).update(String(s).toLowerCase()).digest("hex");
}

export async function rpc(env, fetchImpl, fn, args, timeoutMs = 1500) {
  const url = String(env.SOS_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.SOS_SUPABASE_KEY || "");
  if (!url || !key || !env.SOS_DB_KEY) return { error: "not_configured" };
  try {
    const r = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: env.SOS_DB_KEY, ...args }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return { error: "unavailable", status: r.status };
    return { data: await r.json() };
  } catch (e) {
    return { error: "unavailable", detail: String((e && e.message) || e).slice(0, 80) };
  }
}

// Neon compute guard (2026-12-31): unpaid directory/crawler probes with no
// attribution marker and no payment header carry no payer evidence, but each
// one used to insert a call_log row and reset Neon's 5-minute idle timer, so
// compute stayed awake at paid tx 0. Those probes are now counted in memory
// per lambda instance and flushed as ONE aggregate row at most once per
// CALL_LOG_AGGREGATE_MS (default 55 min). Marker-present, payment-header,
// paid, free, error and health events always log immediately, so both-log
// attribution matching is unchanged. Aggregate rows use
// billed="unpaid_aggregate", route="aggregate:unpaid-no-marker" and
// amount=<probe count in the window>. Counts are approximate by design:
// a recycled instance loses its unflushed window.
const AGGREGATE_BILLED = new Set(["unpaid", "probe_invalid_params"]);
const aggregate = { count: 0, windowStart: 0 };

export function logDecision(ev, marker, paymentHeaderPresent) {
  if (!ev || !AGGREGATE_BILLED.has(ev.billed)) return "log";
  if (marker || paymentHeaderPresent || ev.tx_hash || ev.payer || ev.payer_hash) return "log";
  return "aggregate";
}

export function aggregateState() {
  return { ...aggregate };
}

export function resetAggregateForTest() {
  aggregate.count = 0;
  aggregate.windowStart = 0;
}

function aggregateMs(env) {
  const n = Number(env && env.CALL_LOG_AGGREGATE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 55 * 60 * 1000;
}

export async function logCall(ev, { env = process.env, fetch: fetchImpl = fetch, req = null, now = Date.now() } = {}) {
  const fields = requestLogFields(req);
  const marker = ev.marker !== undefined ? ev.marker : fields.marker;
  const paymentHeaderPresent = ev.payment_header_present !== undefined ? ev.payment_header_present : fields.payment_header_present;
  const paymentHeaderName = ev.payment_header_name !== undefined ? ev.payment_header_name : fields.payment_header_name;
  const payerHash = ev.payer_hash || (ev.payer ? hmac(env.SOS_DB_KEY, ev.payer) : null);

  async function write(row) {
    const sql = getSql(env);
    if (sql) {
      const insert = (async () => {
        await ensureSchema(sql);
        await sql`INSERT INTO public.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name)
          VALUES (${row.route || ""}, ${Number(row.http_status) || 0}, ${row.billed || "error"},
                  ${row.amount == null ? null : String(row.amount)}, ${row.network || null},
                  ${row.tx_hash || null}, ${row.payer_hash || null}, ${row.marker || null},
                  ${row.payment_header_present ?? null}, ${row.payment_header_name || null})`;
        return { data: { ok: true } };
      })();
      await Promise.race([insert.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      return;
    }
    if (!env || !env.SOS_SUPABASE_URL) return;
    const args = {
      p_route: row.route || "",
      p_http_status: Number(row.http_status) || 0,
      p_billed: row.billed || "error",
      p_amount: row.amount || null,
      p_network: row.network || null,
      p_tx_hash: row.tx_hash || null,
      p_payer_hash: row.payer_hash || null,
    };
    await Promise.race([
      rpc(env, fetchImpl, "sos_log_call", args, 1500),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }

  async function flushAggregateIfDue() {
    if (!aggregate.count) return;
    if (now - aggregate.windowStart < aggregateMs(env)) return;
    const count = aggregate.count;
    aggregate.count = 0;
    aggregate.windowStart = now;
    await write({
      route: "aggregate:unpaid-no-marker",
      http_status: 402,
      billed: "unpaid_aggregate",
      amount: count,
    });
  }

  if (logDecision(ev, marker, paymentHeaderPresent) === "aggregate") {
    if (!aggregate.windowStart) aggregate.windowStart = now;
    await flushAggregateIfDue();
    if (!aggregate.windowStart) aggregate.windowStart = now;
    aggregate.count += 1;
    return;
  }
  // A real event wakes Neon anyway; piggyback a due aggregate flush on it.
  await flushAggregateIfDue();
  await write({
    route: ev.route,
    http_status: ev.http_status,
    billed: ev.billed,
    amount: ev.amount,
    network: ev.network,
    tx_hash: ev.tx_hash,
    payer_hash: payerHash,
    marker,
    payment_header_present: paymentHeaderPresent,
    payment_header_name: paymentHeaderName,
  });
}

export function cronAuthorized(req, env = process.env) {
  const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  const headerKey = String((req.headers && (req.headers["x-sos-key"] || req.headers["X-Sos-Key"])) || "").trim();
  const cron = String(env.CRON_SECRET || "");
  const db = String(env.SOS_DB_KEY || "");
  if (cron && bearer && bearer === cron) return true;
  if (db && ((bearer && bearer === db) || (headerKey && headerKey === db))) return true;
  return false;
}
