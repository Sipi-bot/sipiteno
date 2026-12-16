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
  const r = await fetch(url, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
    body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  let j = null;
  try { j = await r.json(); } catch {}
  return { s: r.status, id: j && (j.id || j.endpoint_id), d: (j ? JSON.stringify(j) : "").slice(0, 100) };
}

const report = { jaypay: [], the402: [], dash: [], note: [] };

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
{
  const queue = (bk.dash_pending || []).filter(Boolean);
  let sent = 0, ok = 0, rm = 0, windowOpen = true;
  for (const slug of queue.slice(0, 6)) {
    if (!windowOpen) break;
    const r = res.find((x) => x.url.includes("/" + slug));
    if (!r) { report.dash.push(`${slug} not-in-manifest, removed`); bk.dash_pending = (bk.dash_pending || []).filter((s) => s !== slug); continue; }
    const v = svc(r);
    const out = await post("https://api.x402dash.com/v1/register", {
      url: v.url, name: v.name, description: v.description, category: v.category, tags: ["x402"],
    });
    report.dash.push(`${slug} ${out.s} ${out.d}`);
    if (out.s === 201) { ok++; bk.dash_pending = (bk.dash_pending || []).filter((s) => s !== slug); }
    else if (out.s === 409) { rm++; bk.dash_pending = (bk.dash_pending || []).filter((s) => s !== slug); }
    else if (out.s === 429 || out.s === 0) { windowOpen = false; report.dash.push("window closed, stopping"); }
    sent++;
    await new Promise((r2) => setTimeout(r2, 1500));
  }
  report.note.push(`dash sent ${sent}, 201 ${ok}, 409 ${rm}, queue left ${(bk.dash_pending || []).length}`);
}

// --- persist + report
bk.updated = "catalog-sweep " + new Date().toISOString() + " :: " + report.note.join(" | ");
fs.writeFileSync(bkPath, JSON.stringify(bk, null, 2));
console.log("== CATALOG SWEEP ==" + new Date().toISOString());
for (const line of report.note) console.log("  * " + line);
for (const l of report.jaypay) console.log("  jaypay: " + l);
for (const l of report.the402) console.log("  the402: " + l);
for (const l of report.dash) console.log("  dash: " + l);
console.log("  catalog slugs: " + allSlugs.length + " | jaypay done: " + (bk.jaypay_submitted || []).length + " | the402 done: " + (bk.the402_submitted || []).length + " | dash queue: " + (bk.dash_pending || []).length);
