#!/usr/bin/env node
// inject-fleet-conversion.mjs — idempotent conversion/analytics injector for
// the static pSEO fleet (2026-07-23 conversion audit).
//
// Per fleet HTML page:
//   1. Drop the dead `<script src="/ux.js" defer></script>` tag (the file was
//      never shipped to public/ and 404s; dropping is safer than shipping).
//   2. Add a PostHog capture snippet (EU host, project key). NOTE: the site's
//      CSP sends `require-trusted-types-for 'script'` and script-src does NOT
//      allow eu-assets.i.posthog.com, so the official posthog-js loader would
//      be blocked. We therefore use PostHog's HTTP capture API via fetch()
//      (connect-src already allows https://eu.i.posthog.com). Fires $pageview
//      on load; window.__ph(event, props) available for custom events.
//   3. Add a minimal, dependency-free email-capture block above the footer
//      that POSTs to /api/contact with a hidden `source` = page path, fires
//      `playbook_requested` on success, and shows a mailto fallback on error
//      (DOM-built, no innerHTML — Trusted Types safe).
//   4. Drop dead `/ux.css` links. The stylesheet is not shipped, so Vercel's
//      HTML fallback caused a strict-MIME browser error on every fleet page.
//
// Idempotent: already-marked dist output is repaired in place after
// copy-pseo.sh. Both embedded scripts are refreshed, not merely inserted, so
// a bad template cannot remain frozen in previously-generated pages.
// Run from repo root: node scripts/inject-fleet-conversion.mjs

import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SKIP_DIRS = new Set([
  "node_modules", "dist", ".vercel", ".git", "embed", "public", "src",
  "api", "scripts", "supabase",
]);

const PH_KEY = "phc_lyZCgvTpicjLzAO3rY2GhxuX5WUc5jQjP8ZVwwJqauX";
const PH_HOST = "https://eu.i.posthog.com";

// NOTE: $host, $browser and $viewport_* are REQUIRED, not cosmetic. Every
// portfolio traffic dashboard filters on `$host IN (...)`, `$browser IS NOT
// NULL AND != 'Bot'` and `$viewport_height > 0`. Until 2026-08-07 this snippet
// sent none of them, so ~46 pSEO pageviews/3wk were ingested but invisible to
// every count — sipiteno looked emptier than it was. posthog-js sets these
// itself; a hand-rolled sender has to.
const POSTHOG_SNIPPET = `<script data-sipiteno-fleet="posthog">window.__ph=function(ev,props){try{var did=localStorage.getItem("ph_fleet_did");if(!did){did=Math.random().toString(36).slice(2)+"-"+Date.now();localStorage.setItem("ph_fleet_did",did)}var u=navigator.userAgent,b=u.indexOf("Edg/")>-1?"Microsoft Edge":u.indexOf("OPR/")>-1?"Opera":u.indexOf("Firefox/")>-1?"Firefox":u.indexOf("Chrome/")>-1?"Chrome":u.indexOf("Safari/")>-1?"Safari":"Other",w=window.innerWidth||0,h=window.innerHeight||0;var p={$host:location.host,$current_url:location.href,$pathname:location.pathname,$referrer:document.referrer,$browser:b,$raw_user_agent:u,$viewport_width:w,$viewport_height:h,$device_type:w&&w<768?"Mobile":"Desktop",$lib:"fleet-lite"};if(props)for(var k in props)p[k]=props[k];fetch("${PH_HOST}/i/v0/e/",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({api_key:"${PH_KEY}",event:ev,distinct_id:did,properties:p,timestamp:new Date().toISOString()})}).catch(function(){})}catch(e){}};window.__ph("$pageview");if(location.pathname.indexOf("/research-list")===0)window.__ph("research_list_view",{page_type:"static"});document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;var h=a.getAttribute("href")||"";if(h.indexOf("buy.stripe.com/")>-1){window.__ph("payment_link_click",{link:h.indexOf("6oU8wObB9aJydIO07u0x21f")>-1?"stripe_weekly_150":"stripe_50",position:"static"})}else if((h.indexOf("mailto:")===0&&/sample/i.test(h))||h.indexOf("#sample-form")>-1){window.__ph("sample_request_click",{via:h.indexOf("mailto:")===0?"mailto":"form_link",position:"static"})}},true);</script>`;

// Matches any previously-injected snippet so fixes propagate to pages that
// already carry one (the old logic only ever inserted when absent, which meant
// a snippet bug froze permanently into every page already shipped).
const POSTHOG_TAG_RE = /<script data-sipiteno-fleet="posthog">[\s\S]*?<\/script>/i;
const CAPTURE_BLOCK_RE = /<section data-sipiteno-fleet="capture"[\s\S]*?<\/section>\s*<script data-sipiteno-fleet="capture-js">[\s\S]*?<\/script>/i;
const FAVICON_TAG = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%23f97316'/%3E%3Ctext x='32' y='44' font-size='38' text-anchor='middle' fill='white'%3ES%3C/text%3E%3C/svg%3E">`;

// 2026-11-23 (UI/UX audit P1): some static pages (glossary/*, alternatives-to/*,
// learn/*, free/) ship with no stylesheet at all and render in browser-default
// Times. Add a small inline base stylesheet (CSP allows inline styles) only to
// pages that have neither a <link rel=stylesheet> nor a <style> block.
const BASE_STYLE_TAG = `<style data-sipiteno-fleet="base">html{-webkit-text-size-adjust:100%}body{margin:0 auto;max-width:760px;padding:24px 20px 48px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:17px;line-height:1.65;color:#1a202c;background:#fff}h1{font-size:2rem;line-height:1.2;margin:.6em 0 .4em}h2{font-size:1.4rem;line-height:1.3;margin:1.6em 0 .5em}h3{font-size:1.15rem;margin:1.3em 0 .4em}a{color:#0057b8;text-decoration:underline;text-underline-offset:2px}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%;display:block;overflow-x:auto}th,td{border:1px solid #d8dee7;padding:8px 10px;text-align:left}input,select,textarea,button{font-size:16px;font-family:inherit}nav a,footer a{display:inline-block;padding:6px 4px;min-height:24px}</style>`;
const HAS_STYLE_RE = /<link[^>]*rel=["']stylesheet["'][^>]*>|<style[\s>]/i;

function captureBlock(pagePath) {
  return `<section data-sipiteno-fleet="capture" style="max-width:720px;margin:48px auto 32px;padding:28px 24px;border:1px solid #d8dee7;border-radius:12px;background:#f7f9fc;font-family:inherit">
  <h2 style="margin:0 0 6px;font-size:1.25rem">Running setters or a call centre? Check 10 free lead rows first</h2>
  <p style="margin:0 0 16px;color:#4a5568;font-size:1rem">Tell us the niche and city. We send 10 sample rows on your criteria. The full list is $50 per 100 rows. <a href="/research-list?utm_source=sipiteno.com&amp;utm_medium=pseo&amp;utm_content=fleet-capture" style="color:#0057b8">How it works</a></p>
  <form data-fleet-capture method="POST" action="/api/contact" onsubmit="return window.__fleetCapture(event)" style="display:flex;gap:8px;flex-wrap:wrap">
    <input type="email" name="email" required aria-label="Email address" autocomplete="email" placeholder="you@company.com" style="flex:1;min-width:220px;padding:12px 14px;border:1px solid #cbd5e0;border-radius:8px;font-size:1rem">
    <input type="text" name="niche" aria-label="Niche and city" placeholder="Niche and city, e.g. roofers in Dallas" style="flex:1;min-width:220px;padding:12px 14px;border:1px solid #cbd5e0;border-radius:8px;font-size:1rem">
    <input type="text" name="honeypot" value="" style="display:none" tabindex="-1" autocomplete="off">
    <input type="hidden" name="source" value="${pagePath}">
    <input type="hidden" name="service" value="Research list 10-row sample">
    <div style="flex:1 0 100%;font-size:.85rem;line-height:1.5;color:#4a5568"><label style="display:block;margin:2px 0 4px"><input type="checkbox" name="marketing_consent" value="yes" style="margin-right:6px"> Optional: send me occasional notes. Not required to send this request.</label><span>See our <a href="/privacy" style="color:#0066cc">privacy policy</a>.</span></div>
 <button type="submit" style="padding:12px 24px;background:#0066cc;color:#fff;border:0;border-radius:8px;font-weight:700;font-size:1rem;cursor:pointer">Send me 10 rows</button>
  </form>
  <p data-fleet-msg style="display:none;margin:12px 0 0;font-size:.9rem"></p>
</section>
<script data-sipiteno-fleet="capture-js">window.__fleetCapture=function(e){e.preventDefault();var f=e.target,m=f.parentNode.querySelector("[data-fleet-msg]"),b=f.querySelector("button");b.disabled=true;b.textContent="Sending…";fetch("/api/contact",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fullName:"Sample request",companyName:"(pSEO fleet)",email:f.email.value,phone:"",country:"",service:"Research list 10-row sample",niche:f.niche.value,landing_path:f.source.value,utm_source:"sipiteno.com",utm_medium:"pseo",utm_content:"fleet-capture",message:"10 free sample rows requested from "+f.source.value+". Niche/city: "+(f.niche.value||"(not given)"),honeypot:f.honeypot.value,marketing_consent:!!(f.marketing_consent&&f.marketing_consent.checked)})}).then(function(r){if(!r.ok)throw new Error(r.status);while(m.firstChild)m.removeChild(m.firstChild);m.style.display="block";m.style.color="#276749";m.appendChild(document.createTextNode("Got it. We will reply by email to confirm your criteria."));f.email.value="";if(window.__ph)window.__ph("sample_requested",{source:f.source.value});}).catch(function(){while(m.firstChild)m.removeChild(m.firstChild);m.style.display="block";m.style.color="#c53030";m.appendChild(document.createTextNode("Something broke. Email us at "));var a=document.createElement("a");a.href="mailto:sales@sipiteno.com?subject=10-row%20sample";a.style.color="#c53030";a.style.fontWeight="700";a.textContent="sales@sipiteno.com";m.appendChild(a);}).finally(function(){b.disabled=false;b.textContent="Send me 10 rows";});return false};</script>`;
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (relative(ROOT, p).split(sep).length === 1 && SKIP_DIRS.has(name)) continue;
      yield* walk(p);
    } else if (name.endsWith(".html")) {
      // fleet = HTML files inside subdirectories only (root-level files are
      // SPA-adjacent standalone pages, out of scope)
      if (relative(ROOT, p).includes(sep)) yield p;
    }
  }
}

function pageUrlPath(file, root = ROOT) {
  let rel = "/" + relative(root, file).split(sep).join("/");
  rel = rel.replace(/\/index\.html$/, "").replace(/\.html$/, "");
  return rel || "/";
}

let baseStyleAdded = 0, scanned = 0, uxjsDropped = 0, uxcssDropped = 0, faviconAdded = 0, phUpdated = 0, captureUpdated = 0, changed = 0;

// copy-pseo.sh runs before this injector. Repair already-marked fleet pages in
// dist without mutating committed source files or adding fleet UI to unrelated
// SPA prerenders.
const DIST = join(ROOT, "dist");
if (existsSync(DIST)) for (const file of walk(DIST)) {
  let html = readFileSync(file, "utf8");
  const isFleetPage = html.includes("data-sipiteno-fleet=") || html.includes("sipiteno-pseo-gen-v1");
  scanned++;
  const orig = html;

  const beforeJs = html;
  html = html.replace(/[ \t]*<script[^>]*src=["']\/ux\.js["'][^>]*>\s*<\/script>\n?/gi, "");
  if (html !== beforeJs) uxjsDropped++;
  const beforeCss = html;
  html = html.replace(/[ \t]*<link[^>]*href=["']\/ux\.css["'][^>]*>\n?/gi, "");
  if (html !== beforeCss) uxcssDropped++;
  if (!HAS_STYLE_RE.test(html) && /<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${BASE_STYLE_TAG}\n</head>`);
    baseStyleAdded++;
  }
  if (isFleetPage && !/<link[^>]*rel=["'](?:shortcut )?icon["']/i.test(html)) {
    html = html.replace(/<\/head>/i, `${FAVICON_TAG}\n</head>`);
    faviconAdded++;
  }

  if (isFleetPage && POSTHOG_TAG_RE.test(html)) {
    const refreshed = html.replace(POSTHOG_TAG_RE, POSTHOG_SNIPPET);
    if (refreshed !== html) {
      html = refreshed;
      phUpdated++;
    }
  }
  if (isFleetPage && CAPTURE_BLOCK_RE.test(html)) {
    const refreshed = html.replace(CAPTURE_BLOCK_RE, () => captureBlock(pageUrlPath(file, DIST)));
    if (refreshed !== html) {
      html = refreshed;
      captureUpdated++;
    }
  }

  if (html !== orig) {
    writeFileSync(file, html);
    changed++;
  }
}
console.log(`fleet-inject: scanned=${scanned} changed=${changed} uxjsDropped=${uxjsDropped} uxcssDropped=${uxcssDropped} faviconAdded=${faviconAdded} posthogUpdated=${phUpdated} captureUpdated=${captureUpdated} baseStyleAdded=${baseStyleAdded}`);
