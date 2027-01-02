// Content-free email relay metadata. Stored in the existing call_log (90-day pruning).
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { getSql, ensureSchema } from "./pg.mjs";

const context = new AsyncLocalStorage();
export const EMAIL_RELAY_ROUTE = "/internal/email-relay";

const DELIVERY = new Set([
  "accepted", "relay_rejected", "relay_unreachable", "daily_limit_reached",
  "cooldown", "backend_not_configured", "email_send_error",
]);
const PAID = new Set([
  "paid", "xrpl-paid", "stripe-mpp-paid", "tempo-paid",
  "card-paid", "prepaid-calls-paid", "prepaid-paid", "partner-paid",
]);

function safeTx(v) {
  if (typeof v !== "string") return null;
  // Payment identifiers only: never copy arbitrary text into the relay log.
  return /^[A-Za-z0-9_.:-]{1,160}$/.test(v) ? v : null;
}

function domainOf(to) {
  const s = String(to ?? "");
  const at = s.lastIndexOf("@");
  const d = at >= 0 ? s.slice(at + 1).toLowerCase() : "";
  if (!d || d.length > 253) return null;
  try {
    const ascii = new URL("http://" + d + "/").hostname.toLowerCase();
    // Reject anything URL parsing could reinterpret (paths, credentials, ports).
    if (/[\/?#@: ]/.test(d)) return null;
    return /^[a-z0-9._-]+$/.test(ascii) ? ascii : null;
  } catch {
    return null;
  }
}

function print(event) {
  try { console.log("[email-relay] " + JSON.stringify(event)); } catch {}
}

export function recordEmailDelivery(to, status) {
  try {
    const event = {
      timestamp: new Date().toISOString(),
      event: "email_send",
      correlation_id: randomUUID(),
      recipient_domain: domainOf(to),
      status: DELIVERY.has(status) ? status : "email_send_error",
      payment_tx: null,
    };
    print(event);
    const ctx = context.getStore();
    if (ctx && !ctx.closed) ctx.events.push(event);
  } catch { /* logging must never affect delivery */ }
}

export function recordEmailPayment(ev = {}, status = 0) {
  try {
    const ctx = context.getStore();
    if (!ctx || ctx.closed || !ctx.events.length) return;
    const billed = ev.billed;
    if (billed === "xrpl-paid" || (status === 200 && PAID.has(billed))) {
      ctx.payment_status = "settled";
      // A subsequent generic record for the same payment may omit the transaction.
      ctx.payment_tx = safeTx(ev.tx_hash) || ctx.payment_tx;
    } else if (billed === "settlement_unverified" || billed === "facilitator_fault") {
      ctx.payment_status = "settlement_unconfirmed";
      ctx.payment_tx = null;
    }
  } catch {}
}

async function persist(events, env, fetchImpl) {
  try {
    const sql = getSql(env || {}, fetchImpl);
    if (!sql) return;
    let timer;
    let expired = false;
    const write = (async () => {
      await ensureSchema(sql);
      for (const e of events) {
        if (expired) return;
        const detail = JSON.stringify({
          correlation_id: e.correlation_id,
          recipient_domain: e.recipient_domain,
          status: e.status,
        });
        await sql`INSERT INTO public.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name)
        VALUES (${EMAIL_RELAY_ROUTE}, ${0}, ${e.event}, ${null}, ${null},
                ${e.payment_tx}, ${null}, ${detail}, ${null}, ${null})`;
      }
    })();
    try {
      await Promise.race([
        write,
        new Promise((_, reject) => { timer = setTimeout(() => { expired = true; reject(new Error("timeout")); }, 1500); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    try { console.error("[email-relay] email_relay_log_failed"); } catch {}
  }
}

export async function withEmailRelayLog(tool, deps, fn) {
  if (!tool || tool.slug !== "email-send") return fn();
  const ctx = { events: [], payment_status: "not_settled", payment_tx: null, closed: false };
  try {
    return await context.run(ctx, fn);
  } finally {
    ctx.closed = true;
    try {
      if (ctx.events.length) {
        const events = [];
        for (const sent of ctx.events) {
          events.push(sent);
          const payment = {
            timestamp: new Date().toISOString(),
            event: "email_settlement",
            correlation_id: sent.correlation_id,
            recipient_domain: sent.recipient_domain,
            status: ctx.payment_status,
            payment_tx: ctx.payment_status === "settled" ? ctx.payment_tx : null,
          };
          print(payment);
          events.push(payment);
        }
        // Bounded so a slow store cannot delay an already completed response indefinitely.
        // If the first write failed, avoid waiting again for the second one.
        await persist(events, (deps && deps.env) || process.env, (deps && deps.fetch) || globalThis.fetch);
      }
    } catch {}
  }
}
