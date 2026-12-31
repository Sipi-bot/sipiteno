// Append-only partner attribution + receipt log. One row joins marker, tx hash,
// endpoint, payer wallet, amount, timestamp and payer classification so a
// settled call can be matched to who paid. Never stores request bodies, API
// keys, or signing secrets. Persistence is best-effort.
import { getSql, raceTimeout } from "./pg.mjs";
import { revSharePct } from "./referral.mjs";

const MEMORY = [];

// Known payer registry. Catalog test wallets are published by their operators;
// own canary is ours. Everything else stays unknown_external until repeat
// named-buyer evidence exists. Never revenue on classification alone.
export const PAYER_REGISTRY = {
  "0x679ecda12e6a1f9fbe16dd91f73c43b86a1f54b2": "catalog_test", // BotsRated test wallet
  "0xa1d1c0cf717402ff3651aa4873ccf96410b01978": "catalog_test", // SettledScout crawler
  "0xa9b963f3c1d58d2ddfe127de631c6393e790248b": "own_test", // Sipiteno canary
};

export function classifyPayer(wallet) {
  const w = String(wallet || "").trim().toLowerCase();
  if (!w) return null;
  return PAYER_REGISTRY[w] || "unknown_external";
}

// Coinbase deposit matching: only with amount, settlement-window timestamp,
// destination equal to payTo or a known Coinbase deposit address, and tx hash.
// Email-only deposits (amount + time) stay unmatched, never revenue.
export function matchCoinbaseDeposit(deposit, row) {
  if (!deposit || !row) return false;
  if (!deposit.tx_hash || !row.tx_hash_or_key_id) return false;
  if (String(deposit.tx_hash).toLowerCase() !== String(row.tx_hash_or_key_id).toLowerCase()) return false;
  if (Number(deposit.amount_usd) !== Number(row.amount_usd)) return false;
  if (!deposit.destination || !row.destination) return false;
  if (String(deposit.destination).toLowerCase() !== String(row.destination).toLowerCase()) return false;
  const dt = Math.abs(new Date(deposit.timestamp_utc).getTime() - new Date(row.timestamp_utc).getTime());
  return Number.isFinite(dt) && dt <= 30 * 60 * 1000;
}
const RECEIPTS = [];

export function memoryAttributionEvents() {
  return MEMORY;
}

export function memoryReceiptLog() {
  return RECEIPTS;
}

export function resetMemoryAttribution() {
  MEMORY.length = 0;
  RECEIPTS.length = 0;
}

function supabaseCreds(env) {
  const url = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_KEY || "");
  if (!url || !key) return null;
  return { url, key };
}

async function ensureAttributionSchema(sql) {
  if (sql && sql.storage === "supabase") return true;
  await sql`
    CREATE TABLE IF NOT EXISTS public.partner_attribution_events (
      at timestamptz NOT NULL DEFAULT now(),
      referrer text,
      endpoint text NOT NULL,
      rail text,
      amount_usd numeric,
      tx_hash_or_key_id text,
      receipt_id text,
      payer_wallet text,
      marker text,
      payer_class text,
      network text,
      destination text
    )`;
  await sql`ALTER TABLE public.partner_attribution_events
    ADD COLUMN IF NOT EXISTS payer_wallet text,
    ADD COLUMN IF NOT EXISTS marker text,
    ADD COLUMN IF NOT EXISTS payer_class text,
    ADD COLUMN IF NOT EXISTS network text,
    ADD COLUMN IF NOT EXISTS destination text`;
  await sql`CREATE INDEX IF NOT EXISTS partner_attribution_referrer_at_idx
    ON public.partner_attribution_events (referrer, at)`;
  await sql`
    CREATE TABLE IF NOT EXISTS public.paid_receipt_log (
      at timestamptz NOT NULL DEFAULT now(),
      receipt_id text NOT NULL,
      endpoint text NOT NULL,
      referrer text,
      rail text,
      amount_usd numeric,
      tx_hash text,
      kid text
    )`;
}

function monthBounds(month) {
  const m = String(month || "");
  if (!/^\d{4}-\d{2}$/.test(m)) return null;
  const start = new Date(m + "-01T00:00:00.000Z");
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { start: start.toISOString(), end: end.toISOString() };
}

async function posthogCapture(env, fetchImpl, event, props) {
  const key = String(env.POSTHOG_X402_KEY || env.POSTHOG_KEY || "");
  if (!key) return;
  const host = String(env.POSTHOG_HOST || "https://eu.i.posthog.com").replace(/\/$/, "");
  try {
    await fetchImpl(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        event,
        distinct_id: props.referrer || "unattributed",
        timestamp: props.timestamp_utc || new Date().toISOString(),
        properties: { ...props, $lib: "sipiteno-attribution" },
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch { /* metrics are best-effort */ }
}

async function supabaseInsert(env, fetchImpl, table, row) {
  const creds = supabaseCreds(env);
  if (!creds) return;
  try {
    await fetchImpl(`${creds.url}/rest/v1/${table}`, {
      method: "POST",
      headers: {
        apikey: creds.key,
        Authorization: "Bearer " + creds.key,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(1500),
    });
  } catch { /* best-effort */ }
}

export async function logAttribution(event, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  const row = {
    referrer: event.referrer || null,
    endpoint: event.endpoint || "",
    rail: event.rail || null,
    amount_usd: event.amount_usd == null ? null : Number(event.amount_usd),
    tx_hash_or_key_id: event.tx_hash_or_key_id || null,
    timestamp_utc: event.timestamp_utc || new Date().toISOString(),
    receipt_id: event.receipt_id || null,
    payer_wallet: event.payer_wallet ? String(event.payer_wallet).toLowerCase() : null,
    marker: event.marker || event.referrer || null,
    payer_class: event.payer_class || classifyPayer(event.payer_wallet),
    network: event.network || null,
    destination: event.destination ? String(event.destination).toLowerCase() : null,
  };
  MEMORY.push(row);
  await posthogCapture(env, fetchImpl, "x402_paid_call_attributed", {
    referrer: row.referrer,
    endpoint: row.endpoint,
    rail: row.rail,
    amount_usd: row.amount_usd,
    tx_hash_or_key_id: row.tx_hash_or_key_id,
    timestamp_utc: row.timestamp_utc,
    payer_wallet: row.payer_wallet,
    marker: row.marker,
    payer_class: row.payer_class,
    network: row.network,
    destination: row.destination,
  });
  const sql = getSql(env);
  if (sql) {
    const insert = (async () => {
      await ensureAttributionSchema(sql);
      await sql`INSERT INTO public.partner_attribution_events
        (referrer, endpoint, rail, amount_usd, tx_hash_or_key_id, receipt_id,
         payer_wallet, marker, payer_class, network, destination)
        VALUES (${row.referrer}, ${row.endpoint}, ${row.rail}, ${row.amount_usd},
                ${row.tx_hash_or_key_id}, ${row.receipt_id},
                ${row.payer_wallet}, ${row.marker}, ${row.payer_class},
                ${row.network}, ${row.destination})`;
    })();
    await raceTimeout(insert.catch(() => {}), 1500);
  }
  await supabaseInsert(env, fetchImpl, "partner_attribution_events", {
    referrer: row.referrer,
    endpoint: row.endpoint,
    rail: row.rail,
    amount_usd: row.amount_usd,
    tx_hash_or_key_id: row.tx_hash_or_key_id,
    receipt_id: row.receipt_id,
    timestamp_utc: row.timestamp_utc,
    payer_wallet: row.payer_wallet,
    marker: row.marker,
    payer_class: row.payer_class,
    network: row.network,
    destination: row.destination,
  });
}

export async function logReceipt(receipt, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!receipt || !receipt.receipt_id) return;
  const row = {
    receipt_id: receipt.receipt_id,
    endpoint: receipt.endpoint,
    referrer: receipt.referrer || null,
    rail: receipt.rail || null,
    amount_usd: receipt.amount_usd == null ? null : Number(receipt.amount_usd),
    tx_hash: receipt.tx_hash || null,
    kid: receipt.kid || null,
    issued_at: receipt.issued_at || new Date().toISOString(),
  };
  RECEIPTS.push(row);
  const sql = getSql(env);
  if (sql) {
    const insert = (async () => {
      await ensureAttributionSchema(sql);
      await sql`INSERT INTO public.paid_receipt_log
        (receipt_id, endpoint, referrer, rail, amount_usd, tx_hash, kid)
        VALUES (${row.receipt_id}, ${row.endpoint}, ${row.referrer}, ${row.rail},
                ${row.amount_usd}, ${row.tx_hash}, ${row.kid})`;
    })();
    await raceTimeout(insert.catch(() => {}), 1500);
  }
  await supabaseInsert(env, fetchImpl, "paid_receipt_log", {
    receipt_id: row.receipt_id,
    endpoint: row.endpoint,
    referrer: row.referrer,
    rail: row.rail,
    amount_usd: row.amount_usd,
    tx_hash: row.tx_hash,
    kid: row.kid,
  });
}

function summarizeRows(partner, rows) {
  const paid = rows.filter((r) => r.referrer === partner);
  const gross = paid.reduce((sum, r) => sum + (Number(r.amount_usd) || 0), 0);
  const pct = revSharePct(partner);
  return {
    partner,
    verified_paid_calls: paid.length,
    gross_usd: Number(gross.toFixed(6)),
    rev_share_pct: pct,
    payout_usd: Number((gross * pct / 100).toFixed(6)),
  };
}

export async function partnerSummary({ partner, month, env = process.env, fetch: fetchImpl = fetch } = {}) {
  const bounds = monthBounds(month);
  if (!partner || !bounds) return { ok: false, error: "invalid_query" };
  const sql = getSql(env);
  if (sql) {
    try {
      await ensureAttributionSchema(sql);
      const rows = await sql`
        SELECT referrer, amount_usd FROM public.partner_attribution_events
        WHERE referrer = ${partner} AND at >= ${bounds.start} AND at < ${bounds.end}`;
      return { ok: true, storage: "postgres", month, ...summarizeRows(partner, rows) };
    } catch {
      /* fall through */
    }
  }
  const creds = supabaseCreds(env);
  if (creds) {
    try {
      const url = `${creds.url}/rest/v1/partner_attribution_events?referrer=eq.${encodeURIComponent(partner)}&timestamp_utc=gte.${encodeURIComponent(bounds.start)}&timestamp_utc=lt.${encodeURIComponent(bounds.end)}&select=referrer,amount_usd`;
      const r = await fetchImpl(url, {
        headers: { apikey: creds.key, Authorization: "Bearer " + creds.key },
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const rows = await r.json();
        return { ok: true, storage: "supabase", month, ...summarizeRows(partner, Array.isArray(rows) ? rows : []) };
      }
    } catch { /* fall through */ }
  }
  const rows = MEMORY.filter((r) => r.timestamp_utc >= bounds.start && r.timestamp_utc < bounds.end);
  return {
    ok: true,
    storage: sql || creds ? "memory_fallback" : "memory",
    month,
    ...summarizeRows(partner, rows),
    note: sql || creds ? undefined : "No durable store configured; totals cover this process only.",
  };
}

export function partnerTokenOk(req, partner, env = process.env) {
  let tokens = {};
  try {
    tokens = JSON.parse(String(env.PARTNER_REPORT_TOKENS || "") || "{}");
  } catch {
    return false;
  }
  const expected = tokens && typeof tokens === "object" ? String(tokens[partner] || "") : "";
  if (!expected) return false;
  const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  return Boolean(bearer) && bearer === expected;
}
