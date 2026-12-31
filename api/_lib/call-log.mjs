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

export async function logCall(ev, { env = process.env, fetch: fetchImpl = fetch, req = null } = {}) {
  const fields = requestLogFields(req);
  const marker = ev.marker !== undefined ? ev.marker : fields.marker;
  const paymentHeaderPresent = ev.payment_header_present !== undefined ? ev.payment_header_present : fields.payment_header_present;
  const paymentHeaderName = ev.payment_header_name !== undefined ? ev.payment_header_name : fields.payment_header_name;
  const payerHash = ev.payer_hash || (ev.payer ? hmac(env.SOS_DB_KEY, ev.payer) : null);
  const sql = getSql(env, fetchImpl === fetch ? undefined : fetchImpl);
  if (sql) {
    const insert = (async () => {
      await ensureSchema(sql);
      await sql`INSERT INTO public.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name)
        VALUES (${ev.route || ""}, ${Number(ev.http_status) || 0}, ${ev.billed || "error"},
                ${ev.amount == null ? null : String(ev.amount)}, ${ev.network || null},
                ${ev.tx_hash || null}, ${payerHash}, ${marker}, ${paymentHeaderPresent}, ${paymentHeaderName})`;
      return { data: { ok: true } };
    })();
    await Promise.race([insert.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    return;
  }
  if (!env || !env.SOS_SUPABASE_URL) return;
  const args = {
    p_route: ev.route || "",
    p_http_status: Number(ev.http_status) || 0,
    p_billed: ev.billed || "error",
    p_amount: ev.amount || null,
    p_network: ev.network || null,
    p_tx_hash: ev.tx_hash || null,
    p_payer_hash: payerHash,
  };
  await Promise.race([
    rpc(env, fetchImpl, "sos_log_call", args, 1500),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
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
