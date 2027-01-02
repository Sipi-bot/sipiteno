import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// Guards the $19 AI Read Check offer page at /ai-read-check (was a live 404 on 2 Jan 2027).
const root = new URL("../", import.meta.url);
const built = process.argv.includes("--dist");
const page = built ? "dist/ai-read-check/index.html" : "public/ai-read-check/index.html";
const buy = "https://buy.stripe.com/6oU6oG5cL4la206aM80x22r";
const pack3 = "https://buy.stripe.com/dRmbJ0bB93h6fQW07u0x22O";
const pack5 = "https://buy.stripe.com/28E00i34D5pe6gmcUg0x22P";

assert.ok(existsSync(new URL(page, root)), page + " missing: /ai-read-check would 404");
const html = readFileSync(new URL(page, root), "utf8").replace(/<!--[\s\S]*?-->/g, "");

assert.ok(html.includes('<link rel="canonical" href="https://sipiteno.com/ai-read-check">'), page + ": canonical URL");
assert.ok(!/name="robots"[^>]*noindex/i.test(html), page + ": must be indexable");
assert.ok(!/<title>404/i.test(html), page + ": must not be the 404 page");

const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m => ({
  href: m[1].match(/\shref="([^"]*)"/)?.[1],
  text: m[2].replace(/<[^>]+>/g, "").trim(),
}));
const ctas = anchors.filter(a => a.text === "Get my AI Read Check for $19" || a.text === "Order AI Read Check - $19");
assert.equal(ctas.length, 2, page + ": expected both $19 order buttons, found " + ctas.length);
for (const c of ctas) assert.equal(c.href, buy, page + ": $19 button must use the exact AI Read Check link");

// Every purchase anchor, whatever its class or label, must be one of these four links.
const attr = (attrs, name) => {
  const re = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : undefined;
};
const allAnchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)].map(m => ({
  href: attr(m[1], "href"),
  classes: (attr(m[1], "class") || "").split(/\s+/).filter(Boolean),
  text: m[2].replace(/<[^>]+>/g, "").trim(),
}));
const allowedAnchors = new Map([
  ["Get my AI Read Check for $19", buy],
  ["Order AI Read Check - $19", buy],
  ["3-site pack $49", pack3],
  ["5-site pack $75", pack5],
]);
const isCheckout = href => /buy\.stripe\.com|checkout\.stripe\.com|(?:^|\/)checkout(?:\/|$)/i.test(href || "");
for (const a of allAnchors) {
  if (a.classes.includes("cta") || isCheckout(a.href) || allowedAnchors.has(a.text)) {
    assert.ok(allowedAnchors.has(a.text), page + ": unexpected purchase anchor: " + a.text + " -> " + a.href);
    assert.equal(a.href, allowedAnchors.get(a.text), page + ": wrong purchase link on: " + a.text);
  }
}
assert.deepEqual(
  allAnchors.filter(a => a.classes.includes("cta")).map(a => [a.text, a.href]),
  [["Get my AI Read Check for $19", buy], ["Order AI Read Check - $19", buy]],
  page + ": exactly two .cta anchors, both to the $19 AI Read Check link",
);
assert.deepEqual(
  allAnchors.filter(a => isCheckout(a.href)).map(a => [a.text, a.href]),
  [...allowedAnchors.entries()],
  page + ": every checkout anchor must be an order button to $19 or the matching pack link",
);

const delivery = "PDF report within 24 hours of payment and receipt of your Website URL.";
assert.ok(html.includes('<p class="small">$19 one time, one site. ' + delivery + ' No subscription.</p>'), page + ": hero delivery time");
assert.ok(html.includes('<p class="small">One time, one site. ' + delivery + '</p>'), page + ": price card delivery time");

const stripe = [...new Set(html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || [])].sort();
assert.deepEqual(stripe, [buy, pack3, pack5].sort(), page + ": only the $19 link and the two pack links");
assert.equal(anchors.find(a => a.href === pack3)?.text, "3-site pack $49", page + ": 3-site pack link");
assert.equal(anchors.find(a => a.href === pack5)?.text, "5-site pack $75", page + ": 5-site pack link");
assert.ok(html.includes('"price":"19","priceCurrency":"USD","url":"' + buy + '"'), page + ": Offer JSON-LD uses the $19 link");

// The $471 Fix Sprint bridge is not approved for this page.
assert.ok(!/\$\s?471|Fix Sprint/i.test(html), page + ": Fix Sprint bridge must not appear");
assert.ok(!/0xe30f/i.test(html), page + ": retired wallet must not appear");

// Routing: no Vercel redirect or rewrite may send /ai-read-check away from the page.
const vercel = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"));
assert.equal(vercel.cleanUrls, true, "vercel.json cleanUrls serves the directory index");

const routePaths = ["/ai-read-check", "/ai-read-check/", "/ai-read-check.html"];

// Convert Vercel path patterns (:name, :name*, :name+, :name?, :name(regex), (regex), *) to RegExp.
function routeMatches(pattern, path, legacy = false) {
  if (typeof pattern !== "string") return false;
  if (legacy) {
    try { return new RegExp(pattern, "i").test(path); } catch { return pattern.includes("ai-read-check"); }
  }
  let out = "";
  const groupEnd = i => {
    let depth = 0;
    for (let j = i; j < pattern.length; j++) {
      if (pattern[j] === "(") depth++;
      else if (pattern[j] === ")" && --depth === 0) return j;
    }
    return pattern.length - 1;
  };
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === ":") {
      const m = pattern.slice(i + 1).match(/^[A-Za-z0-9_]+/);
      if (!m) { out += ":"; continue; }
      i += m[0].length;
      let inner = "[^/]+";
      if (pattern[i + 1] === "(") {
        const end = groupEnd(i + 1);
        inner = pattern.slice(i + 2, end);
        i = end;
      }
      const mod = pattern[i + 1];
      if (mod === "*" || mod === "?" || mod === "+") {
        i++;
        if (out.endsWith("/")) {
          out = out.slice(0, -1);
          out += mod === "*" ? "(?:/(?:.*))?" : mod === "?" ? "(?:/(?:" + inner + "))?" : "(?:/(?:" + inner + "))+";
        } else {
          out += "(?:" + inner + ")" + mod;
        }
      } else {
        out += "(?:" + inner + ")";
      }
    } else if (c === "(") {
      const end = groupEnd(i);
      out += "(?:" + pattern.slice(i + 1, end) + ")";
      i = end;
    } else if (c === "*") {
      out += ".*";
    } else {
      out += /[A-Za-z0-9_\/\-]/.test(c) ? c : "\\" + c;
    }
  }
  try { return new RegExp("^" + out + "/?$", "i").test(path); }
  catch { return pattern.includes("ai-read-check"); }
}

const onlyWww = r => Array.isArray(r.has) && r.has.length === 1 && r.has[0].type === "host" && r.has[0].value === "www.sipiteno.com";

for (const kind of ["redirects", "rewrites", "routes"]) {
  for (const r of vercel[kind] || []) {
    const legacy = kind === "routes" && r.src !== undefined;
    const source = legacy ? r.src : r.source;
    const destination = r.destination ?? r.dest;
    const hit = routePaths.find(path => routeMatches(source, path, legacy));
    if (!hit) continue;
    if (kind === "redirects" && onlyWww(r) && source === "/:path*" && destination === "https://sipiteno.com/:path*") continue;
    // The final generic fallback only serves unknown paths; Vercel serves existing static files first.
    if (kind === "rewrites" && source === "/(.*)" && destination === "/index.html" && r === vercel.rewrites.at(-1) && !r.has && !r.missing) continue;
    if (kind === "rewrites" && ["/ai-read-check/index.html", "/ai-read-check"].includes(destination) && !r.has && !r.missing) continue;
    if (kind === "routes" && destination === undefined && r.continue) continue;
    assert.fail("vercel.json " + kind + " sends " + hit + " away from the AI Read Check page: " + JSON.stringify(r));
  }
}

// Middleware must let /ai-read-check through to the static page.
for (const file of ["middleware.js", "middleware.ts", "middleware.mjs", "src/middleware.js", "src/middleware.ts", "src/middleware.mjs"]) {
  const url = new URL(file, root);
  if (!existsSync(url)) continue;
  const source = readFileSync(url, "utf8");
  assert.ok(!/ai-read-check/i.test(source), file + ": middleware refers to /ai-read-check; it must not change this route");
  const mod = await import(url.href);
  assert.equal(typeof mod.default, "function", file + ": default middleware export");
  for (const path of routePaths) {
    for (const method of ["GET", "HEAD"]) {
      const res = await mod.default(new Request("https://sipiteno.com" + path, { method, headers: { host: "sipiteno.com" } }));
      if (res) {
        assert.ok(!res.headers.get("x-middleware-rewrite"), file + " rewrites " + method + " " + path);
        assert.ok(!res.headers.get("location"), file + " redirects " + method + " " + path);
        assert.equal(res.headers.get("x-middleware-next"), "1", file + " must pass " + method + " " + path + " to the static page");
      }
    }
  }
}

assert.ok(!/http-equiv\s*=\s*["']?refresh/i.test(html), page + ": meta refresh must not send visitors away");

// Internal link from the free AI discovery check.
const linkingPage = built ? "dist/ai-discovery-check.html" : "public/ai-discovery-check.html";
const linkingHtml = readFileSync(new URL(linkingPage, root), "utf8").replace(/<!--[\s\S]*?-->/g, "");
assert.equal(linkingHtml.split('<a href="/ai-read-check" style="color:var(--brand)">AI Read Check - $19</a>').length - 1, 1, linkingPage + ": one internal link to /ai-read-check");

if (built) {
  const sitemap = readFileSync(new URL("dist/sitemap.xml", root), "utf8");
  assert.ok(sitemap.includes("<loc>https://sipiteno.com/ai-read-check</loc>"), "dist/sitemap.xml must list /ai-read-check");
}

console.log("OK: /ai-read-check page and $19 buy link checks passed" + (built ? " (dist)" : ""));
