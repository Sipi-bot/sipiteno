// Contact form endpoint — sends submissions to sales@sipiteno.com via Resend.
// Requires RESEND_API_KEY in the Vercel project env (Production).
// Falls back to 503 when unconfigured so the client can show an honest
// error + mailto fallback instead of a fake success state.

const MAX_LEN = {
  fullName: 200, companyName: 200, email: 320, phone: 50, country: 100,
  service: 100, hearAboutUs: 100, message: 2000,
  niche: 200, city: 200,
  trade: 100, metro: 200, plan: 100, setters: 50,
  utm_source: 200, utm_medium: 200, utm_campaign: 200, utm_content: 200, utm_term: 200,
  landing_path: 200,
};


// Sent to anyone who requests the expansion playbook from the pSEO fleet forms.
// Content is the same market-entry material as the Sipiteno email sequence; every
// claim here is drawn from sipiteno.com's own published positioning. Since
// 2026-11-03 the promised artifact is real: /playbook.pdf, generated from the
// site's own 28 location scorecards (scripts/gen_playbook_pdf.py). The email
// leads with the download link and keeps the essay as the belief-builder.
const PLAYBOOK_HTML = `<div style="font-family:Inter,Arial,sans-serif;background:#0f172a;padding:24px 12px">
<div style="max-width:560px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:26px">
<h2 style="color:#f8fafc;font-size:1.25rem;margin:0 0 14px">Your Expansion Playbook is ready</h2>
<div style="text-align:center;margin:0 0 18px">
<a href="https://sipiteno.com/playbook.pdf" style="display:inline-block;background:linear-gradient(135deg,#00d4aa,#2deec0);color:#04130e;padding:14px 32px;border-radius:12px;font-weight:700;text-decoration:none;font-size:1rem">Download the Playbook (PDF, 14 pages)</a>
<p style="color:#94a3b8;font-size:0.8rem;margin:10px 0 0">All 28 country scorecards, the 3-Door Expansion System, and the engagement ladder.</p>
</div>
<p style="color:#cbd5e1;line-height:1.7;font-size:15px;margin:0 0 14px">Thanks for asking. Before you open it, here are the notes I'd want you to have before you pick a market — the same material I'd open a paid engagement with.</p>
<p style="color:#cbd5e1;line-height:1.7;font-size:15px;margin:0 0 14px">The usual pattern: a company researches, picks a country, translates the site, hires a local contractor, and waits. Three months later there's no pipeline and the conclusion is "that market isn't ready". The market was ready. The introduction was missing.</p>
<p style="color:#cbd5e1;line-height:1.7;font-size:15px;margin:0 0 14px">Across Central &amp; Eastern Europe, the Caucasus and Central Asia, very little moves through cold outreach. Deals move through someone who already holds the relationship and will lend it to you. That's the actual distribution channel, and it's invisible from a spreadsheet in another country.</p>
<h3 style="color:#f8fafc;font-size:1rem;margin:22px 0 10px">Three assumptions that don't travel</h3>
<ul style="padding-left:20px;margin:0 0 16px">
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px"><strong style="color:#f8fafc">"Good product, market finds it."</strong> Inbound assumes a search-and-review culture. Where buyers ask a peer instead, being findable buys little.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px"><strong style="color:#f8fafc">"We'll localise later."</strong> Localisation isn't translation. It's an invoice their finance team accepts, contract terms their lawyer has seen, and a support hour overlapping their day. Any one missing stalls a signed intent.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px"><strong style="color:#f8fafc">"One regional hire covers it."</strong> These are 28 distinct regulatory and relationship environments, not one region.</li>
</ul>
<h3 style="color:#f8fafc;font-size:1rem;margin:22px 0 10px">The order that works</h3>
<ol style="padding-left:20px;margin:0 0 16px">
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px">Pick on evidence — regulatory friction, payment rails, language load, and whether you have any warm path in at all.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px">Get one warm introduction before you build anything. One real buyer conversation rewrites more assumptions than a quarter of desk research.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px">Fix invoicing and contracting next. Unglamorous, and the most common place a nearly-closed deal dies.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px">Only then localise the funnel — now you know which objections to answer.</li>
<li style="color:#cbd5e1;line-height:1.65;margin-bottom:9px;font-size:15px">Hire in-market last, once you know what the role actually does.</li>
</ol>
<p style="color:#cbd5e1;line-height:1.7;font-size:15px;margin:0 0 14px">If you tell me the country and what you sell, I'll reply with a straight answer on whether it's a good first move. Just reply to this email — it reaches me.</p>
<hr style="border:0;border-top:1px solid #334155;margin:22px 0 14px">
<p style="color:#94a3b8;font-size:0.8rem;line-height:1.6;margin:0">Maryan &middot; Sipiteno &middot; <a href="https://sipiteno.com" style="color:#38bdf8;text-decoration:none">sipiteno.com</a><br>
Business development and AI consulting for expansion across 28 emerging markets. You're getting this because you requested the Expansion Playbook at sipiteno.com. If you'd rather not hear from us again, <a href="https://sipiteno.com/api/unsubscribe?email={{EMAIL}}&amp;audience=20e999c8-10ce-443b-b96a-70761bbdb607&amp;from=Sipiteno" style="color:#38bdf8">unsubscribe in one click</a>.</p>
</div></div>`;

const CHECKLIST_HTML = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#151a21;line-height:1.65">
<h2>Shopify script-tag checklist: what stops on 1 March 2027</h2>
<p>Shopify stops injecting script tags into storefronts on 1 March 2027. The 10-minute check:</p>
<ol>
<li>Open homepage source. Find asyncLoad. List every script domain.</li>
<li>Open one product page source. Repeat. Mark scripts that appear only there.</li>
<li>Shopify admin: Online Store, Themes, Customize, App embeds. Mark each app: embed on, embed off, no embed found, unknown.</li>
<li>Classify each script: visible feature to app embed, analytics only to web pixel, theme code, vendor action, remove, unknown.</li>
<li>Check duplicate risk: old script plus replacement can double-count or render twice.</li>
<li>On a phone, open your best seller. Price, shipping, delivery, returns, sticky add to cart, express wallets, guest checkout, full total timing.</li>
<li>Rank fixes by revenue risk and effort. Unknown owner is a finding, not a clean result.</li>
</ol>
<p><strong>Vendor message:</strong> Hi, Shopify stops injecting script tags into storefronts on 1 March 2027. Our store still loads your feature by script tag. Is your app embed or web pixel replacement live, and what exact switch must we enable in our published theme? Please confirm when the old script tag will be deleted after the replacement is active.</p>
<p>Limits: public pages only. Presence in asyncLoad does not prove breakage. An empty result is not proof that nothing remains.</p>
<p>Want it done for your store? $19 Shopify Script-Tag and Checkout Mini-Audit, first 5 stores, refund if no material store-specific finding, credited toward the $149 Merchant Launch Check within 14 days. Price before any tax that may apply.<br>
<a href="https://buy.stripe.com/dRm8wOeNl4la7kqdYk0x22m">Get the $19 mini-audit</a></p>
<hr><p style="color:#5b6472;font-size:0.85rem">Maryan, Sipiteno, <a href="https://sipiteno.com/shopify-script-tag-checklist">sipiteno.com/shopify-script-tag-checklist</a>. You are getting this because you requested the checklist. Marketing reminders only if you ticked the optional box. <a href="https://sipiteno.com/api/unsubscribe?email={{EMAIL}}&amp;audience=20e999c8-10ce-443b-b96a-70761bbdb607&amp;from=Sipiteno">Unsubscribe in one click</a>.</p>
</div>`;

// Checklist lead form (/x402-api-check and the other 12-point checklist forms).
const CHECKLIST_SERVICE = "lead-magnet-checklist-12pt";
// Per-IP rate limit for checklist submissions only (in-memory, per instance;
// same accepted tradeoff as api/_lib/preview-rate-limit.mjs).
const LEAD_WINDOW_MS = 10 * 60 * 1000;
const LEAD_CAP = 5;
const LEAD_HITS = new Map();

function clientIp(req) {
  const h = (req && req.headers) || {};
  return String(h["x-vercel-forwarded-for"] || h["x-real-ip"] || h["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
}

function leadRateLimited(req) {
  const ip = clientIp(req);
  const now = Date.now();
  if (LEAD_HITS.size > 5000) {
    for (const [k, v] of LEAD_HITS) if (v.every((t) => now - t >= LEAD_WINDOW_MS)) LEAD_HITS.delete(k);
  }
  const arr = (LEAD_HITS.get(ip) || []).filter((t) => now - t < LEAD_WINDOW_MS);
  arr.push(now);
  LEAD_HITS.set(ip, arr);
  return arr.length > LEAD_CAP;
}

function _resetLeadRateLimit() { LEAD_HITS.clear(); }
// Exposed for tests without a named ESM export (api/ is CommonJS-scoped).
handler._resetLeadRateLimit = _resetLeadRateLimit;

// Never write a full email address to logs.
function redactEmails(s) {
  return String(s ?? "").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    res.status(503).json({ error: "Contact service not configured" });
    return;
  }

  let body = req.body;
  // Plain HTML form POST (no JavaScript): the browser sends urlencoded fields.
  const isFormPost = /application\/x-www-form-urlencoded/i.test(String((req.headers && req.headers["content-type"]) || ""));
  if (typeof body === "string") {
    if (isFormPost) {
      body = Object.fromEntries(new URLSearchParams(body));
    } else {
      try { body = JSON.parse(body); } catch {
        try { body = Object.fromEntries(new URLSearchParams(body)); } catch { body = null; }
      }
    }
  }
  if (isFormPost && body && typeof body === "object" && body.service === CHECKLIST_SERVICE) {
    // Map the visible form fields onto the contact payload. The visitor URL is
    // kept out of the message.
    body = {
      ...body,
      fullName: body.fullName || "Checklist request",
      companyName: body.companyName || String(body.site_url || "").trim() || "(checklist)",
      message: body.message || "LEAD MAGNET: 12-point Agent-Ready checklist request. Automated nurture is off.",
      marketing_consent: body.marketing_consent === "yes" || body.marketing_consent === "on" || body.marketing_consent === "true",
    };
  }
  if (!body || typeof body !== "object") {
    res.status(400).json({ error: "Invalid payload" });
    return;
  }

  // Honeypot: bots fill it, humans never see it. Pretend success.
  if (typeof body.honeypot === "string" && body.honeypot.trim() !== "") {
    if (isFormPost) {
      res.status(200).setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<!doctype html><meta charset=utf-8><title>Thanks</title><p>Thanks.</p>");
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  const isChecklistLead = String(body.service ?? "").trim() === CHECKLIST_SERVICE;
  if (isChecklistLead && leadRateLimited(req)) {
    res.setHeader("Retry-After", String(Math.ceil(LEAD_WINDOW_MS / 1000)));
    res.status(429).json({ error: "Too many requests" });
    return;
  }

  const field = (name) => String(body[name] ?? "").trim().slice(0, MAX_LEN[name]);
  const fullName = field("fullName");
  const email = field("email");
  const message = field("message");
  if (!fullName || !message || message.length < 10 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }
  const companyName = field("companyName");
  const phone = field("phone");
  const country = field("country");
  const service = field("service");
  const hearAboutUs = field("hearAboutUs");
  const niche = field("niche");
  const city = field("city");
  const plan = field("plan");
  const utm_source = field("utm_source");
  const utm_medium = field("utm_medium");
  const utm_campaign = field("utm_campaign");
  const utm_content = field("utm_content");
  const utm_term = field("utm_term");
  const landing_path = field("landing_path");
  // Research-list 10-row sample requests: internal sales@ notification only.
  // Never send the playbook and never add the requester to the Resend audience
  // ("I will not add you to a mailing list").
  const isSample = /research list|10-row sample|dial sheet/i.test(String(service || ""))
    || /10 free sample rows/i.test(String(message || ""));

  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const row = (label, value) => (value ? `<tr><td style="padding:4px 12px 4px 0;color:#666;">${label}</td><td style="padding:4px 0;">${esc(value)}</td></tr>` : "");

  const html = `
    <h2 style="margin:0 0 12px;">New contact form submission — sipiteno.com</h2>
    <table style="font-size:14px;border-collapse:collapse;">
      ${row("Name", fullName)}
      ${row("Company", companyName)}
      ${row("Email", email)}
      ${row("Phone", phone)}
      ${row("Country", country)}
      ${row("Service", service)}
      ${row("Plan", plan)}
      ${row("Niche", niche)}
      ${row("City", city)}
      ${row("How did you hear about us?", hearAboutUs)}
      ${row("utm_source", utm_source)}
      ${row("utm_medium", utm_medium)}
      ${row("utm_campaign", utm_campaign)}
      ${row("utm_content", utm_content)}
      ${row("utm_term", utm_term)}
      ${row("landing_path", landing_path)}
    </table>
    <h3 style="margin:16px 0 8px;">Message</h3>
    <p style="white-space:pre-wrap;font-size:14px;">${esc(message)}</p>`;

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CONTACT_FROM || "Sipiteno Website <leads@gitdealflow.com>",
        to: [isSample ? "sales@sipiteno.com" : (process.env.CONTACT_TO || "sales@sipiteno.com")],
        reply_to: email,
        subject: `${isSample ? "[sipiteno.com sample]" : "[sipiteno.com]"} ${fullName}${companyName ? ` (${companyName})` : ""}${service ? ` — ${service}` : ""}`,
        html,
      }),
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      console.error("Resend error", resp.status, redactEmails(detail).slice(0, 500));
      res.status(502).json({ error: "Email delivery failed" });
      return;
    }

    // The pSEO fleet's "Free Expansion Playbook" form posts here from 633 pages and
    // then tells the visitor "Check your inbox — the playbook is on its way." Until
    // now nothing was ever sent TO the visitor: the only mail was this internal
    // notification to sales@. Send the requester something real, immediately.
    // NOTE: sipiteno.com is not a verified Resend sending domain (only the other 8
    // portfolio domains are), which is why this goes out from the already-verified
    // leads@gitdealflow.com address the site's own notification mail uses.
    // 2026-11-03 (Expert Secrets audit): the playbook now actually exists — a real
    // PDF generated from the site's own published location scorecards at
    // /playbook.pdf — so the email links the artifact itself instead of only the
    // notes. Every playbook opt-in is also added to the Resend "Sipiteno" audience
    // (best-effort, never blocks the reply) so the list this funnel promises
    // finally starts to exist.
    let requester_sent = false;
    let subscribed = false;
    // Playbook delivery is keyed on the service field only. The free-text message
    // (which can carry a visitor-supplied URL) never triggers a send to the
    // visitor or a mailing-list add, and checklist requests never do either.
    if (!isSample && !isChecklistLead && /playbook/i.test(String(service || ""))) {
      try {
        const r2 = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.CONTACT_FROM || "Sipiteno <leads@gitdealflow.com>",
            to: [email],
            reply_to: "sales@sipiteno.com",
            subject: "Your Expansion Playbook (and why entries stall in month three)",
            html: PLAYBOOK_HTML.replaceAll("{{EMAIL}}", encodeURIComponent(email)),
          }),
        });
        requester_sent = r2.ok;
        if (!r2.ok) console.error("Playbook send failed", r2.status);
      } catch (e) {
        console.error("Playbook send threw", e.message);
      }
      // Persist the opt-in to the owned list. The visitor explicitly requested
      // the playbook ("Get the Playbook Now" / "Send Me The Playbook"), so this
      // is a direct sign-up, not scraped or third-party data. Audience ID is the
      // Resend "Sipiteno" audience; can be overridden without a redeploy.
      try {
        const audienceId = process.env.RESEND_SIPITENO_AUDIENCE_ID || "20e999c8-10ce-443b-b96a-70761bbdb607";
        const r3 = await fetch(`https://api.resend.com/audiences/${audienceId}/contacts`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ email, first_name: fullName || undefined, unsubscribed: false }),
        });
        // 201 = created, 200/409-class = already exists (Resend returns 422 on dupes
        // with an audience_exists error) — both fine. Anything else: log, never fail.
        subscribed = r3.ok || r3.status === 422;
        if (!subscribed) console.error("Audience add failed", r3.status);
      } catch (e) {
        console.error("Audience add threw", e.message);
      }
    }
    // Shopify script-tag checklist lead magnet: transactional delivery to every
    // requester; Resend audience only with explicit separate marketing consent.
    if (!isSample && /shopify script-tag checklist/i.test(String(service || ""))) {
      try {
        const r2 = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.CONTACT_FROM || "Sipiteno <leads@gitdealflow.com>",
            to: [email],
            reply_to: "sales@sipiteno.com",
            subject: "Your Shopify script-tag checklist (1 March 2027 deadline)",
            html: CHECKLIST_HTML.replaceAll("{{EMAIL}}", encodeURIComponent(email)),
          }),
        });
        requester_sent = r2.ok;
        if (!r2.ok) console.error("Checklist send failed", r2.status);
      } catch (e) {
        console.error("Checklist send threw", e.message);
      }
      if (body.consent === true) {
        try {
          const audienceId = process.env.RESEND_SIPITENO_AUDIENCE_ID || "20e999c8-10ce-443b-b96a-70761bbdb607";
          const r3 = await fetch(`https://api.resend.com/audiences/${audienceId}/contacts`, {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ email, first_name: fullName || undefined, unsubscribed: false }),
          });
          subscribed = r3.ok || r3.status === 422;
          if (!subscribed) console.error("Audience add failed", r3.status);
        } catch (e) {
          console.error("Audience add threw", e.message);
        }
      }
    }
    if (isFormPost && isChecklistLead) {
      // No-JS submit: show the checklist page instead of raw JSON.
      res.status(303).setHeader("Location", "/agent-ready-checklist");
      res.end();
      return;
    }
    res.status(200).json({ ok: true, requester_sent, subscribed });
  } catch (err) {
    console.error("Contact send failed", redactEmails(err && err.message ? err.message : err));
    res.status(502).json({ error: "Email delivery failed" });
  }
}
