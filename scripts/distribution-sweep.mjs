// Distribution sweep: submit backlogged tools to open catalogs.
// x402dash: hard 5/hour window. 402directory (jaypay): batch of 10 per pass.
// Reads DISTRIBUTION-BACKLOG.json priority slugs, resolves against the live manifest.
import fs from "node:fs";

const manifest = JSON.parse(fs.readFileSync("public/.well-known/x402", "utf8"));
const backlog = JSON.parse(fs.readFileSync("DISTRIBUTION-BACKLOG.json", "utf8"));
const UA = "sipiteno-distribution/1.0 (contact: sales@sipiteno.com)";
const CONTACT = "sales@sipiteno.com";
const res = manifest.resources || manifest;

function resolve(slug) {
  const cands = res.filter((r) =>
    r.url.includes(`/${slug}`) || r.url.endsWith(`/${slug}`) || r.url.includes(`x402-${slug}`)
  );
  return cands[0] || null;
}

function svc(r) {
  const name = (r.url.split("/").pop() || "").replace(/^x402-/, "x402 ");
  return {
    url: r.url,
    name,
    description: String(r.description || "").slice(0, 280),
    method: (r.methods && r.methods[0]) || "GET",
    provider: "Sipiteno Ltd",
    category: r.category || "Utilities",
    contact: CONTACT,
    price_usdc: parseFloat((String(r.description).match(/\$([0-9.]+) USDC/) || [])[1] || "0.002"),
  };
}

async function post(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  let j = null;
  try { j = await r.json(); } catch {}
  return { status: r.status, ok: r.status === 201, id: j && (j.id || j.endpoint_id), detail: JSON.stringify(j).slice(0, 160) };
}

const priority = backlog.priority || [];
// dash_pending: tools waiting on the 5/h dash window; not re-sent to jaypay
const dashQueue = [...new Set([...priority, ...(backlog.dash_pending || [])])];
const jaypayDone = new Set(backlog.jaypay_submitted || []);
// skip anything already registered on dash (slug may carry "(date status)" annotation)
const dashDone = new Set((backlog.dash_submitted || []).map((s) => s.replace(/ \(.*\)$/, "").trim()));
const out = { dash: [], jaypay: [] };

// dash: 5 per pass (5/h window)
for (const slug of dashQueue) {
  if (out.dash.length >= 5) break;
  if (dashDone.has(slug)) { out.dash.push({ slug, status: "skipped-already-on-dash" }); continue; }
  const r = resolve(slug);
  if (!r) { out.dash.push({ slug, status: "unresolved" }); continue; }
  const s = svc(r);
  const res2 = await post("https://api.x402dash.com/v1/register", {
    url: s.url, name: s.name, description: s.description, category: s.category, tags: ["x402"],
  });
  out.dash.push({ slug, url: s.url, status: res2.status, ok: res2.ok, id: res2.id, detail: res2.detail });
  await new Promise((r2) => setTimeout(r2, 1500));
}

// jaypay/402directory: batch of 10, skipping anything already submitted this pass
// or in any earlier pass (jaypay_submitted); successful submits are recorded back.
let sent = 0;
const newlySubmitted = [];
for (const slug of priority) {
  if (sent >= 10) break;
  if (jaypayDone.has(slug)) { out.jaypay.push({ slug, status: "skipped-already-submitted" }); continue; }
  const r = resolve(slug);
  if (!r) { out.jaypay.push({ slug, status: "unresolved" }); continue; }
  const s = svc(r);
  const res2 = await post("https://402directory.com/api/submissions", {
    endpoint: s.url, name: s.name, description: String(s.description).slice(0, 290),
    method: s.method, provider_name: s.provider, category: s.category, contact_email: s.contact,
    price_usdc: s.price_usdc, chain: "base", protocol: "x402",
  });
  out.jaypay.push({ slug, url: s.url, status: res2.status, ok: res2.ok, id: res2.id, detail: res2.detail });
  if (res2.ok) newlySubmitted.push(slug);
  sent++;
  await new Promise((r2) => setTimeout(r2, 1500));
}

// persist: record new jaypay submits; drop dash_pending entries that got a dash 201
if (newlySubmitted.length > 0) {
  backlog.jaypay_submitted = [...new Set([...(backlog.jaypay_submitted || []), ...newlySubmitted])];
}
const dashOk = new Set(out.dash.filter((x) => x.ok).map((x) => x.slug));
if (backlog.dash_pending && dashOk.size > 0) {
  backlog.dash_pending = backlog.dash_pending.filter((s) => !dashOk.has(s));
}
if (dashOk.size > 0) {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const dashNew = [...dashOk].map((s) => `${s} (${stamp} 201 from sweep)`);
  backlog.dash_submitted = [...new Set([...(backlog.dash_submitted || []), ...dashNew])];
}
if (newlySubmitted.length > 0 || dashOk.size > 0) {
  fs.writeFileSync("DISTRIBUTION-BACKLOG.json", JSON.stringify(backlog, null, 2) + "\n");
}

fs.writeFileSync("/tmp/distribution-sweep-result.json", JSON.stringify(out, null, 1));
const sum = (arr) => arr.map((x) => `${x.slug}:${x.status}${x.id ? "#" + x.id : ""}`).join(" ");
console.log("DASH:", sum(out.dash));
console.log("JAYPAY:", sum(out.jaypay));
