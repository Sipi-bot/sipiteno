// Generates public/data/x402-price-snapshot.json from every tool module.
// Scans api/_lib/x402tools/*.mjs (like sync-coverage), imports each, reads
// slug/priceAtomic, and takes the category from the generated manifest.
// Consumed by x402-price-intel. Run after sync-wave32 in the build pipeline.
import fs from "fs";
import { pathToFileURL } from "url";
import path from "path";
import { readdirSync } from "fs";

const H = "/Users/sipi/sipiteno";
const DIR = path.join(H, "api/_lib/x402tools");
const files = readdirSync(DIR).filter(f => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));

// category map from the generated manifest
const mani = JSON.parse(fs.readFileSync(path.join(H, "public/.well-known/x402"), "utf8"));
const res = mani.resources || mani;
const catBySlug = {};
for (const r of res) {
  const slug = String(r.url || "").split("/").pop();
  if (slug) catBySlug[slug] = r.category || "utilities";
}

const entries = [];
for (const f of files) {
  const slug = f.replace(/\.mjs$/, "");
  try {
    const m = await import(pathToFileURL(path.join(DIR, f)).href);
    const key = Object.keys(m).find(k => m[k] && typeof m[k] === "object" && m[k].priceAtomic !== undefined);
    const t = key ? m[key] : null;
    if (!t || typeof t.priceAtomic !== "number") continue;
    entries.push({ slug, priceAtomic: t.priceAtomic, price_usd: t.priceAtomic / 1e6, category: catBySlug[slug] || "utilities" });
  } catch { /* skip non-tool modules like common.mjs */ }
}

fs.mkdirSync(path.join(H, "public/data"), { recursive: true });
fs.writeFileSync(path.join(H, "public/data/x402-price-snapshot.json"), JSON.stringify({ generated_at: new Date().toISOString(), count: entries.length, entries }));
console.log("PRICE SNAPSHOT DONE:", entries.length);
