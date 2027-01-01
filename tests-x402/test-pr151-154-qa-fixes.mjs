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
const digest = await import("../scripts/watch-weekly-digest.mjs");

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
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url: u, body, headers: init.headers || {} });
  if (u.startsWith("https://api.resend.com/emails")) {
    return new Response(resendStatus === 200 ? JSON.stringify({ id: "x" }) : "rejected for " + (body && body.to), { status: resendStatus });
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
  await post({ fullName: "Playbook Subscriber", email: "fleet@example.com", message: "FLEET PLAYBOOK REQUEST from /x", service: "Free Expansion Playbook (pSEO Fleet)" });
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
  assert.equal((await post(lead(), { "x-real-ip": "10.0.0.3" })).statusCode, 200, "other IP unaffected");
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

await t("#154 failed send is not retried into a double send, and logs no full email", async () => {
  const ledger = mkdtempSync(join(tmpdir(), "wd-"));
  resendStatus = 422;
  const a = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  resendStatus = 200;
  assert.equal(a.code, 1);
  assert.ok(!/alice@alpha|bob@other|carol@third/.test(a.logs), a.logs);
  const b = await runDigest(["--send"], { WATCH_DIGEST_STATE: ledger });
  assert.equal(b.sends.length, 0);
});

await t("#154 errors never print full emails", async () => {
  assert.equal(digest.maskError(new Error("bad recipient alice@alpha.example")), "bad recipient a***@alpha.example");
});

await t("#154 ISO week key", async () => {
  assert.equal(digest.isoWeek(new Date("2027-01-01T12:00:00Z")), "2026-W53");
  assert.equal(digest.isoWeek(new Date("2027-01-04T12:00:00Z")), "2027-W01");
});

globalThis.fetch = realFetch;
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
