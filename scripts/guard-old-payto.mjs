#!/usr/bin/env node
// Fail the build if the retired Coinbase payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85
// appears in served payment or discovery data, scripts/, or repo-root scripts.
// Exceptions are exact paths only.
import fs from "node:fs";
import path from "node:path";

// Match without the 0x prefix to detect bare and ABI-padded addresses too.
const OLD = "e30f9cf88d8aa89b7265685318a7ab085d8e4b85";
const ROOT = process.cwd();

const SCAN_DIRS = ["public", "dist", "api"];
const SKIP_DIR_NAMES = new Set(["node_modules", ".git", ".vercel"]);

const TEXT_EXT = new Set([
  ".json", ".txt", ".html", ".xml", ".js", ".mjs", ".cjs", ".ts", ".tsx",
  ".md", ".yml", ".yaml", ".csv", ".svg", "",
]);

// Exact paths allowed only in the script scan. They never exempt
// anything under public/, dist/ or api/.
const SCRIPT_ALLOW_FILES = new Set([
  "scripts/guard-old-payto.mjs", // Defines the address that this guard blocks.
  "settle-batch.json",           // Historical settlement records.
  "settle-results.json",
  "settle-results6.json",
]);

// Narrow exception: paid-call-proof.mjs must contain the retired payTo once
// to reject it. Only the first occurrence of this exact line is ignored; any
// other occurrence in that file still fails.
const EXEMPT_FILE = "scripts/paid-call-proof.mjs";
const EXEMPT_LINE = 'const RETIRED_PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";';

const ROOT_SCRIPT_EXT = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts",
  ".py", ".sh", ".bash", ".zsh", ".rb", ".pl", ".ps1",
]);

const isEnvFile = (name) => name === ".env" || name.startsWith(".env.");

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join("/");
}

const errors = [];
function readError(p, err) {
  errors.push({ file: rel(p) || ".", code: err.code || err.message });
}

function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (err) { readError(dir, err); return; }
  for (const ent of entries) {
    if (SKIP_DIR_NAMES.has(ent.name) || isEnvFile(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (ent.isFile()) out.push(full);
  }
}

function walkIfPresent(dir, out) {
  const full = path.join(ROOT, dir);
  try { fs.lstatSync(full); }
  catch (err) {
    if (err.code === "ENOENT") return;
    readError(full, err);
    return;
  }
  walk(full, out);
}

// Join adjacent quoted literals: "a" + 'b', Python implicit concatenation,
// and literals separated only by whitespace or line breaks.
const QUOTE = /(?:"""|'''|["'\x60])/.source;
const ADJACENT_LITERALS = new RegExp(QUOTE + /\s*(?:\+\s*)?(?:[rubf]{1,2})?/.source + QUOTE, "g");
const CONTINUATION = /\\\r?\n/g;

function normalize(lower) {
  return lower.replace(CONTINUATION, "").replace(ADJACENT_LITERALS, "");
}

function countOccurrences(text) {
  let count = 0;
  let idx = 0;
  while ((idx = text.indexOf(OLD, idx)) !== -1) { count++; idx += OLD.length; }
  return count;
}

const files = [];
for (const d of SCAN_DIRS) walkIfPresent(d, files);

const scriptFiles = [];
walkIfPresent("scripts", scriptFiles);
let rootEntries = [];
try { rootEntries = fs.readdirSync(ROOT, { withFileTypes: true }); }
catch (err) { readError(ROOT, err); }
for (const ent of rootEntries) {
  if (!ent.isFile() || isEnvFile(ent.name)) continue;
  const full = path.join(ROOT, ent.name);
  const ext = path.extname(ent.name).toLowerCase();
  if (ROOT_SCRIPT_EXT.has(ext) || ent.name === "package.json") {
    scriptFiles.push(full);
  } else if (ext === "") {
    try {
      if (fs.statSync(full).mode & 0o111) scriptFiles.push(full);
    } catch (err) { readError(full, err); }
  }
}

const hits = [];
const scans = [
  ...files.map((file) => ({ file, script: false })),
  ...scriptFiles.map((file) => ({ file, script: true })),
];
for (const { file, script } of scans) {
  const r = rel(file);
  if (r.split("/").some(isEnvFile)) continue;
  const ext = path.extname(file).toLowerCase();
  if (script) {
    if (SCRIPT_ALLOW_FILES.has(r)) continue;
  } else {
    if (!TEXT_EXT.has(ext) && ext !== "") continue;
  }
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch (err) { readError(file, err); continue; }
  const lower = text.toLowerCase();
  let count = Math.max(countOccurrences(lower), countOccurrences(normalize(lower)));
  if (script && r === EXEMPT_FILE && count) {
    // Ignore only the first occurrence of the exact RETIRED_PAYTO constant
    // line; every other occurrence in this file still fails.
    const lines = text.split("\n");
    const exactLineHits = lines.indexOf(EXEMPT_LINE) !== -1 ? 1 : 0;
    count = Math.max(0, count - Math.min(1, exactLineHits));
  }
  if (count) hits.push({ file: r, count });
}

if (errors.length) {
  console.error("FATAL: old-payto guard could not read the following paths:");
  for (const e of errors) console.error("  " + e.file + " (" + e.code + ")");
}
if (hits.length) {
  console.error("FATAL: retired payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85 found in served payment/discovery data or scripts:");
  for (const h of hits) console.error("  " + h.count + "  " + h.file);
}
if (errors.length || hits.length) process.exit(1);
console.log("old-payto guard: 0 retired-wallet occurrences in public/, dist/, api/, scripts/, and repo-root scripts");
