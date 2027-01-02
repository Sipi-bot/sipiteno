// Durable trail (QA r2, P2.5) for XRPL payments that arrived on-chain but were
// REFUSED or whose tool run failed: replay-store unavailability, duplicates,
// failed tool runs (424/502/throw) and on-chain payments refused on redemption
// binding. Every refusal also emits a structured console.error as a
// last-resort trail (tx hash, tool, reason, status - never the private
// redemption secret). Stored via the existing billing store's addAudit; when
// the primary Postgres store fails, KV/Upstash is tried if configured.
// Logging is awaited with a timeout and never blocks a refusal response.
import { getBillingStore, kvCreds, createKvStore } from "./billing-store.mjs";

const LOG_TIMEOUT_MS = 3000;

function withTimeout(run, ms) {
  let timer;
  return Promise.race([
    Promise.resolve().then(run),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("xrpl_log_timeout")), ms); }),
  ]).finally(() => clearTimeout(timer));
}

export async function logXrplRefusal({
  env = process.env,
  deps = {},
  txHash,
  tool = null,
  reason,
  status,
  payer = null,
  deliveredDrops = null,
  nonce = null,
}) {
  const hash = String(txHash || "").trim();
  const record = {
    tx_hash: hash,
    tool: (tool && tool.slug) || null,
    reason: String(reason || "unknown").slice(0, 120),
    status: Number(status) || null,
    payer: payer || null,
    delivered_drops: deliveredDrops == null ? null : String(deliveredDrops),
    nonce_id: nonce && nonce.j ? String(nonce.j) : null,
  };
  // Last-resort trail: structured stderr. NEVER includes the redemption secret.
  try { console.error(JSON.stringify({ event: "xrpl_refusal", ...record })); } catch { /* stderr is best-effort */ }
  const route = JSON.stringify({
    tool: record.tool, reason: record.reason, status: record.status,
    payer: record.payer, delivered_drops: record.delivered_drops, nonce_id: record.nonce_id,
  });
  const fetchImpl = (deps && deps.fetch) || globalThis.fetch;
  const attempt = (store) => withTimeout(
    () => store.addAudit({ key_id: hash, route, remaining: null }),
    LOG_TIMEOUT_MS,
  );
  let logged = false;
  try {
    const store = getBillingStore(env, {
      billingStore: deps && deps.billingStore,
      fetch: fetchImpl,
      postgresFetch: fetchImpl === globalThis.fetch ? undefined : fetchImpl,
    });
    if (store) { await attempt(store); logged = true; }
  } catch { /* fall through to KV */ }
  if (!logged && kvCreds(env)) {
    try { await attempt(createKvStore(env, fetchImpl)); logged = true; } catch { /* KV also down */ }
  }
  return { logged, reference: hash, reason: record.reason, status: record.status };
}
