// Catalog access for the discovery-only MCP at /mcp/directory.
// Source: the same registry that serves https://sipiteno.com/.well-known/x402
// (public/.well-known/x402 in the deployment). Read-only.
import fs from "node:fs";
import path from "node:path";

// The full manifest lives at /.well-known/x402.json; /.well-known/x402 is the compact
// Agent402 view in the deployed output. Prefer the full copy, fall back to x402.
const CANDIDATES = [
  path.join(process.cwd(), "public", ".well-known", "x402.json"),
  path.join(process.cwd(), ".well-known", "x402.json"),
  path.join(process.cwd(), "public", ".well-known", "x402"),
  path.join(process.cwd(), ".well-known", "x402"),
];
const LIVE_CATALOG_URL = "https://sipiteno.com/.well-known/x402.json";
const CACHE_MS = 5 * 60 * 1000;
let cache = null;

export const ASSET_DECIMALS = {
  "eip155:8453:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": 6,
  "eip155:56:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": 18,
  "eip155:42220:0xceba9300f2b948710d2653dd7b07f33a8b32118c": 6,
};
export const NETWORK_NAMES = { "eip155:8453": "Base", "eip155:56": "BSC", "eip155:42220": "Celo", "tempo:4217": "Tempo" };

function normalize(doc) {
  if (!doc || !Array.isArray(doc.resources)) throw new Error("catalog_invalid");
  return doc;
}

export async function loadCatalog(deps = {}) {
  if (deps.catalog) return normalize(deps.catalog);
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.doc;
  for (const p of CANDIDATES) {
    try {
      const doc = normalize(JSON.parse(fs.readFileSync(p, "utf8")));
      cache = { at: Date.now(), doc };
      return doc;
    } catch { /* try next */ }
  }
  const f = deps.fetch || globalThis.fetch;
  const res = await f(LIVE_CATALOG_URL, { redirect: "manual", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" } });
  if (res.status !== 200) throw new Error("catalog_unavailable");
  const doc = normalize(await res.json());
  cache = { at: Date.now(), doc };
  return doc;
}

export function slugOf(r) {
  const p = String(r.path || new URL(r.url).pathname);
  return p.replace(/^\/api\/x402\//, "").replace(/^\/api\//, "").replace(/^\/+|\/+$/g, "") || "catalog";
}

export function findResource(doc, name) {
  const want = String(name || "").trim().toLowerCase().replace(/_/g, "-");
  if (!want) return null;
  return doc.resources.find((r) => slugOf(r).toLowerCase() === want) || null;
}

export function findResourceByUrl(doc, u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  const p = url.pathname.replace(/\/+$/, "");
  return doc.resources.find((r) => String(r.path || "").replace(/\/+$/, "") === p) || null;
}

export function decimalsFor(network, asset, extra) {
  const k = String(network || "") + ":" + String(asset || "").toLowerCase();
  if (k in ASSET_DECIMALS) return ASSET_DECIMALS[k];
  const d = extra && Number(extra.decimals);
  if (Number.isInteger(d) && d >= 0 && d <= 36) return d;
  return null;
}

// Atomic integer string -> decimal string, exact (BigInt), trailing zeros trimmed.
export function atomicToDecimal(amount, decimals) {
  const s = String(amount ?? "").trim();
  if (!/^\d+$/.test(s) || decimals == null) return null;
  if (decimals === 0) return s.replace(/^0+(?=\d)/, "");
  const padded = s.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals).replace(/^0+(?=\d)/, "");
  const frac = padded.slice(-decimals).replace(/0+$/, "");
  return frac ? whole + "." + frac : whole;
}

export function assetLabel(network, asset) {
  const k = String(network || "") + ":" + String(asset || "").toLowerCase();
  return k in ASSET_DECIMALS ? "USDC" : String(asset || "");
}

function oneLine(text, max = 160) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  const m = s.match(/^.*?[.!?](?=\s|$)/);
  let out = m ? m[0] : s;
  if (out.length > max) out = out.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return out;
}

export function networksOf(r) {
  return [...new Set((r.accepts || []).map((a) => a.network).filter(Boolean))];
}

export function summaryOf(r, lastChecked) {
  return {
    name: slugOf(r),
    title: String(r.serviceName || slugOf(r)),
    summary: oneLine(r.description),
    category: r.category || null,
    price_usd: r.price_usdc != null ? String(r.price_usdc) : null,
    asset: "USDC",
    networks: networksOf(r),
    http_route: (r.method || "GET") + " https://sipiteno.com" + r.path,
    preview_url: r.preview || null,
    last_checked: lastChecked || null,
  };
}

