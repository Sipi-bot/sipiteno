#!/usr/bin/env node
// intel-feed-send.mjs - Friday delivery: pull active subscribers from Stripe,
// assemble issue data from live sources, send via Resend.
// Usage: node scripts/intel-feed-send.mjs [--dry] [--issue N] [--date YYYY-MM-DD]
// Keys from env or vault defaults documented in scripts/vault-read.sh pattern.
import fs from "fs";

const STRIPE_SK = process.env.STRIPE_SK
  ? fs.readFileSync(process.env.STRIPE_SK, "utf8").trim()
  : fs.readFileSync("/tmp/sk.txt", "utf8").trim();
const RESEND_KEY = process.env.RESEND_KEY
  ? fs.readFileSync(process.env.RESEND_KEY, "utf8").trim()
  : fs.readFileSync("/tmp/resend.txt", "utf8").trim();
const PRICE_ID = "price_1Un9wdCwGoUDklRe94nCGggj";
const FROM = "Sipi x402 Intel <sales@sipiteno.com>";
const BCC = "sales@sipiteno.com";
const args = process.argv.slice(2);
const DRY = args.includes("--dry");

// 1) active subscribers
async function subscribers() {
  const out = [];
  let url = `https://api.stripe.com/v1/subscriptions?status=active&price=${PRICE_ID}&limit=100`;
  while (url) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${STRIPE_SK}` } });
    const j = await r.json();
    if (j.error) throw new Error("stripe: " + j.error.message);
    for (const s of j.data || []) {
      const em = s.customer_details?.email || s.customer_email;
      if (em) out.push(em);
    }
    url = j.has_more ? `https://api.stripe.com/v1/subscriptions?status=active&price=${PRICE_ID}&limit=100&starting_after=${j.data.at(-1).id}` : null;
  }
  return [...new Set(out)];
}

// 2) live data pulls
async function dashUsage() {
  const r = await fetch("https://api.x402dash.com/v1/usage", { signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  const t = j.totals || {};
  const days = (j.by_day || []).slice(-7).map(d => `${d.date}: ${d.total}`).join(", ");
  return { total: t.total, ips: t.unique_ips, paid: t.paid_total, days };
}
async function catalogCounts() {
  const sm = await (await fetch("https://sipiteno.com/sitemap.xml", { signal: AbortSignal.timeout(15000) })).text();
  const tools = (sm.match(/x402-tools\//g) || []).length;
  return { tools };
}

// 3) assemble
const [subs, dash, cat] = await Promise.all([subscribers(), dashUsage().catch(() => null), catalogCounts().catch(() => null)]);
const date = (args.find(a => a.startsWith("--date")) || "").split("=")[1] || new Date().toISOString().slice(0, 10);
const issue = args.find(a => a.startsWith("--issue"))?.split("=")[1] || "next";
const body = `x402 Market Intel Feed - issue ${issue}, ${date}

MARKETPLACE USAGE (7d)
- Calls: ${dash?.total ?? "n/a"} from ${dash?.ips ?? "n/a"} unique IPs
- Paid share: ${dash?.paid ?? "n/a"} (free previews dominate; monetization open)
- Daily: ${dash?.days ?? "n/a"}

YOUR CATALOG SNAPSHOT
- Sitemap tool URLs indexed: ${cat?.tools ?? "n/a"}

ONE ACTION THIS WEEK
- Check your discovery files after every deploy; manifests rot silently.
  Free check: https://sipiteno.com/x402-tools/x402-discovery-files/

Manage: reply to this email to pause or cancel ($9/mo, Stripe, anytime).
Sipiteno Ltd - sipiteno.com`;

const html = `<div style="font:15px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#111827;max-width:640px">
<h2 style="margin:.2em 0">x402 Market Intel Feed - issue ${issue}, ${date}</h2>
<h3>Marketplace usage (7d)</h3>
<ul><li>Calls: <b>${dash?.total ?? "n/a"}</b> from <b>${dash?.ips ?? "n/a"}</b> unique IPs</li>
<li>Paid share: <b>${dash?.paid ?? "n/a"}</b> - free previews dominate; monetization open</li>
<li>Daily: ${dash?.days ?? "n/a"}</li></ul>
<h3>Your catalog snapshot</h3><ul><li>Sitemap tool URLs indexed: ${cat?.tools ?? "n/a"}</li></ul>
<h3>One action this week</h3>
<p>Check your discovery files after every deploy; manifests rot silently. Free check: <a href="https://sipiteno.com/x402-tools/x402-discovery-files/">discovery-files</a></p>
<p style="color:#6b7280;font-size:12px">Reply to pause or cancel. $9/mo via Stripe, anytime.<br>Sipiteno Ltd &middot; <a href="https://sipiteno.com">sipiteno.com</a></p></div>`;

if (DRY || subs.length === 0) {
  console.log("subscribers:", subs.length, "(dry=" + DRY + ")");
  console.log("issue preview:", body.slice(0, 400));
  process.exit(0);
}

const r = await fetch("https://api.resend.com/emails", {
  method: "POST",
  headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json", "User-Agent": "sipiteno-intelfeed/1.0" },
  body: JSON.stringify({ from: FROM, bcc: [BCC], to: ["sales@sipiteno.com"], bcc: [BCC, ...subs], subject: `x402 Market Intel - ${date}`, html }),
});
const j = await r.json();
console.log("resend:", r.status, JSON.stringify(j).slice(0, 200), "to", subs.length, "subscribers");
