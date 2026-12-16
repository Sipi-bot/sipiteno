// sync-well-known-paid.mjs (SWE, 16 Dec 2026, QA item a): both well-known discovery files list
// exactly the PAID tool set (scripts/seo-facts.mjs): /.well-known/x402 lacked the paid catalog
// tool /api/x402 and listed the free x402-feedback; /.well-known/x402.json was a stale 352 subset.
// Idempotent. Writes pretty JSON in the file's existing 2-space format.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";

const paidPaths = PAID.map((p) => p.tool.path || `/api/x402/${p.slug}`);
const paidSet = new Set(paidPaths);
const bySlug = new Map(PAID.map((p) => [p.tool.path || `/api/x402/${p.slug}`, p]));
const PAY_TO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";

function catalogEntry(p) {
  const t = p.tool;
  const path = t.path || "/api/x402";
  return {
    url: `https://sipiteno.com${path}`,
    description: String(t.description || ""),
    methods: [p.method || t.method || "GET"],
    category: "Catalog",
    path,
    method: p.method || t.method || "GET",
    priceUsdc: Number(t.priceAtomic) / 1e6,
    accepts: [{ scheme: "exact", network: "eip155:8453", amount: String(t.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAY_TO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }],
    output: "application/json",
    network: "eip155:8453",
    x402Version: 2,
  };
}

const known = new Map();
for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) continue;
  for (const r of JSON.parse(readFileSync(f, "utf8")).resources || []) if (!known.has(r.path || r.url.replace("https://sipiteno.com", ""))) known.set(r.path || r.url.replace("https://sipiteno.com", ""), r);
}

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) { console.log(`skip missing ${f}`); continue; }
  const raw = readFileSync(f, "utf8");
  const d = JSON.parse(raw);
  const out = [];
  const pathOf = (r) => r.path || r.url.replace("https://sipiteno.com", "");
  // Keep the file's existing order for paid entries, then append the missing paid tools.
  const order = [];
  for (const r of d.resources || []) { const pth = pathOf(r); if (paidSet.has(pth) && !order.includes(pth)) order.push(pth); }
  for (const pth of paidPaths) if (!order.includes(pth)) order.push(pth);
  for (const path of order) {
    const have = (d.resources || []).find((r) => (r.path || r.url.replace("https://sipiteno.com", "")) === path) || known.get(path);
    if (have) out.push(have);
    else if (bySlug.has(path)) out.push(catalogEntry(bySlug.get(path)));
  }
  const before = (d.resources || []).length;
  d.resources = out;
  const next = JSON.stringify(d, null, 2) + (raw.endsWith("\n") ? "\n" : "");
  if (next !== raw) writeFileSync(f, next);
  const extra = out.filter((r) => !paidSet.has(r.path || r.url.replace("https://sipiteno.com", ""))).length;
  console.log(`well-known ${f}: resources ${before} -> ${out.length} (paid set ${paidSet.size}, non-paid left ${extra})`);
}
