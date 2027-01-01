// QA P1 fixes for #151 (checklist lead form) and #154 (weekly digest).
// All network is mocked; nothing is sent.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log("ok  ", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e && e.message); }
}

process.env.RESEND_API_KEY = "test-key-not-real";
// api/package.json scopes api/*.js as CommonJS, but contact.js is ESM source
// (Vercel compiles it). Load a .mjs copy so Node can import it directly.
import { writeFileSync } from "node:fs";
const contactCopy = join(mkdtempSync(join(tmpdir(), "contact-")), "contact.mjs");
writeFileSync(contactCopy, readFileSync(new URL("../api/contact.js", import.meta.url)));
const contact = await import(pathToFileURL(contactCopy).href);
const handler = contact.default;
// Block network and catch an old digest script that runs and exits on import.
const realProcessExit = process.exit.bind(process);
let importExit = null;
globalThis.fetch = async () => { throw new Error("network blocked during test import"); };
process.exit = (code) => { importExit = code; throw new Error("digest script exited on import: " + code); };
process.on("uncaughtException", (e) => { if (importExit === null) { console.error(e); realProcessExit(1); } });
process.on("unhandledRejection", (e) => { if (importExit === null) { console.error(e); realProcessExit(1); } });
let digest;
try {
  digest = await import("../scripts/watch-weekly-digest.mjs");
  await new Promise((r) => setImmediate(r));
} catch (e) {
  if (importExit === null) throw e;
}
if (importExit !== null || !digest || typeof digest.main !== "function") {
  const broken = () => { throw new Error("digest must export main and must not run or exit on import"); };
  digest = { main: broken, maskError: broken, isoWeek: broken };
}

function mockRes() {
  const r = { statusCode: 200, headers: {}, body: undefined, ended: false };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; r.ended = true; return r; };
  r.end = (b) => { if (b !== undefined) r.body = b; r.ended = true; return r; };
  return r;
}

let calls = [];
let resendStatus = 200;
let logs = [];
let resendLookupStatus = 200;
const unsubscribed = new Set();
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url: u, body, headers: init.headers || {} });
  if (u.startsWith("https://api.resend.com/emails")) {
    return new Response(resendStatus === 200 ? JSON.stringify({ id: "x" }) : "rejected for " + (body && body.to), { status: resendStatus });
  }
  if (u.includes("/audiences/") && init.method === "GET") {
    calls.pop();
    if (resendLookupStatus !== 200) return new Response("{}", { status: resendLookupStatus });
    const who = decodeURIComponent(u.split("/contacts/")[1] || "");
    return new Response(JSON.stringify({ unsubscribed: unsubscribed.has(who) }), { status: 200 });
  }
  if (u.includes("/audiences/")) return new Response(JSON.stringify({ id: "c" }), { status: 201 });
  if (u.startsWith("https://api.stripe.com/")) return stripeMock(u);
  throw new Error("unexpected fetch " + u);
};
const realErr = console.error, realLog = console.log;
function captureLogs() {
  logs = [];
  console.error = (...a) => logs.push(a.join(" "));
  console.log = (...a) => logs.push(a.join(" "));
}
function restoreLogs() { console.error = realErr; console.log = realLog; }

async function post(body, headers = {}) {
  const res = mockRes();
  await handler({ method: "POST", headers, body }, res);
  return res;
}
const emails = () => calls.filter((c) => c.url.startsWith("https://api.resend.com/emails"));
const audience = () => calls.filter((c) => c.url.includes("/audiences/"));
const lead = (extra = {}) => ({
  fullName: "Checklist request", companyName: "(checklist)", email: "lead@example.com",
  service: "lead-magnet-checklist-12pt",
  message: "LEAD MAGNET: 12-point Agent-Ready checklist request. Automated nurture is off.",
  honeypot: "", ...extra,
});

// ---------- #151 ----------
await t("#151 playbook URL in the checklist request never emails the visitor or adds to a list", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = [];
  const r = await post(lead({ companyName: "https://acme.dev/playbook", message: "LEAD MAGNET: 12-point Agent-Ready checklist request. URL: https://acme.dev/playbook. Consent: yes." }), { "x-real-ip": "10.0.0.1" });
  assert.equal(r.statusCode, 200);
  assert.equal(emails().length, 1, "only the internal notification");
  assert.deepEqual(emails()[0].body.to, ["sales@sipiteno.com"]);
  assert.equal(audience().length, 0);
});

await t("#151 message containing playbook on any non-playbook service does not trigger visitor mail", async () => {
  calls = [];
  await post({ fullName: "A", email: "x@example.com", message: "please send the playbook", service: "contact" });
  assert.equal(emails().length, 1);
  assert.equal(audience().length, 0);
});

await t("#151 fleet playbook form (service names the playbook) still gets its playbook", async () => {
  calls = [];
  await post({ fullName: "Playbook Subscriber", email: "fleet@example.com", message: "FLEET PLAYBOOK REQUEST from /x", service: "Free Expansion Playbook (pSEO Fleet)", honeypot: "" });
  assert.equal(emails().length, 2);
  assert.deepEqual(emails()[1].body.to, ["fleet@example.com"]);
});

await t("#151 client never copies the visitor URL into the message", async () => {
  const src = readFileSync(new URL("../public/lead-magnet.js", import.meta.url), "utf8");
  assert.ok(!/URL: "\s*\+/.test(src), "URL concatenated into message");
});

await t("#151 per-IP rate limit: 6th checklist request from one IP gets 429 and sends nothing", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = [];
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await post(lead(), { "x-real-ip": "10.0.0.2" })).statusCode);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  assert.equal(emails().length, 5);
  assert.equal((await post(lead({ email: "other@example.com" }), { "x-real-ip": "10.0.0.3" })).statusCode, 200, "other IP unaffected");
});

await t("#151 rate limit does not apply to the normal contact form", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = [];
  for (let i = 0; i < 8; i++) {
    const r = await post({ fullName: "A", email: "c@example.com", message: "hello there, a question" }, { "x-real-ip": "10.0.0.4" });
    assert.equal(r.statusCode, 200);
  }
});

await t("#151 honeypot filled is rejected server-side (no email)", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = [];
  const r = await post(lead({ honeypot: "bot" }), { "x-real-ip": "10.0.0.5" });
  assert.equal(r.statusCode, 200);
  assert.equal(emails().length, 0);
});

const page = readFileSync(new URL("../public/x402-api-check.html", import.meta.url), "utf8");
const formTag = page.match(/<form[^>]*data-lead-magnet[^>]*>/)[0];

await t("#151 form renders a honeypot input and the client sends its value", async () => {
  assert.match(page, /name="honeypot"/);
  const src = readFileSync(new URL("../public/lead-magnet.js", import.meta.url), "utf8");
  assert.match(src, /honeypot: honey/);
});

await t("#151 form is method=post with action, so no-JS submit never puts the email in the URL", async () => {
  assert.match(formTag, /method="post"/i);
  assert.match(formTag, /action="\/api\/contact"/);
});

await t("#151 no-JS urlencoded POST works, notifies sales only, redirects to the checklist", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = [];
  const body = "service=lead-magnet-checklist-12pt&honeypot=&email=nojs%40example.com&site_url=https%3A%2F%2Facme.dev%2Fplaybook";
  const r = await post(body, { "content-type": "application/x-www-form-urlencoded", "x-real-ip": "10.0.0.6" });
  assert.equal(r.statusCode, 303);
  assert.equal(r.headers.location, "/agent-ready-checklist");
  assert.equal(emails().length, 1);
  assert.deepEqual(emails()[0].body.to, ["sales@sipiteno.com"]);
  assert.equal(audience().length, 0);
});

await t("#151 marketing consent is separate, unticked and optional; privacy link present", async () => {
  assert.match(page, /<input type="checkbox" name="marketing_consent" value="yes">/);
  assert.ok(!/name="marketing_consent"[^>]*checked/.test(page));
  assert.ok(!/name="consent"/.test(page), "bundled consent checkbox removed");
  assert.match(page, /href="\/privacy"/);
  assert.match(formTag, /data-consent-optional/);
});

await t("#151 client submits without marketing consent and reports it separately", async () => {
  const src = readFileSync(new URL("../public/lead-magnet.js", import.meta.url), "utf8");
  let submit;
  const mk = (checked) => {
    const els = { "[data-lead-msg]": { textContent: "" }, 'button[type="submit"]': { disabled: false, textContent: "Get the checklist" } };
    const form = {
      attrs: { "data-consent-optional": "" },
      getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; },
      hasAttribute(k) { return k in this.attrs; },
      addEventListener(_, fn) { submit = fn; },
      querySelector(q) { return els[q]; },
      email: { value: "lead@example.com" }, site_url: { value: "https://acme.dev/playbook" },
      marketing_consent: { checked }, honeypot: { value: "" },
      style: {}, parentNode: { querySelector() { return null; } },
    };
    return form;
  };
  for (const checked of [false, true]) {
    const form = mk(checked);
    let sentBody;
    const ctx = { window: {}, document: { querySelectorAll: () => [form] }, location: { pathname: "/x402-api-check" },
      fetch: async (_, init) => { sentBody = JSON.parse(init.body); return { ok: true, status: 200 }; } };
    vm.runInNewContext(src, ctx);
    submit({ preventDefault() {} });
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(sentBody, "submitted without consent");
    assert.equal(sentBody.marketing_consent, checked);
    assert.ok(!/playbook/i.test(sentBody.message));
    assert.ok(!/acme/.test(sentBody.message));
  }
});

await t("#151 Resend errors are logged without full emails", async () => {
  if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = []; resendStatus = 422;
  captureLogs();
  await post(lead({ email: "secret.person@example.com" }), { "x-real-ip": "10.0.0.7" });
  restoreLogs(); resendStatus = 200;
  assert.ok(logs.length > 0);
  assert.ok(!logs.join("\n").includes("secret.person@example.com"), logs.join("\n"));
});

// ---------- #154 ----------
const links = { data: [
  { id: "pl_1", url: "https://buy.stripe.com/9B6cN47kT18YfQW9I40x226", line_items: { data: [{ price: { id: "price_seller" } }] } },
  { id: "pl_2", url: "https://buy.stripe.com/cNi00idJh6ti6gm9I40x227", line_items: { data: [{ price: { id: "price_market" } }] } },
  { id: "pl_3", url: "https://buy.stripe.com/5kQ4gy6gPcRGfQW8E00x225", line_items: { data: [{ price: { id: "price_vis" } }] } },
], has_more: false };
const subs = { data: [
  { id: "sub_a", customer: { email: "alice@alpha.example" }, items: { data: [{ price: { id: "price_seller" } }] } },
  { id: "sub_b", customer: { email: "bob@other.example" }, items: { data: [{ price: { id: "price_vis" } }] } },
  { id: "sub_c", customer: { email: "carol@third.example" }, items: { data: [{ price: { id: "price_market" } }] } },
  { id: "sub_x", customer: { email: "dan@none.example" }, items: { data: [{ price: { id: "price_other" } }] } },
], has_more: false };
let statsCalls = 0;
function stripeMock(u) {
  if (u.includes("/payment_links")) return new Response(JSON.stringify(links), { status: 200 });
  if (u.includes("/subscriptions")) return new Response(JSON.stringify(subs), { status: 200 });
  return new Response("{}", { status: 404 });
}
const realFetch2 = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("/api/x402/_stats")) { statsCalls++; return new Response(JSON.stringify({ revenue: 123 }), { status: 200 }); }
  return realFetch2(url, init);
};

async function runDigest(args, extraEnv = {}) {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  const env = { STRIPE_SECRET_KEY: "sk_test_mock", RESEND_API_KEY: "re_mock", SOS_DB_KEY: "sos_mock", WATCH_DIGEST_STATE: ledger, ...extraEnv };
  calls = []; statsCalls = 0;
  captureLogs();
  let code, err;
  try { code = await digest.main(args, env); } catch (e) { err = e; }
  restoreLogs();
  return { code, err, logs: logs.join("\n"), ledger, sends: calls.filter((c) => c.url.startsWith("https://api.resend.com/emails")) };
}

await t("#154 price mapping finds the active watch subscribers", async () => {
  const r = await runDigest([]);
  assert.ifError(r.err);
  assert.match(r.logs, /active watch subscriptions: 3/);
});

await t("#154 dry-run by default and with --dry/--dry-run: nothing sent", async () => {
  for (const args of [[], ["--dry"], ["--dry-run"], ["--send", "--dry-run"]]) {
    const r = await runDigest(args);
    assert.ifError(r.err);
    assert.equal(r.sends.length, 0, "sent with " + JSON.stringify(args));
  }
});

await t("#154 --send sends one email per subscriber, each with only their own data", async () => {
  const r = await runDigest(["--send"]);
  assert.ifError(r.err);
  assert.equal(r.sends.length, 3);
  const all = ["alice@alpha.example", "bob@other.example", "carol@third.example"];
  for (const s of r.sends) {
    assert.equal(s.body.to.length, 1);
    const me = s.body.to[0];
    const html = s.body.html;
    for (const other of all.filter((e) => e !== me)) {
      const masked = other[0] + "***" + other.slice(other.indexOf("@"));
      assert.ok(!html.includes(other) && !html.includes(masked) && !html.includes(other.split("@")[1]), "leaks " + other);
    }
    assert.ok(!/revenue|Platform stats|Active watch subscriptions/i.test(html), "platform/aggregate data");
  }
  assert.equal(statsCalls, 0, "private stats endpoint not fetched");
});

await t("#154 idempotent: a second --send in the same week sends nothing", async () => {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  const a = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(a.sends.length, 3);
  const b = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(b.sends.length, 0);
  assert.match(b.logs, /already sent this week: 3/);
});

await t("#154 dry run does not consume the weekly claim", async () => {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  await runDigest([], { WATCH_DIGEST_STATE: ledger });
  const b = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(b.sends.length, 3);
});

await t("#154 failed send releases its claim, exits non-zero, retries safely, and logs no full email", async () => {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  resendStatus = 422;
  const a = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  resendStatus = 200;
  assert.equal(a.code, 1);
  assert.ok(!/alice@alpha|bob@other|carol@third/.test(a.logs), a.logs);
  const b = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(b.code, 0);
  assert.equal(b.sends.length, 3);
  assert.deepEqual(b.sends.map((x) => x.headers["Idempotency-Key"]), a.sends.map((x) => x.headers["Idempotency-Key"]));
  const c = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(c.sends.length, 0, "successful sends are not repeated");
});

await t("#154 errors never print full emails", async () => {
  assert.equal(digest.maskError(new Error("bad recipient alice@alpha.example")), "bad recipient a***@alpha.example");
});

await t("#154 ISO week key", async () => {
  assert.equal(digest.isoWeek(new Date("2027-01-01T12:00:00Z")), "2026-W53");
  assert.equal(digest.isoWeek(new Date("2027-01-04T12:00:00Z")), "2027-W01");
});


await t("#154 digest email links to the existing unsubscribe route and skips unsubscribed recipients", async () => {
  unsubscribed.add("bob@other.example");
  let r;
  try { r = await runDigest(["--send"]); } finally { unsubscribed.clear(); }
  assert.ifError(r.err);
  assert.deepEqual(r.sends.map((x) => x.body.to[0]), ["alice@alpha.example", "carol@third.example"]);
  for (const x of r.sends) {
    const m = x.body.html.match(/href="([^"]+)"[^>]*>Unsubscribe<\/a>/);
    assert.ok(m, "unsubscribe link missing");
    const u = new URL(m[1].replaceAll("&amp;", "&"));
    assert.equal(u.pathname, "/api/unsubscribe");
    assert.equal(u.searchParams.get("email"), x.body.to[0]);
    assert.ok(u.searchParams.get("audience"));
  }
  resendLookupStatus = 500;
  try {
    const failed = await runDigest(["--send"]);
    assert.equal(failed.code, 1);
    assert.equal(failed.sends.length, 0);
  } finally { resendLookupStatus = 200; }
});

await t("#154 thrown send error releases the claim and exits non-zero", async () => {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://api.resend.com/emails") throw new Error("network failure alice@alpha.example");
    return prev(url, init);
  };
  let a;
  try { a = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger }); } finally { globalThis.fetch = prev; }
  assert.equal(a.code, 1);
  assert.ok(!a.logs.includes("alice@alpha.example"));
  const b = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(b.sends.length, 3);
});

// ---------- PR #158 second review ----------
const FLEET = "Free Expansion Playbook (pSEO Fleet)";
const SHOP = "Shopify script-tag checklist";
let seq = 0;
const reset = () => { if (handler._resetLeadRateLimit) handler._resetLeadRateLimit(); calls = []; };
const request = (service, extra = {}) => ({
  fullName: "Visitor", email: "visitor" + (++seq) + "@example.com",
  service, message: "Request from a visitor form.", honeypot: "", ...extra,
});
const visitorMail = () => emails().filter((c) => !c.body.to.includes("sales@sipiteno.com"));

await t("playbook variants send no visitor email and add nobody; only the exact fleet string does", async () => {
  reset();
  for (const service of ["playbook", "Playbook", "lead-magnet-checklist-12pt playbook", "free expansion playbook", FLEET + " extra", "Free Expansion  Playbook (pSEO Fleet)", [FLEET]]) {
    const r = await post(request(service, { marketing_consent: true }), { "x-real-ip": "192.0.2.1" });
    assert.equal(r.statusCode, 200, String(service));
    assert.equal(visitorMail().length, 0, "visitor email for " + String(service));
    assert.equal(audience().length, 0, "audience add for " + String(service));
  }
  for (const service of [FLEET, "fReE eXpAnSiOn PlAyBoOk (PsEo FlEeT)"]) {
    calls = [];
    await post(request(service), { "x-real-ip": "192.0.2.2" });
    assert.equal(visitorMail().length, 1, service);
  }
});

for (const service of ["lead-magnet-checklist-12pt", "LEAD-MAGNET-CHECKLIST-12PT", FLEET, "fReE eXpAnSiOn PlAyBoOk (PsEo FlEeT)", SHOP, SHOP.toUpperCase()]) {
  await t("12 POSTs from one IP are rate-limited: " + service, async () => {
    reset();
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await post(request(service, { marketing_consent: true }), { "x-vercel-forwarded-for": "192.0.2.10" })).statusCode);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429, 429, 429, 429, 429, 429]);
    assert.equal(emails().filter((c) => c.body.to.includes("sales@sipiteno.com")).length, 5);
    assert.equal(visitorMail().length, /checklist-12pt/i.test(service) ? 0 : 5);
  });

  await t("per-recipient limit across different IPs: " + service, async () => {
    reset();
    const codes = [];
    for (let i = 0; i < 7; i++) {
      const email = i % 2 ? " SAME.Person@Example.com " : "same.person@example.com";
      codes.push((await post(request(service, { email }), { "x-real-ip": "192.0.2." + (30 + i) })).statusCode);
    }
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
    assert.equal(visitorMail().length, /checklist-12pt/i.test(service) ? 0 : 5);
  });
}

await t("recipient limit is shared across checklist, fleet and Shopify paths", async () => {
  reset();
  const services = ["lead-magnet-checklist-12pt", FLEET, SHOP, FLEET, SHOP, SHOP];
  const codes = [];
  for (let i = 0; i < services.length; i++) codes.push((await post(request(services[i], { email: "shared@example.com" }), { "x-real-ip": "192.0.2." + (60 + i) })).statusCode);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
});

await t("audience add only with explicit marketing_consent true; consent is recorded in the lead", async () => {
  for (const service of [FLEET, SHOP, "lead-magnet-checklist-12pt"]) {
    for (const extra of [{}, { marketing_consent: false }, { marketing_consent: "true" }, { marketing_consent: "yes" }, { marketing_consent: [true] }, { consent: true }]) {
      reset();
      const r = await post(request(service, extra), { "x-real-ip": "192.0.2.80" });
      assert.equal(r.statusCode, 200);
      assert.equal(audience().length, 0, service + " " + JSON.stringify(extra));
      assert.match(emails()[0].body.html, /marketing_consent<\/td><td[^>]*>false<\/td>/);
    }
    reset();
    await post(request(service, { marketing_consent: true }), { "x-real-ip": "192.0.2.81" });
    assert.match(emails()[0].body.html, /marketing_consent<\/td><td[^>]*>true<\/td>/);
    // Checklist leads record the choice for sales and never subscribe automatically.
    assert.equal(audience().length, service === "lead-magnet-checklist-12pt" ? 0 : 1, service);
  }
});

await t("server honeypot rejects arrays, objects and other types, and missing values on lead forms", async () => {
  for (const service of [FLEET, SHOP, "lead-magnet-checklist-12pt"]) {
    reset();
    for (const honeypot of [["bot"], [], {}, { x: 1 }, 0, true, "bot"]) {
      await post(request(service, { honeypot, marketing_consent: true }), { "x-real-ip": "192.0.2.90" });
    }
    for (const mode of ["missing", "null"]) {
      const b = request(service, { marketing_consent: true });
      if (mode === "missing") delete b.honeypot; else b.honeypot = null;
      const r = await post(b, { "x-real-ip": "192.0.2.90" });
      assert.equal(r.statusCode, 400);
    }
    assert.equal(calls.length, 0, service);
    const ok = await post(request(service), { "x-real-ip": "192.0.2.90" });
    assert.equal(ok.statusCode, 200);
    assert.ok(emails().length >= 1);
  }
  reset();
  await post({ fullName: "A", email: "c@example.com", message: "hello there, a question", honeypot: ["bot"] });
  assert.equal(calls.length, 0, "array honeypot on normal contact form");
});

function fleetSubmit(src) {
  const script = src.match(/<script data-sipiteno-fleet="capture-js">([\s\S]*?)<\/script>/)[1];
  const sent = [];
  for (const checked of [false, true]) {
    for (const honey of ["", "bot"]) {
      const msg = { firstChild: null, style: {}, appendChild() {} };
      const button = { disabled: false, textContent: "" };
      const f = {
        parentNode: { querySelector() { return msg; } },
        querySelector() { return button; },
        honeypot: { value: honey }, email: { value: "fleet@example.com" },
        source: { value: "/vs/gun-io" }, niche: { value: "" },
        marketing_consent: { checked },
      };
      const ctx = { window: {}, document: { createElement() { return { style: {} }; } },
        fetch: async (_, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; } };
      vm.runInNewContext(script, ctx);
      ctx.window.__fleetCapture({ preventDefault() {}, target: f });
    }
  }
  return sent;
}

function checkFleetHtml(html, label) {
  const form = html.match(/<form[^>]*data-fleet-capture[\s\S]*?<\/form>/)[0];
  const tag = form.match(/<form[^>]*>/)[0];
  assert.match(tag, /method="POST"/, label);
  assert.match(tag, /action="\/api\/contact"/, label);
  assert.match(form, /<input type="checkbox" name="marketing_consent" value="yes"/, label);
  assert.ok(!/<input[^>]*name="marketing_consent"[^>]*\bchecked\b/.test(form), label);
  assert.match(form, /href="\/privacy"/, label);
  const sent = fleetSubmit(html);
  assert.equal(sent.length, 4, label);
  assert.deepEqual(sent.map((x) => [x.marketing_consent, x.honeypot]), [[false, ""], [false, "bot"], [true, ""], [true, "bot"]], label);
  return sent;
}

await t("every fleet playbook page and the build-time fleet template use POST, privacy link, optional consent and server honeypot", async () => {
  const { execFileSync } = await import("node:child_process");
  const root = new URL("../", import.meta.url);
  let out = "";
  try {
    out = execFileSync("git", ["grep", "-l", "-F", "Free Expansion Playbook (pSEO Fleet)", "--", "*.html"], { cwd: root, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
  } catch (e) { throw new Error("fleet pages not found: " + e.message); }
  const files = out.trim().split("\n");
  assert.ok(files.length > 600, "fleet pages: " + files.length);
  for (const f of files) {
    const html = readFileSync(new URL(f, root), "utf8");
    if (f === "vs/gun-io/index.html") { checkFleetHtml(html, f); continue; }
    const form = (html.match(/<form[^>]*data-fleet-capture[\s\S]*?<\/form>/) || [""])[0];
    assert.ok(form.includes('method="POST" action="/api/contact"'), f);
    assert.ok(form.includes('href="/privacy"'), f);
    assert.ok(form.includes('name="marketing_consent" value="yes"'), f);
    assert.ok(!/<input[^>]*name="marketing_consent"[^>]*\bchecked\b/.test(form), f);
    assert.ok(html.includes("honeypot:f.honeypot.value"), f);
  }
  const gen = readFileSync(new URL("scripts/inject-fleet-conversion.mjs", root), "utf8");
  const a = gen.indexOf("function captureBlock(pagePath)");
  const b = gen.indexOf("function* walk", a);
  assert.ok(a >= 0 && b > a);
  checkFleetHtml(vm.runInNewContext(gen.slice(a, b) + "\ncaptureBlock('/x')"), "build-time fleet template");
});

await t("fleet and sample no-JS POSTs work and respect consent", async () => {
  reset();
  const h = { "content-type": "application/x-www-form-urlencoded", "x-real-ip": "192.0.2.100" };
  const base = { service: FLEET, email: "fleet-nojs@example.com", honeypot: "", source: "/vs/gun-io" };
  let r = await post(new URLSearchParams(base).toString(), h);
  assert.equal(r.statusCode, 303);
  assert.equal(visitorMail().length, 1);
  assert.equal(audience().length, 0);
  reset();
  r = await post(new URLSearchParams({ ...base, marketing_consent: "yes" }).toString(), h);
  assert.equal(r.statusCode, 303);
  assert.equal(audience().length, 1);
  reset();
  r = await post(new URLSearchParams({ service: "Research list 10-row sample", email: "sample@example.com", honeypot: "", source: "/vs/gun-io", marketing_consent: "yes" }).toString(), h);
  assert.equal(r.statusCode, 200);
  assert.equal(emails().length, 1);
  assert.equal(visitorMail().length, 0);
  assert.equal(audience().length, 0);
});

await t("all checklist pages use POST and an optional marketing consent checkbox", async () => {
  for (const f of ["public/x402-api-check.html", "public/shopify-agent-ready/index.html", "public/x402-seller-scorecard/index.html", "public/sprint/index.html", "free/ai-agent-store-checker/index.html"]) {
    const html = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    const form = html.match(/<form[^>]*data-lead-magnet[\s\S]*?<\/form>/)[0];
    assert.match(form, /<form[^>]*method="post"[^>]*action="\/api\/contact"/, f);
    assert.match(form, /name="service" value="lead-magnet-checklist-12pt"/, f);
    assert.match(form, /name="marketing_consent" value="yes"/, f);
    assert.match(form, /href="\/privacy"/, f);
  }
});

await t("Shopify form sends marketing_consent", async () => {
  const html = readFileSync(new URL("../public/shopify-script-tag-checklist/index.html", import.meta.url), "utf8");
  assert.match(html, /marketing_consent:consent === true/);
  assert.ok(!/id="consent"[^>]*\bchecked\b/.test(html));
});


// ---------- PR #158 third review ----------
const unsubCopy = join(mkdtempSync(join(tmpdir(), "unsubscribe-")), "unsubscribe.mjs");
writeFileSync(unsubCopy, readFileSync(new URL("../api/unsubscribe.js", import.meta.url)));
const unsubscribe = (await import(pathToFileURL(unsubCopy).href)).default;

await t("#154 a Stripe-only subscriber unsubscribes, and --send then skips them", async () => {
  const contacts = new Map(); // Alice, Bob and Carol are not in the Resend audience.
  const created = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.includes("/audiences/")) return prev(url, init);
    const body = init.body ? JSON.parse(init.body) : null;
    const audience = "20e999c8-10ce-443b-b96a-70761bbdb607";
    assert.ok(u.startsWith("https://api.resend.com/audiences/" + audience + "/contacts"), u);
    if (init.method === "POST") {
      created.push(body);
      contacts.set(body.email, body.unsubscribed);
      return new Response(JSON.stringify({ id: "c1" }), { status: 201 });
    }
    const who = decodeURIComponent(u.split("/contacts/")[1] || "");
    if (!contacts.has(who)) return new Response("{}", { status: 404 });
    if (init.method === "PATCH") contacts.set(who, body.unsubscribed);
    return new Response(JSON.stringify({ unsubscribed: contacts.get(who) }), { status: 200 });
  };
  const html = digest.digestHtml({ name: "Seller Watch", email: "alice@alpha.example", id: "sub_a" }, "2026-W53");
  const link = new URL(html.match(/href="([^"]+)"[^>]*>Unsubscribe<\/a>/)[1].replaceAll("&amp;", "&"));
  try {
    const first = await runDigest([]);
    assert.ifError(first.err);
    const before = await runDigest(["--send"]);
    assert.deepEqual(before.sends.map((x) => x.body.to[0]), ["alice@alpha.example", "bob@other.example", "carol@third.example"], "404 before any opt-out means not opted out");

    const call = async (req) => {
      const res = mockRes();
      res.send = (b) => { res.body = b; return res; };
      await unsubscribe(req, res);
      return res;
    };
    const get = await call({ method: "GET", query: Object.fromEntries(link.searchParams) });
    assert.ok(!String(get.body).includes("You have been unsubscribed"));
    assert.equal(contacts.size, 0, "unsigned GET does not change state");

    const done = await call({ method: "POST", query: {}, body: Object.fromEntries(link.searchParams) });
    assert.match(String(done.body), /You have been unsubscribed/);
    assert.equal(contacts.get("alice@alpha.example"), true);
    assert.deepEqual(created, [{ email: "alice@alpha.example", unsubscribed: true }]);

    const after = await runDigest(["--send"]);
    assert.ifError(after.err);
    assert.equal(after.code, 0);
    assert.deepEqual(after.sends.map((x) => x.body.to[0]), ["bob@other.example", "carol@third.example"]);

    contacts.set("bob@other.example", false);
    const existing = await call({ method: "POST", query: {}, body: { email: "bob@other.example", audience: link.searchParams.get("audience") } });
    assert.match(String(existing.body), /You have been unsubscribed/);
    assert.equal(contacts.get("bob@other.example"), true);
    assert.equal(created.length, 1, "existing contact is updated, not recreated");
  } finally {
    globalThis.fetch = prev;
  }
});

await t("#154 unsubscribe shows an error, never success, when the opt-out cannot be stored", async () => {
  const prev = globalThis.fetch;
  const audience = "20e999c8-10ce-443b-b96a-70761bbdb607";
  const cases = [
    { patch: 404, create: 500 },
    { patch: 404, create: 403 },
    { patch: 404, create: 422 },
    { patch: 404, create: 409 },
    { patch: 404, create: "throw" },
    { patch: 500, create: 201 },
    { patch: "throw", create: 201 },
  ];
  try {
    for (const c of cases) {
      globalThis.fetch = async (url, init = {}) => {
        const status = init.method === "POST" ? c.create : c.patch;
        if (status === "throw") throw new Error("storage unavailable alice@alpha.example");
        return new Response(JSON.stringify({ message: "failure alice@alpha.example" }), { status });
      };
      const res = mockRes();
      res.send = (b) => { res.body = b; return res; };
      captureLogs();
      try {
        await unsubscribe({ method: "POST", query: {}, body: { email: "alice@alpha.example", audience } }, res);
      } finally { restoreLogs(); }
      const body = String(res.body);
      assert.ok(!body.includes("You have been unsubscribed"), JSON.stringify(c));
      assert.match(body, /We could not save your unsubscribe/, JSON.stringify(c));
      assert.match(body, /reply to our email or email sales@sipiteno\.com/, JSON.stringify(c));
      assert.ok(!logs.join("\n").includes("alice@alpha.example"), logs.join("\n"));
    }
  } finally {
    restoreLogs();
    globalThis.fetch = prev;
  }
});

await t("recipient rate limit normalises case, +tags, Gmail dots and trailing domain dots", async () => {
  const groups = [
    ["victim@example.org", "VICTIM+1@example.org", "victim+2@example.org.", "victim+3+4@EXAMPLE.org", "Victim@example.org", "victim+5@example.org."],
    ["first.last@gmail.com", "firstlast+1@gmail.com", "F.I.R.S.T.L.A.S.T@gmail.com.", "firstlast@googlemail.com", "first.last+tag@googlemail.com", "firstlast@gmail.com"],
  ];
  for (const g of groups) {
    reset();
    const codes = [];
    for (let i = 0; i < g.length; i++) codes.push((await post(request(FLEET, { email: g[i] }), { "x-real-ip": "192.0.2." + (120 + i) })).statusCode);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429], g[0]);
    assert.equal(visitorMail().length, 5);
    assert.equal(visitorMail()[1].body.to[0], g[1], "delivered address is not rewritten");
  }
  reset();
  for (let i = 0; i < 5; i++) await post(request(FLEET, { email: "a.b@example.org" }), { "x-real-ip": "192.0.2." + (140 + i) });
  const other = await post(request(FLEET, { email: "ab@example.org" }), { "x-real-ip": "192.0.2.150" });
  assert.equal(other.statusCode, 200, "dots remain significant outside Gmail");
});

await t("Shopify checklist email requires the exact service, case-normalised", async () => {
  reset();
  let i = 0;
  for (const service of ["Shopify script-tag checklist extra", "x Shopify script-tag checklist", "Shopify script-tag"]) {
    calls = [];
    const r = await post(request(service, { marketing_consent: true }), { "x-real-ip": "192.0.2." + (160 + i++) });
    assert.equal(r.statusCode, 200);
    assert.equal(visitorMail().length, 0, service);
    assert.equal(audience().length, 0, service);
  }
  calls = [];
  await post(request("  SHOPIFY Script-Tag Checklist ", { marketing_consent: true }), { "x-real-ip": "192.0.2.170" });
  assert.equal(visitorMail().length, 1);
  assert.equal(audience().length, 1);
});

globalThis.fetch = realFetch;
console.log(pass + " passed, " + fail + " failed");
realProcessExit(fail ? 1 : 0);
