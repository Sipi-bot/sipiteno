#!/bin/bash
# Pre-deploy gate for sipiteno.com — run after `npm run build`, before any
# `vercel deploy`. Exits non-zero (blocking the deploy) if the build output
# is missing or carries a known landmine. Used by CI and deploy automation.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "PREDEPLOY FAIL: $1" >&2; exit 1; }

test -f dist/index.html || fail "dist/index.html missing — build did not run"
# 2026-11-22: homepage title now leads with the research-list offer
# ("100 local businesses for $50 — 10 free rows first | Sipiteno"), so require
# the brand anywhere inside <title> rather than at its start.
grep -Eq "<title>[^<]*Sipiteno[^<]*</title>" dist/index.html || fail "dist/index.html <title> lacks 'Sipiteno' — broken template"
# Landmine: linking /ux.css from the SPA index bundles pSEO global styles into
# the app CSS and breaks the design system (see index.html comment — the
# warning comment itself contains the string, so match only real <link> tags).
if grep -Eq '<link[^>]*href="[^"]*ux\.css"' dist/index.html; then fail "dist/index.html links /ux.css — known white-screen/design-break landmine"; fi
# Landmine: manualChunks in vite config white-screened production twice.
# (ignore comment lines — the config carries a warning comment naming it)
if grep -v '^\s*//' vite.config.ts | grep -q "manualChunks"; then fail "vite.config.ts contains manualChunks — known white-screen landmine"; fi
test -f dist/404.html || fail "dist/404.html missing — branded 404 not copied"
test -f dist/sitemap.xml || fail "dist/sitemap.xml missing"
node scripts/check-dropped-service-redirects.mjs || fail "dropped service redirects are incomplete"
# Entry JS bundle referenced by index.html must exist on disk
entry=$(grep -o 'src="/assets/[^"]*\.js"' dist/index.html | head -1 | sed 's|src="/||;s|"||')
test -n "$entry" || fail "no /assets/*.js reference in dist/index.html"
test -f "dist/$entry" || fail "referenced entry bundle dist/$entry missing"

# --- standalone-page guard (added after /builds 404'd in production) -------
# Root-level standalone pages are copied into dist/ by scripts/copy-pseo.sh
# and routed to clean URLs by vercel.json rewrites. When a page drops out of
# the copy list (or is untracked in git, so commit-export deploys never ship
# it), every deploy "succeeds" while the clean URL 404s live — exactly what
# happened to /builds (the X-profile link) on 2026-08-17. Fail the build.
# The build host can hand this gate a re-serialized vercel.json (no space
# after the colon, or a routes-form copy). That is not a missing rewrite.
# Put the committed file back, then pretty-print it, so the strict grep
# below still requires the exact `"source": "/builds"` text.
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git checkout -- vercel.json || fail "could not restore committed vercel.json"
fi
node --input-type=module -e '
import { readFileSync, writeFileSync } from "node:fs";
const p = "vercel.json";
writeFileSync(p, JSON.stringify(JSON.parse(readFileSync(p, "utf8")), null, 2) + "\n");
' || fail "vercel.json is not valid JSON"
for page in builds calculator story market-entry-scorecard affiliates; do
  test -f "dist/$page.html" || fail "dist/$page.html missing — standalone page not copied (check copy-pseo.sh list + git tracking)"
  grep -q "\"source\": \"/$page\"" vercel.json || fail "vercel.json has no /$page rewrite — clean URL would 404"
done

# /shopify-agent-ready lives in public/ so Vite copies it to dist/. cleanUrls
# serves the directory index; no extra rewrite. /ai-agent-store-checker is the
# cold-email short URL and must 308 to the free checker. Vercel forwards the
# query string on redirects unless the destination sets its own.
test -f dist/shopify-agent-ready/index.html || fail "dist/shopify-agent-ready/index.html missing — offer landing not in public/ (Vite will not emit it)"
test -f dist/woocommerce-agent-ready/index.html || fail "dist/woocommerce-agent-ready/index.html missing — WooCommerce offer landing not in public/ (Vite will not emit it)"
# The WooCommerce audit CTA and Offer must use the approved WooCommerce EUR 149 payment link https://buy.stripe.com/4gM3cuax52d248e2fC0x22N.
node --input-type=module -e '
import { readFileSync } from "node:fs";
const html = readFileSync("dist/woocommerce-agent-ready/index.html", "utf8").replace(/<!--[\s\S]*?-->/g, "");
const ctas = [...html.matchAll(/<a\b[^>]*>/gi)].map(m => m[0]).filter(tag =>
  [...tag.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|([^"\s>]+))/gi)].some(m => (m[1] ?? m[2]).split(/\s+/).includes("cta")));
const approved = "https://buy.stripe.com/4gM3cuax52d248e2fC0x22N";
const valid = ctas.length > 0 && ctas.every(tag => {
  const href = tag.match(/\shref\s*=\s*"([^"]*)"/i);
  return href && href[1] === approved;
});
const products = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(m => JSON.parse(m[1])).filter(x => x["@type"] === "Product");
const offer = products.length === 1 ? products[0].offers : null;
const offerValid = !!offer && offer["@type"] === "Offer" &&
  offer.url === approved && String(offer.price) === "149" &&
  offer.priceCurrency === "EUR" &&
  offer.availability === "https://schema.org/InStock";
if (!valid || !offerValid) process.exit(1);
' || fail "dist/woocommerce-agent-ready/index.html: The WooCommerce audit CTA and Offer must use the approved WooCommerce EUR 149 payment link https://buy.stripe.com/4gM3cuax52d248e2fC0x22N."
# /store-check: every $19 CTA and the Offer must use the approved Store Check USD 19 payment link.
test -f dist/store-check/index.html || fail "dist/store-check/index.html missing - Store Check offer landing not in public/"
node tests-x402/test-store-check-page.mjs --dist || fail "dist/store-check/index.html: Store Check CTAs, refund line and Offer ($19 USD) must match the approved Store Check payment link https://buy.stripe.com/9B6dR820z5peawC1by0x22V."
node tests-x402/test-store-check-page.mjs || fail "public/store-check/index.html: Store Check source page failed validation."
node tests-x402/test-shopify-agent-ready-copy.mjs --dist || fail "dist/shopify-agent-ready/index.html: Shopify audit copy must match the approved copy."
test -f dist/sprint/index.html || fail "dist/sprint/index.html missing — flagship sprint page not in public/"
test -f dist/agent-ready-checklist/index.html || fail "dist/agent-ready-checklist/index.html missing"
test -f dist/utm.js || fail "dist/utm.js missing"
test -f dist/posthog-static.js || fail "dist/posthog-static.js missing"
test -f dist/lead-magnet.js || fail "dist/lead-magnet.js missing"
test -f dist/email-capture.js || fail "dist/email-capture.js missing"
test -f dist/stripe-links.js || fail "dist/stripe-links.js missing"
test -f dist/offer-stripe.js || fail "dist/offer-stripe.js missing"
test -f dist/shopify-ip-allowlist/index.html || fail "dist/shopify-ip-allowlist/index.html missing"
test -f dist/express-scan/index.html || fail "dist/express-scan/index.html missing"
test -f dist/seller-watch/index.html || fail "dist/seller-watch/index.html missing"
test -f dist/agency-index/index.html || fail "dist/agency-index/index.html missing"
test -f dist/deadline/shopify-knowledge-base-jan-15-2027/index.html || fail "dist/deadline/shopify-knowledge-base-jan-15-2027/index.html missing"
test -f dist/deadline/coinbase-agentic-wallet-jan-15-2027/index.html || fail "dist/deadline/coinbase-agentic-wallet-jan-15-2027/index.html missing"
test -f dist/deadline/coinbase-agentic-wallet-jan-15-2027/after.html || fail "dist/deadline/coinbase-agentic-wallet-jan-15-2027/after.html missing"
node --input-type=module -e '
import { readFileSync } from "node:fs";
const v = JSON.parse(readFileSync("vercel.json", "utf8"));
const r = (v.redirects || []).find((x) => x.source === "/ai-agent-store-checker");
if (!r) { console.error("no /ai-agent-store-checker redirect"); process.exit(1); }
if (r.destination !== "/free/ai-agent-store-checker") { console.error("redirect destination is " + r.destination); process.exit(1); }
if (r.permanent !== true) { console.error("redirect is not permanent"); process.exit(1); }
' || fail "vercel.json /ai-agent-store-checker redirect must be permanent to /free/ai-agent-store-checker"
node --input-type=module -e '
import { readFileSync } from "node:fs";
const v = JSON.parse(readFileSync("vercel.json", "utf8"));
for (const source of ["/free/ai-agent-store-checkeradm", "/free/ai-agent-store-checkeradm/"]) {
  const r = (v.redirects || []).find((x) => x.source === source);
  if (!r) { console.error("no " + source + " redirect"); process.exit(1); }
  if (r.destination !== "/free/ai-agent-store-checker") { console.error(source + " destination is " + r.destination); process.exit(1); }
  if (r.permanent !== true && r.statusCode !== 301 && r.statusCode !== 308) {
    console.error(source + " is not a permanent redirect");
    process.exit(1);
  }
}
' || fail "vercel.json must permanently redirect /free/ai-agent-store-checkeradm (and trailing slash) to /free/ai-agent-store-checker"
test -f dist/free/ai-agent-store-checker/index.html || fail "dist/free/ai-agent-store-checker/index.html missing"
if grep -q 'ai-agent-store-checkeradm' dist/sitemap.xml public/sitemap.xml; then fail "typo URL ai-agent-store-checkeradm must not appear in the sitemap"; fi

node scripts/check-growth-log.mjs || fail "growth experiment log failed content/source validation"
test -f dist/research/organic-growth-experiment/index.html || fail "growth experiment page not copied"
test -f dist/research/organic-growth-experiment/sources.json || fail "growth experiment source manifest not copied"
grep -q 'https://sipiteno.com/research/organic-growth-experiment' dist/sitemap.xml || fail "growth experiment missing from sitemap"
if grep -q 'https://sipiteno.com/dream100' dist/sitemap.xml; then fail "retired /dream100 remains in sitemap"; fi

node scripts/verify-footer-crosspromo.mjs || fail "dist/index.html has an invalid portfolio footer"

echo "PREDEPLOY OK: dist sanity checks passed (entry: $entry)"

# --- scaled-content-artifact guard (added by answer-engine task) ---
if grep -rq "like Poland or India" dist; then
  echo "PREDEPLOY FAIL: hardcoded 'Poland or India' artifact present in dist/"; exit 1; fi
if grep -rqE "compares favorably to [A-Za-z]+'s [0-9]" dist; then
  echo "PREDEPLOY FAIL: broken price self-comparison present in dist/"; exit 1; fi

# --- hidden-text / cloaking gate (spam policy) ---
# On 2026-08-11 prerender.mjs was found wrapping the ENTIRE prerendered body —
# h1, content, everything — in
#   position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)
# with aria-hidden="true", on 230 of 446 URLs including the homepage. That is
# hidden text under Google's spam policies, and it shipped for months because
# nothing checked the built bytes. curl and a browser both render the page
# "fine" — the violation is only visible in the markup. This gate makes the fix
# self-enforcing: any future change that re-hides the prerendered block fails
# the build instead of reaching production.
#
# Scope: INLINE styles in HTML only. Deliberately NOT the compiled CSS, because
# Tailwind's `sr-only` utility uses the same declarations legitimately — the
# skip-link and "required" form labels on this site are sr-only and must keep
# working. Screen-reader-only text is explicitly permitted; hiding the page's
# own body content is not. A gate that false-positives on a11y utilities gets
# switched off by the next person who hits it, so it only scans what matters.
CLOAK_RE='style="[^"]*(clip:rect\(0 0 0 0\)|clip-path:inset\(50%\)|width:1px;height:1px;overflow:hidden)'
if grep -rlIE --include='*.html' "$CLOAK_RE" dist >/dev/null 2>&1; then
  echo "PREDEPLOY FAIL: hidden-text/cloaking inline style in dist/ HTML — see scripts/prerender.mjs" >&2
  grep -rlIE --include='*.html' "$CLOAK_RE" dist | head -5 >&2
  exit 1
fi
# The same injector emitted a fabricated E-E-A-T byline ("By The Data Nerd,
# Sipiteno Research") on every prerendered page and inside llms-full.txt, which
# is the file served to AI assistants. There is no such author. Never re-add it.
if grep -rq "The Data Nerd" dist; then
  echo "PREDEPLOY FAIL: fabricated author byline present in dist/" >&2
  grep -rl "The Data Nerd" dist | head -5 >&2
  exit 1
fi

# llms-full.txt integrity (2026-09-29): the July-vintage llms-full.txt was a raw
# text-dump of stale prerendered pages that re-published the fabricated
# "local teams in <capital>" claims truthified out of the real pages on 08-15
# (8adc19e4) and 08-22 (6118b3a1). It is now a sitemap-derived, HTTP-200-verified
# index (scripts/generate-llms-full-txt.py). This gate makes a regression fail
# the build instead of reaching AI crawlers.
if grep -rqE "local teams in|active local teams" dist/llms-full.txt dist/llms.txt 2>/dev/null; then
  echo "PREDEPLOY FAIL: fabricated local-presence claims back in llms*.txt — see scripts/generate-llms-full-txt.py" >&2
  exit 1
fi

# --- structured-data gate (~/.growth-engine/GUARDRAILS.md rule 3) ---
# Broken JSON-LD in dist/ is a landmine of exactly the kind this script exists
# to catch: it is introduced by the pSEO copy + inject-disambiguation steps, so
# the source-only lint in CI (validate_jsonld.py, runs at checkout) cannot see
# it. That is how "Unparsable structured data" reached Search Console on
# voicelogpro.com. verify-jsonld.mjs exits non-zero on any bad block.
node scripts/verify-jsonld.mjs dist || fail "dist/ contains invalid JSON-LD (see verify-jsonld output above)"

# --- directive-scoped analytics CSP gate ---
node scripts/check-csp.mjs || fail "vercel.json has an invalid analytics CSP (see check-csp output above)"

# --- unconfirmed-claims gate (directive sipiteno-claims, 2026-11-03) -------
# Maryan did not confirm these claims; they were removed site-wide on
# 2026-11-03. Any page, schema, or asset in dist/ that still carries one of
# the banned variants fails the build so they can never ship again.
if grep -rlnIE '50\+ (technology )?companies|50\+ (completed |real |B2B |market |successful )?(projects|products|entries|builds)|first deal in 11 weeks|average.{0,40}11 weeks|47[- ]pages?|47 pp\b|usually \$97|\$97 value|founded in 2009|since 2009|Gegründet 2009|gegründet 2009|Fondé en 2009|fondée en 2009|Fundada en 2009|fondata nel 2009|Fondata nel 2009|įkurta 2009|Fondată în 2009|Damezrandin.*2009|foundingDate"?: ?"2009' dist >/dev/null 2>&1; then
  echo "PREDEPLOY FAIL: unconfirmed claim variant present in dist/ (50+/11-weeks/47-page/\$97/2009) — see directive sipiteno-claims 2026-11-03" >&2
  grep -rlnIE '50\+ (technology )?companies|50\+ (completed |real |B2B |market |successful )?(projects|products|entries|builds)|first deal in 11 weeks|average.{0,40}11 weeks|47[- ]pages?|47 pp\b|usually \$97|\$97 value|founded in 2009|since 2009|foundingDate"?: ?"2009' dist | head -5 >&2
  exit 1
fi
echo "PREDEPLOY OK: no unconfirmed claim variants (50+/11-weeks/47-page/\$97/2009) in dist/"

# --- MCP skill + discovery gate ---
# /SKILL.md and /.well-known/mcp.json are public agent surfaces. A stale tool
# count or a drifted skill file would ship silently because both are static.
test -f dist/SKILL.md || fail "dist/SKILL.md missing"
test -f dist/.well-known/mcp.json || fail "dist/.well-known/mcp.json missing"
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { SKILL_MD } from "./api/_lib/mcp-skills.mjs";
import { toolList } from "./api/mcp-x402.mjs";
const skill = readFileSync("dist/SKILL.md", "utf8");
if (skill !== SKILL_MD) { console.error("dist/SKILL.md drifted from canonical skill bytes"); process.exit(1); }
if (skill.includes("\u2014")) { console.error("dist/SKILL.md contains an em dash"); process.exit(1); }
const doc = JSON.parse(readFileSync("dist/.well-known/mcp.json", "utf8"));
const live = String(toolList().length);
if (String(doc.tools) !== live) { console.error("mcp.json tools " + doc.tools + " != live " + live); process.exit(1); }
if (String(doc.tools) === "641") { console.error("mcp.json still hardcodes 641"); process.exit(1); }
const rails = JSON.stringify(doc.paymentRails || []);
if (!/eip155:8453/.test(rails) || !/Base/.test(rails) || !/eip155:56/.test(rails) || !/BSC/.test(rails) || !/MPP/.test(rails) || !/tempo/i.test(rails)) {
  console.error("mcp.json payment rails incomplete");
  process.exit(1);
}
' || fail "MCP skill or discovery metadata is stale"
echo "PREDEPLOY OK: SKILL.md and /.well-known/mcp.json match the live MCP catalog"
