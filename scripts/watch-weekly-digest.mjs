#!/usr/bin/env node
// Seller Watch / Visibility Watch weekly digest delivery.
// Each subscriber gets their own email with only their own subscription data:
// no other subscribers' emails (masked or not), no subscriber counts, and no
// platform stats.
//
// Safe by default: with no flags this is a DRY RUN and sends nothing.
// Real sends require the explicit --send flag.
// Idempotent: each subscriber is sent at most once per ISO week. Before a send
// the script claims "<subscription id>:<ISO week>" in a local sent ledger
// (WATCH_DIGEST_STATE, default ~/.sipiteno/watch-weekly-digest-sent.json) with
// an exclusive create, so concurrent runs cannot both claim it. A claim is kept
// and released if the send fails, so a rerun can retry that subscriber; the run
// exits non-zero. Resend's Idempotency-Key header is a second guard.
//
// Env:
//   STRIPE_SECRET_KEY   required (read-only use: payment links, subscriptions)
//   RESEND_API_KEY      required
//   WATCH_DIGEST_STATE  optional path of the sent ledger
//   WATCH_DIGEST_FROM   optional sender override
//                       (default "Sipi Seller Watch <sales@sipiteno.com>")
//
// Usage: node scripts/watch-weekly-digest.mjs            (dry run, default)
//        node scripts/watch-weekly-digest.mjs --send     (real sends)
// Never prints secrets or full subscriber emails.

import { pathToFileURL } from "node:url";
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";

const SLUGS = [
  { name: "Seller Watch", slug: "9B6cN47kT18YfQW9I40x226" },
  { name: "Seller Watch Marketplace", slug: "cNi00idJh6ti6gm9I40x227" },
  { name: "Visibility Watch", slug: "5kQ4gy6gPcRGfQW8E00x225" },
];
const STRIPE = "https://api.stripe.com/v1";
const RESEND = "https://api.resend.com";
const AUDIENCE_ID = "20e999c8-10ce-443b-b96a-70761bbdb607";
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function maskEmail(e) {
  return e ? e[0] + "***" + e.slice(e.indexOf("@")) : "(no email)";
}

// Any error text is scrubbed of full email addresses before it is logged.
export function maskError(e) {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(EMAIL_RE, (m) => maskEmail(m));
}

export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return t.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}

async function stripeGet(path, params, key) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (Array.isArray(v)) for (const x of v) q.append(k, x);
    else q.append(k, v);
  }
  const r = await fetch(STRIPE + path + (q.toString() ? "?" + q : ""), {
    headers: { Authorization: "Bearer " + key },
  });
  const j = await r.json();
  if (!r.ok) throw new Error("stripe " + path + " " + (j.error ? j.error.message : r.status));
  return j;
}

// Returns price id -> offer name.
export async function watchPrices(key) {
  const out = {};
  let after = null;
  for (let i = 0; i < 20; i++) {
    const params = { limit: "100", active: "true", "expand[]": ["data.line_items"] };
    if (after) params.starting_after = after;
    const page = await stripeGet("/payment_links", params, key);
    for (const l of page.data || []) {
      const url = l.url || "";
      for (const s of SLUGS) {
        if (url.endsWith(s.slug)) {
          const li = (l.line_items || {}).data || [];
          if (li[0] && li[0].price && li[0].price.id) out[li[0].price.id] = s.name;
        }
      }
    }
    if (!page.has_more || !(page.data || []).length) break;
    after = page.data[page.data.length - 1].id;
  }
  return out;
}

// One row per subscriber email (a customer with several watch subscriptions
// gets one digest). Pages through all active subscriptions.
export async function subscribers(key, nameByPriceId) {
  const rows = [];
  const seen = new Set();
  let after = null;
  for (let i = 0; i < 100; i++) {
    const params = { status: "active", limit: "100", "expand[]": ["data.customer"] };
    if (after) params.starting_after = after;
    const subs = await stripeGet("/subscriptions", params, key);
    for (const s of subs.data || []) {
      for (const item of (s.items || {}).data || []) {
        const pid = item.price && item.price.id;
        const name = pid && nameByPriceId[pid];
        if (!name) continue;
        const c = s.customer || {};
        const email = c.email || null;
        const dedupe = email ? email.toLowerCase() : s.id;
        if (!seen.has(dedupe)) {
          seen.add(dedupe);
          rows.push({ name, email, id: s.id });
        }
        break;
      }
    }
    if (!subs.has_more || !(subs.data || []).length) break;
    after = subs.data[subs.data.length - 1].id;
  }
  return rows;
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

// The digest for ONE subscriber: only that subscriber's own plan.
export function unsubscribeUrl(sub) {
  return "https://sipiteno.com/api/unsubscribe?email=" + encodeURIComponent(sub.email || "") +
    "&audience=" + (process.env.RESEND_SIPITENO_AUDIENCE_ID || AUDIENCE_ID) + "&from=Sipiteno";
}

export function digestHtml(sub, week) {
  return (
    '<div style="font-family:Arial,sans-serif;background:#0f172a;padding:24px">' +
    '<div style="max-width:560px;margin:0 auto;background:#1e293b;border-radius:12px;padding:24px;color:#e2e8f0">' +
    "<h2 style=\"color:#f8fafc;margin:0 0 12px\">Your " + esc(sub.name) + " weekly summary</h2>" +
    "<p>Week " + esc(week) + ": your " + esc(sub.name) + " subscription is active.</p>" +
    "<p>Questions about your subscription? Reply to this email to reach a human.</p>" +
    '<p style="color:#94a3b8;font-size:.85rem">You receive this because you hold an active ' + esc(sub.name) + ' subscription. <a href="' + esc(unsubscribeUrl(sub)) + '" style="color:#94a3b8">Unsubscribe</a>.</p>' +
    "</div></div>"
  );
}

async function resend(path, apiKey, body, extraHeaders) {
  return fetch(RESEND + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", ...(extraHeaders || {}) },
    body: JSON.stringify(body),
  });
}

export function ledgerPath(env = process.env) {
  return env.WATCH_DIGEST_STATE || join(homedir(), ".sipiteno", "watch-weekly-digest-sent.json");
}

// Claim subscriber+week in the local ledger. Returns "claimed", "already" or "error".
export function claimSend(sub, week, path) {
  const id = createHash("sha256").update(sub.id + ":" + week).digest("hex");
  try {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    writeFileSync(join(path, id), new Date().toISOString(), { flag: "wx", mode: 0o600 });
    return "claimed";
  } catch (e) {
    if (e && e.code === "EEXIST") return "already";
    return "error";
  }
}

export function releaseClaim(sub, week, path) {
  const id = createHash("sha256").update(sub.id + ":" + week).digest("hex");
  try {
    unlinkSync(join(path, id));
  } catch (e) {
    if (!e || e.code !== "ENOENT") throw e;
  }
}

// The existing unsubscribe route stores every opt-out in the Resend audience,
// creating an unsubscribed contact when the subscriber was not there yet.
async function isUnsubscribed(sub, apiKey) {
  const audience = process.env.RESEND_SIPITENO_AUDIENCE_ID || AUDIENCE_ID;
  const r = await fetch(RESEND + "/audiences/" + encodeURIComponent(audience) + "/contacts/" + encodeURIComponent(sub.email), {
    method: "GET",
    headers: { Authorization: "Bearer " + apiKey },
  });
  // A 404 means not opted out, because /api/unsubscribe creates a contact for every opt-out.
  if (r.status === 404) return false;
  if (!r.ok) throw new Error("resend unsubscribe check " + r.status);
  const c = await r.json();
  return !!(c && c.unsubscribed === true);
}

export async function sendDigest(subs, apiKey, opts) {
  const { send, week, ledger = ledgerPath(), log = console.log } = opts;
  const from = process.env.WATCH_DIGEST_FROM || "Sipi Seller Watch <sales@sipiteno.com>";
  const recipients = subs.filter((s) => s.email);
  if (!send) {
    log("dry run: would send", recipients.length, "email(s) for", week, "(pass --send to send)");
    return { sent: 0, skipped: 0, failed: 0, dryRun: true };
  }
  let sent = 0, skipped = 0, failed = 0;
  for (const sub of recipients) {
    try {
      if (await isUnsubscribed(sub, apiKey)) { skipped++; continue; }
    } catch (e) {
      failed++;
      log("send failed for", maskEmail(sub.email), maskError(e));
      continue;
    }
    let claim;
    try {
      claim = claimSend(sub, week, ledger);
    } catch (e) {
      claim = "error";
    }
    if (claim === "already") { skipped++; continue; }
    if (claim !== "claimed") { failed++; log("ledger claim failed for", maskEmail(sub.email), "- not sent"); continue; }
    try {
      const r = await resend("/emails", apiKey, {
        from,
        to: [sub.email],
        bcc: "sales@sipiteno.com",
        subject: "Your " + sub.name + " weekly summary",
        html: digestHtml(sub, week),
      }, { "Idempotency-Key": "watch-digest/" + sub.id + "/" + week });
      if (!r.ok) {
        failed++;
        releaseClaim(sub, week, ledger);
        log("send failed for", maskEmail(sub.email), "status", r.status);
        continue;
      }
      sent++;
    } catch (e) {
      failed++;
      try { releaseClaim(sub, week, ledger); } catch (releaseErr) { log("ledger release failed for", maskEmail(sub.email), maskError(releaseErr)); }
      log("send failed for", maskEmail(sub.email), maskError(e));
    }
  }
  return { sent, skipped, failed, dryRun: false };
}

export function parseMode(argv) {
  // Dry-run flags win over --send, so an ambiguous command never sends.
  const dry = argv.includes("--dry") || argv.includes("--dry-run");
  return { send: argv.includes("--send") && !dry };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const { send } = parseMode(argv);
  const key = env.STRIPE_SECRET_KEY;
  const resendKey = env.RESEND_API_KEY;
  if (!key) throw new Error("missing STRIPE_SECRET_KEY (env or vault)");
  if (!resendKey) throw new Error("missing RESEND_API_KEY (env or vault)");
  const nameByPriceId = await watchPrices(key);
  const found = new Set(Object.values(nameByPriceId));
  const missing = SLUGS.filter((s) => !found.has(s.name)).map((s) => s.name);
  if (missing.length) console.log("price not found for:", missing.join(", "), "(link moved? check stripe-links)");
  const subs = await subscribers(key, nameByPriceId);
  console.log("active watch subscriptions:", subs.length);
  const week = isoWeek();
  const res = await sendDigest(subs, resendKey, { send, week, ledger: ledgerPath(env) });
  if (res.dryRun) console.log("dry run complete; sent: 0; exit 0");
  else console.log("sent:", res.sent, "already sent this week:", res.skipped, "failed:", res.failed);
  return res.failed ? 1 : 0;
}

const isDirect = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error("watch-weekly-digest failed:", maskError(e));
      process.exit(1);
    }
  );
}
