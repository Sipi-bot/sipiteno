#!/usr/bin/env node
// Fail the build if the retired Coinbase payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85
// appears in served payment or discovery data.
// Sample/test text that is not payment terms is allowlisted by path.
import fs from "node:fs";
import path from "node:path";

const OLD = "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85";
const ROOT = process.cwd();

const SCAN_DIRS = ["public", "dist", "api"];
const SKIP_DIR_NAMES = new Set(["node_modules", ".git", ".vercel"]);

// Not served as payment terms: tests, fixtures, historical notes, one-off scripts.
const ALLOW_PREFIXES = [
  "tests/",
  "tests-x402/",
  "scripts/",
];
const ALLOW_FILES = new Set([
  "settle-batch.json",
  "settle-results.json",
  "settle-results6.json",
]);

const TEXT_EXT = new Set([
  ".json", ".txt", ".html", ".xml", ".js", ".mjs", ".cjs", ".ts", ".tsx",
  ".md", ".yml", ".yaml", ".csv", ".svg", "",
]);

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join("/");
}

function allowed(r) {
  if (ALLOW_FILES.has(r)) return true;
  return ALLOW_PREFIXES.some((pre) => r.startsWith(pre));
}

function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch { return; }
  for (const ent of entries) {
    if (SKIP_DIR_NAMES.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (ent.isFile()) out.push(full);
  }
}

const files = [];
for (const d of SCAN_DIRS) {
  const full = path.join(ROOT, d);
  if (fs.existsSync(full)) walk(full, files);
}

const hits = [];
for (const file of files) {
  const r = rel(file);
  if (allowed(r)) continue;
  const ext = path.extname(file).toLowerCase();
  if (!TEXT_EXT.has(ext) && ext !== "") continue;
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch { continue; }
  const lower = text.toLowerCase();
  if (!lower.includes(OLD)) continue;
  let count = 0;
  let idx = 0;
  while ((idx = lower.indexOf(OLD, idx)) !== -1) { count++; idx += OLD.length; }
  hits.push({ file: r, count });
}

if (hits.length) {
  console.error("FATAL: retired payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85 found in served payment/discovery data:");
  for (const h of hits) console.error("  " + h.count + "  " + h.file);
  process.exit(1);
}
console.log("old-payto guard: 0 retired-wallet occurrences in public/, dist/, and api/");
