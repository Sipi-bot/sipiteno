#!/usr/bin/env node
// Build public/data/price-benchmarks.json from the x402 manifest (prices parsed from descriptions).
import fs from "node:fs";
import path from "node:path";
const H = "/Users/sipi/sipiteno";
const mani = JSON.parse(fs.readFileSync(path.join(H, "public/.well-known/x402"), "utf8"));

const prices = [];
const byTagRaw = {};
for (const r of mani.resources) {
  const m = String(r.description).match(/\$([0-9]+(?:\.[0-9]+)?)\s*USDC/);
  if (!m) continue;
  const p = parseFloat(m[1]);
  if (!(p > 0 && p <= 1000)) continue;
  prices.push(p);
  const cat = r.category || "uncategorized";
  (byTagRaw[cat] ||= []).push(p);
}

const stats = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const q = (f) => s[Math.min(s.length - 1, Math.max(0, Math.floor(f * (s.length - 1))))];
  return { count: s.length, median_price: q(0.5), p25: q(0.25), p75: q(0.75), min: s[0], max: s[s.length - 1] };
};

const byPrice = {};
for (const p of prices) byPrice[String(p)] = (byPrice[String(p)] || 0) + 1;
const modePrice = Object.entries(byPrice).sort((a, b) => b[1] - a[1])[0];

const byTag = {};
for (const [t, arr] of Object.entries(byTagRaw)) {
  if (arr.length >= 5) byTag[t] = stats(arr);
}

const out = {
  generated_at: new Date().toISOString(),
  source: "sipiteno x402 catalog manifest (public/.well-known/x402)",
  overall: stats(prices),
  mode: { price: parseFloat(modePrice[0]), count: modePrice[1] },
  by_price: byPrice,
  by_tag: byTag,
};
fs.mkdirSync(path.join(H, "public/data"), { recursive: true });
fs.writeFileSync(path.join(H, "public/data/price-benchmarks.json"), JSON.stringify(out, null, 2) + "\n");
console.log("tools priced:", prices.length, "| median:", out.overall.median_price, "| mode:", modePrice[0] + "x" + modePrice[1], "| tags:", Object.keys(byTag).length);
