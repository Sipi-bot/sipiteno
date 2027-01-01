#!/usr/bin/env node
// Seller Watch / Visibility Watch weekly digest delivery.
// Promise being kept (see /audit copy): subscribers get a weekly summary of
// their endpoints' agent traffic "even at zero". With no active subscribers
// this exits 0 and sends nothing, so the job is safe to run on a schedule
// from the day the first subscription lands.
//
// Env:
//   STRIPE_SECRET_KEY   required (live key)
//   RESEND_API_KEY      required (sipiteno.com sending domain)
//   SOS_DB_KEY          optional; when set, /api/x402/_stats is fetched for
//                       the platform section. Without it the digest says so
//                       honestly instead of faking numbers.
//   WATCH_DIGEST_FROM   optional sender override
//                       (default "Sipi Seller Watch <sales@sipiteno.com>")
//
// Usage: STRIPE_SECRET_KEY=... RESEND_API_KEY=... node scripts/watch-weekly-digest.mjs [--dry]
// Never prints secrets or full payer emails (masked).

const SLUGS = [
  { name: "Seller Watch", slug: "9B6cN47kT18YfQW9I40x226" },
  { name: "Seller Watch Marketplace", slug: "cNi00idJh6ti6gm9I40x227" },
  { name: "Visibility Watch", slug: "5kQ4gy6gPcRGfQW8E00x225" },
];
const STRIPE = "https://api.stripe.com/v1";
const MASK = (e) => (e ? e[0] + "***" + e.slice(e.indexOf("@")) : "(no email)");

function maskError(e) {
  return e instanceof Error ? e.message : String(e);
}

async function stripeGet(path, params, key) {
  const q = new URLSearchParams(params || {});
  const r = await fetch(STRIPE + path + (q.toString() ? "?" + q : ""), {
    headers: { Authorization: "Bearer " + key },
  });
  const j = await r.json();
  if (!r.ok) throw new Error("stripe " + path + " " + (j.error ? j.error.message : r.status));
  return j;
}

async function watchPrices(key) {
  // Map each offer slug -> recurring price id, from active payment links.
  const out = {};
  let after = null;
  for (let i = 0; i < 6; i++) {
    const params = { limit: "100", active: "true", "expand[]": ["data.line_items"] };
    if (after) params.starting_after = after;
    const page = await stripeGet("/payment_links", params, key);
    for (const l of page.data || []) {
      const url = l.url || "";
      for (const s of SLUGS) {
        if (url.endsWith(s.slug)) {
          const li = (l.line_items || {}).data || [];
          if (li[0] && li[0].price && li[0].price.id) out[s.name] = li[0].price.id;
        }
      }
    }
    if (!page.has_more) break;
    after = page.data[page.data.length - 1].id;
  }
  return out;
}

async function subscribers(key, priceById) {
  const subs = await stripeGet(
    "/subscriptions",
    { status: "active", limit: "100", "expand[]": ["data.customer"] },
    key
  );
  const rows = [];
  for (const s of subs.data || []) {
    for (const item of (s.items || {}).data || []) {
      const pid = item.price && item.price.id;
      const name = priceById[pid];
      if (!name) continue;
      const c = s.customer || {};
      rows.push({ name, email: c.email || null, id: s.id });
      break;
    }
  }
  return rows;
}

async function platformStats(dbKey) {
  if (!dbKey) return null;
  try {
    const r = await fetch("https://sipiteno.com/api/x402/_stats", {
      headers: { Authorization: "Bearer " + dbKey },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function digestHtml(subs, stats) {
  const rows = subs
    .map(
      (s) =>
        "<tr><td style=\"padding:6px 10px\">" + esc(s.name) + "</td>" +
        "<td style=\"padding:6px 10px\">" + esc(MASK(s.email)) + "</td></tr>"
    )
    .join("");
  const statsBlock = stats
    ? "<p>Platform stats (7d): " + esc(JSON.stringify(stats).slice(0, 600)) + "</p>"
    : "<p>Platform stats: not attached this run (SOS_DB_KEY not set). No numbers invented.</p>";
  return (
    '<div style="font-family:Arial,sans-serif;background:#0f172a;padding:24px">' +
    '<div style="max-width:560px;margin:0 auto;background:#1e293b;border-radius:12px;padding:24px;color:#e2e8f0">' +
    "<h2 style=\"color:#f8fafc;margin:0 0 12px\">Seller Watch weekly summary</h2>" +
    "<p>Active watch subscriptions this week: " + subs.length + ".</p>" +
    (rows ? '<table style="border-collapse:collapse">' + rows + "</table>" : "<p>No active watch subscriptions yet.</p>") +
    statsBlock +
    '<p style="color:#94a3b8;font-size:.85rem">You receive this because you hold an active Seller Watch or Visibility Watch subscription. Reply to reach a human.</p>' +
    "</div></div>"
  );
}

async function sendDigest(subs, stats, apiKey, dry) {
  const from = process.env.WATCH_DIGEST_FROM || "Sipi Seller Watch <sales@sipiteno.com>";
  const payload = {
    from,
    // One recipient per email (owner rule): each subscriber gets their own copy.
    to: subs.map((s) => s.email).filter(Boolean),
    bcc: "sales@sipiteno.com",
    subject: "Your Seller Watch weekly summary",
    html: digestHtml(subs, stats),
  };
  if (dry || payload.to.length === 0) {
    console.log("dry/no-recipients: would send to", payload.to.length, "subscriber(s)");
    return { sent: false };
  }
  // One email per recipient, sent as separate messages.
  let sent = 0;
  for (const to of payload.to) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, to: [to] }),
    });
    if (!r.ok) throw new Error("resend " + r.status + " " + (await r.text()).slice(0, 200));
    sent++;
  }
  return { sent };
}

async function main() {
  const dry = process.argv.includes("--dry");
  const key = process.env.STRIPE_SECRET_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!key) throw new Error("missing STRIPE_SECRET_KEY (env or vault)");
  if (!resendKey) throw new Error("missing RESEND_API_KEY (env or vault)");
  const priceById = await watchPrices(key);
  const missing = SLUGS.filter((s) => !priceById[s.name]).map((s) => s.name);
  if (missing.length) console.log("price not found for:", missing.join(", "), "(link moved? check stripe-links)");
  const subs = await subscribers(key, priceById);
  console.log("active watch subscriptions:", subs.length);
  const stats = await platformStats(process.env.SOS_DB_KEY);
  const res = await sendDigest(subs, stats, resendKey, dry);
  console.log("delivered:", res.sent, "email(s); exit 0");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("watch-weekly-digest failed:", maskError(e));
    process.exit(1);
  }
);
