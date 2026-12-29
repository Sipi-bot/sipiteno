#!/usr/bin/env node
// catalog-sweep-trio.mjs: the402 + payapi + 402index lanes only (catalog-sweep.mjs without
// jaypay/dash). Never writes dash_pending or jaypay_submitted keys, so it cannot race the
// background dash-register-loop process on DISTRIBUTION-BACKLOG.json.
import fs from "node:fs";

const ROOT = "/Users/sipi/sipiteno";
const manifest = JSON.parse(fs.readFileSync(ROOT + "/public/.well-known/x402", "utf8"));
const bkPath = ROOT + "/DISTRIBUTION-BACKLOG.json";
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
  let r;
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
      if (attempt === 3) return { s: 0, d: `network: ${String(e && e.cause ? e.cause.code || e.name : e.name)}` };
      await new Promise((r2) => setTimeout(r2, 4000 * attempt));
    }
  }
  let j = null;
  try { j = await r.json(); } catch {}
  return { s: r.status, d: j ? (j.message || j.id || JSON.stringify(j).slice(0, 120)) : "" };
}

// payapi requires sample_input (400 example_required otherwise). Built from
// the OpenAPI spec: GET -> required-param query string; POST -> example pair.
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

const report = { note: [], the402: [], payapi: [], idx402: [] };

// load fresh, in case the dash loop rewrote the file
const bk = JSON.parse(fs.readFileSync(bkPath, "utf8"));

// --- the402.dev (form submit; until 429, cap 5 per pass)
if (!bk.the402_submitted) bk.the402_submitted = [];
{
  const done = new Set(bk.the402_submitted);
  const pending = [...new Set(allSlugs.filter((s) => !done.has(s)).slice(0, 5))];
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

// --- payapi.market (only paid URL after bare-curl 402 confirm)
if (!bk.payapi_submitted) bk.payapi_submitted = [];
{
  const doneSlugs = new Set((bk.payapi_submitted || []).map((x) => x.split(" ")[0]));
  const queue = allSlugs.filter((s) => !doneSlugs.has(s)).slice(0, 5);
  let sent = 0, ok = 0;
  for (const slug of queue) {
    const r = res.find((x) => slugOf(x.url) === slug);
    if (!r) continue;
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

// --- 402index.io (POST /api/v1/register)
if (!bk.idx402_submitted) bk.idx402_submitted = [];
{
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

// --- persist only trio keys + note (read-modify-write fresh to keep dash loop's keys)
const fresh = JSON.parse(fs.readFileSync(bkPath, "utf8"));
fresh.the402_submitted = bk.the402_submitted;
fresh.payapi_submitted = bk.payapi_submitted;
fresh.idx402_submitted = bk.idx402_submitted;
fresh.updated = "catalog-sweep-trio " + new Date().toISOString() + " :: " + report.note.join(" | ");
fs.writeFileSync(bkPath, JSON.stringify(fresh, null, 2));
console.log("== CATALOG SWEEP TRIO ==" + new Date().toISOString());
for (const line of report.note) console.log("  * " + line);
for (const l of report.the402) console.log("  the402: " + l);
for (const l of report.payapi) console.log("  payapi: " + l);
for (const l of report.idx402) console.log("  402index: " + l);
