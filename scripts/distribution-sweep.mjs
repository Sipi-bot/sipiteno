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
const out = { dash: [], jaypay: [] };

// dash: 5 per pass (5/h window)
for (const slug of priority) {
  if (out.dash.length >= 5) break;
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
let sent = 0;
for (const slug of priority) {
  if (sent >= 10) break;
  const r = resolve(slug);
  if (!r) { out.jaypay.push({ slug, status: "unresolved" }); continue; }
  const s = svc(r);
  const res2 = await post("https://402directory.com/api/submissions", {
    endpoint: s.url, name: s.name, description: String(s.description).slice(0, 290),
    method: s.method, provider_name: s.provider, category: s.category, contact_email: s.contact,
    price_usdc: s.price_usdc, chain: "base", protocol: "x402",
  });
  out.jaypay.push({ slug, url: s.url, status: res2.status, ok: res2.ok, id: res2.id, detail: res2.detail });
  sent++;
  await new Promise((r2) => setTimeout(r2, 1500));
}

fs.writeFileSync("/tmp/distribution-sweep-result.json", JSON.stringify(out, null, 1));
const sum = (arr) => arr.map((x) => `${x.slug}:${x.status}${x.id ? "#" + x.id : ""}`).join(" ");
console.log("DASH:", sum(out.dash));
console.log("JAYPAY:", sum(out.jaypay));
