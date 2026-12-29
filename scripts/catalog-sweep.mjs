#!/usr/bin/env node
// catalog-sweep.mjs: every-catalog audit + submit loop for the sipiteno x402 catalog.
// Lanes (all free): jaypay/402directory (batch 10), the402.dev (window until 429, cap 5),
// x402dash (5/h window until 429). Paid lane nohumans is intentionally excluded (fee).
// Updates DISTRIBUTION-BACKLOG.json and prints a compact per-lane report.
import fs from "node:fs";

const ROOT = "/Users/sipi/sipiteno";
const manifest = JSON.parse(fs.readFileSync(ROOT + "/public/.well-known/x402", "utf8"));
const bkPath = ROOT + "/DISTRIBUTION-BACKLOG.json";
const bk = JSON.parse(fs.readFileSync(bkPath, "utf8"));
const UA = "sipiteno-distribution/1.0 (contact: sales@sipiteno.com)";
const CONTACT = "sales@sipiteno.com";
const res = manifest.resources || manifest;

const slugOf = (url) => (url.split("/").pop() || "").replace(/\/$/, "");
const allSlugs = [...new Set(res.map((r) => slugOf(r.url)))].filter(Boolean);

function svc(r) {
  const slug = slugOf(r.url);
  return {
    url: r.url,
    slug,
    name: slug.replace(/^x402-/, "x402 "),
    description: String(r.description || "").slice(0, 280),
    method: (r.methods && r.methods[0]) || "GET",
    category: r.category || "Utilities",
    price_usdc: parseFloat((String(r.description).match(/\$([0-9.]+) USDC/) || [])[1] || "0.002"),
  };
}

async function post(url, body, form) {
  // Fetch exceptions (DOMException TimeoutError) used to kill the whole pass and
  // skip the end-of-run backlog persist; retry with backoff, return status 0 sentinel.
  let r = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      r = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
        body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      break;
    } catch (e) {
      if (attempt === 3) return { s: 0, id: null, d: "fetch-failed: " + String(e && e.message || e).slice(0, 80) };
      await new Promise((res) => setTimeout(res, 2000 * attempt));
    }
  }
  let j = null;
  try { j = await r.json(); } catch {}
  return { s: r.status, id: j && (j.id || j.endpoint_id), d: (j ? JSON.stringify(j) : "").slice(0, 100) };
}

const report = { jaypay: [], the402: [], dash: [], payapi: [], idx402: [], note: [] };

// --- lane 1: jaypay (free, batch 10, skip already submitted)
{
  const done = new Set(bk.jaypay_submitted || []);
  const queue = allSlugs.filter((s) => !done.has(s));
  let sent = 0, ok = 0;
  for (const slug of queue) {
    if (sent >= 10) break;
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) continue;
    const v = svc(r);
    const out = await post("https://402directory.com/api/submissions", {
      endpoint: v.url, name: v.name, description: v.description.slice(0, 290), method: v.method,
      provider_name: "Sipiteno Ltd", category: v.category, contact_email: CONTACT,
      price_usdc: v.price_usdc, chain: "base", protocol: "x402",
    });
    report.jaypay.push(`${slug} ${out.s} ${out.id || out.d}`);
    if (out.s === 201) { bk.jaypay_submitted = [...new Set([...(bk.jaypay_submitted || []), slug])]; ok++; }
    sent++;
    await new Promise((r2) => setTimeout(r2, 1500));
  }
  report.note.push(`jaypay queue ${queue.length}, sent ${sent}, 201 ${ok}`);
}

// --- lane 2: the402.dev (form submit; window unknown -> until 429, cap 5 per pass)
{
  if (!bk.the402_submitted) bk.the402_submitted = [];
  const done = new Set(bk.the402_submitted);
  // seed pending from old string form 'x402-overcharge-guard (429, retry)'
  const pending = [...new Set([
    ...allSlugs.filter((s) => !done.has(s)).slice(0, 5),
  ])];
  let sent = 0, ok = 0, windowOpen = true;
  for (const slug of pending) {
    if (!windowOpen || sent >= 5) break;
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) continue;
    const v = svc(r);
    const out = await post("https://the402.dev/submit", {
      resource: v.url,
      note: `Paid x402 API by Sipiteno Ltd: ${v.description.slice(0, 180)}. Free preview available.`,
    }, true);
    report.the402.push(`${slug} ${out.s} ${out.d}`);
    if (out.s === 200) { bk.the402_submitted.push(slug); ok++; }
    else if (out.s === 429 || out.s === 0) windowOpen = false;
    sent++;
    await new Promise((r2) => setTimeout(r2, 2000));
  }
  report.note.push(`the402 sent ${sent}, 200 ${ok}, total submitted ${bk.the402_submitted.length}`);
}

// --- lane 3: x402dash (5/h window until 429)
// 17 Dec directive (Maryan): ALL endpoints in EVERY listing, so the queue is
// now every catalog slug not yet confirmed in dash_submitted. The old
// jaypay-filtered "new tools only" strategy is retired. Hourly cron drains
// ~6 per window; ~600 endpoints = ~4-5 days of autonomous runs.
{
  if (!bk.dash_submitted) bk.dash_submitted = [];
  const dashDone = new Set(bk.dash_submitted);
  const queue = allSlugs.filter((s) => !dashDone.has(s));
  let sent = 0, ok = 0, rm = 0, windowOpen = true;
  for (const slug of queue.slice(0, 6)) {
    if (!windowOpen) break;
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) { report.dash.push(`${slug} not-in-manifest, skipped`); continue; }
    const v = svc(r);
    const out = await post("https://api.x402dash.com/v1/register", {
      url: v.url, name: v.name, description: v.description, category: v.category, tags: ["x402"],
    });
    report.dash.push(`${slug} ${out.s} ${out.d}`);
    if (out.s === 201) { ok++; bk.dash_submitted.push(slug); }
    else if (out.s === 409) { rm++; bk.dash_submitted.push(slug); }
    else if (out.s === 429 || out.s === 0) { windowOpen = false; report.dash.push("window closed, stopping"); }
    sent++;
    await new Promise((r2) => setTimeout(r2, 1500));
  }
  const left = Math.max(0, queue.length - sent);
  report.note.push(`dash sent ${sent}, 201 ${ok}, 409 ${rm}, queue left ${left} of ${allSlugs.length}`);
}

// --- lane 4: payapi.market (POST /api/agent/submit-listing {url, email}; only paid URL, bare-curl 402 confirm first)
{
  if (!bk.payapi_submitted) bk.payapi_submitted = [];
  const doneSlugs = new Set((bk.payapi_submitted || []).map((x) => x.split(" ")[0]));
  const queue = allSlugs.filter((s) => !doneSlugs.has(s)).slice(0, 5);
  let sent = 0, ok = 0;
  for (const slug of queue) {
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) continue;
    // rule: submit only the PAID route URL after bare-curl confirms 402
    try {
      const probe = await fetch(r.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      if (probe.status !== 402) { report.payapi.push(`${slug} skip: probe ${probe.status}, not 402`); continue; }
    } catch (e) { report.payapi.push(`${slug} skip: probe network error`); continue; }
    const out = await post("https://payapi.market/api/agent/submit-listing", { url: r.url, email: CONTACT, sample_input: sampleInput(slug) });
    report.payapi.push(`${slug} ${out.s} ${out.d}`);
    if (out.s === 200) { ok++; bk.payapi_submitted.push(`${slug} submitted`); }
    else if (out.s === 409) { bk.payapi_submitted.push(`${slug} already-live`); }
    else if (out.s === 400) { bk.payapi_submitted.push(`${slug} needs-example-query`); report.payapi.push(`  -> queued for manual sample_input fix`); }
    else if (out.s === 429) { report.payapi.push("IP rate limit, stopping payapi lane"); break; }
    sent++;
    await new Promise((r2) => setTimeout(r2, 5000));
  }
  report.note.push(`payapi sent ${sent}, 200 ${ok}, total tracked ${(bk.payapi_submitted || []).length}`);
}

// payapi requires sample_input: a query string it can send as its one unpaid
// probe request (400 example_required otherwise). Build it from the OpenAPI
// spec: GET -> required-param query string; POST -> first example prop pair.
let _oas = null;
function sampleInput(slug) {
  try {
    if (!_oas) _oas = JSON.parse(fs.readFileSync(ROOT + "/public/openapi.json", "utf8"));
    const p = (_oas.paths || {})[`/api/x402/${slug}`];
    if (!p) return "sample=1";
    const meth = p.post ? "post" : "get";
    const op = p[meth] || {};
    if (meth === "get") {
      const req = (op.parameters || []).filter((x) => x.required);
      const pool = req.length ? req : (op.parameters || []).filter((x) => x.example != null);
      const q = pool.map((x) => `${x.name}=${encodeURIComponent(String(x.example ?? ""))}`).join("&");
      return q || "sample=1";
    }
    const props = (op.requestBody?.content?.["application/json"]?.schema?.properties) || {};
    const pair = Object.entries(props).find(([, v]) => v.example != null);
    if (pair) return `${pair[0]}=${encodeURIComponent(String(pair[1].example).slice(0, 180))}`;
    return "sample=1";
  } catch { return "sample=1"; }
}

// --- lane 5: 402index.io (POST /api/v1/register, full listing body)
{
  if (!bk.idx402_submitted) bk.idx402_submitted = [];
  const done = new Set(bk.idx402_submitted);
  const queue = allSlugs.filter((s) => !done.has(s)).slice(0, 5);
  let sent = 0, ok = 0;
  for (const slug of queue) {
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) continue;
    const v = svc(r);
    const out = await post("https://402index.io/api/v1/register", {
      url: v.url, name: v.name, protocol: "x402", http_method: v.method,
      description: v.description.slice(0, 290), price_usd: v.price_usdc,
      payment_asset: "USDC", payment_network: "Base", category: v.category,
      provider: "Sipiteno", contact_email: CONTACT,
    });
    report.idx402.push(`${slug} ${out.s} ${out.d}`);
    if (out.s === 200 || out.s === 201) { bk.idx402_submitted.push(slug); ok++; }
    else if (out.s === 409) { bk.idx402_submitted.push(slug); }
    sent++;
    await new Promise((r2) => setTimeout(r2, 3000));
  }
  report.note.push(`402index sent ${sent}, ok ${ok}, total ${bk.idx402_submitted.length}`);
}

// --- persist + report
bk.updated = "catalog-sweep " + new Date().toISOString() + " :: " + report.note.join(" | ");
fs.writeFileSync(bkPath, JSON.stringify(bk, null, 2));
console.log("== CATALOG SWEEP ==" + new Date().toISOString());
for (const line of report.note) console.log("  * " + line);
for (const l of report.jaypay) console.log("  jaypay: " + l);
for (const l of report.the402) console.log("  the402: " + l);
for (const l of report.dash) console.log("  dash: " + l);
for (const l of report.payapi || []) console.log("  payapi: " + l);
for (const l of report.idx402 || []) console.log("  402index: " + l);
console.log("  catalog slugs: " + allSlugs.length + " | jaypay done: " + (bk.jaypay_submitted || []).length + " | the402 done: " + (bk.the402_submitted || []).length + " | dash done: " + (bk.dash_submitted || []).length + " | payapi tracked: " + (bk.payapi_submitted || []).length + " | 402index done: " + (bk.idx402_submitted || []).length);
