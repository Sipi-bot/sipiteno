#!/usr/bin/env node
// Fail the build if the retired Coinbase payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85
// appears in served payment or discovery data, scripts/, or repo-root scripts.
// Sample/test text that is not payment terms is allowlisted by path.
import fs from "node:fs";
import path from "node:path";

const OLD = "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85";
const ROOT = process.cwd();

const SCAN_DIRS = ["public", "dist", "api"];
const SKIP_DIR_NAMES = new Set(["node_modules", ".git", ".vercel"]);

// Not served as payment terms: tests, fixtures, historical notes.
const ALLOW_PREFIXES = [
  "tests/",
  "tests-x402/",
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

// Separate, narrow exceptions for the script scan only. They never exempt
// anything under public/, dist/ or api/.
const SCRIPT_ALLOW_FILES = new Set([
  "scripts/guard-old-payto.mjs", // Defines the address that this guard blocks.
  "settle-batch.json",           // Historical settlement records.
  "settle-results.json",
  "settle-results6.json",
]);

const ROOT_SCRIPT_EXT = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts",
  ".py", ".sh", ".bash", ".zsh", ".rb", ".pl", ".ps1",
]);

function scriptAllowed(r) {
  if (SCRIPT_ALLOW_FILES.has(r)) return true;
  const parts = r.split("/");
  const name = parts[parts.length - 1];
  const ext = path.extname(name).toLowerCase();
  // Documentation.
  if (ext === ".md" || ext === ".mdx" || ext === ".rst") return true;
  // Tests and fixtures.
  if (/\.(test|spec)\.[^.]+$/.test(name)) return true;
  if (/^(test_.+|.+_test)\.py$/.test(name)) return true;
  const dirs = parts.slice(1, -1);
  if (r.startsWith("scripts/") && dirs.some((d) =>
    ["tests", "__tests__", "fixtures", "__fixtures__"].includes(d))) return true;
  return false;
}

const isEnvFile = (name) => name === ".env" || name.startsWith(".env.");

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

const scriptFiles = [];
if (fs.existsSync(path.join(ROOT, "scripts"))) {
  walk(path.join(ROOT, "scripts"), scriptFiles);
}
for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!ent.isFile() || isEnvFile(ent.name)) continue;
  const full = path.join(ROOT, ent.name);
  const ext = path.extname(ent.name).toLowerCase();
  if (ROOT_SCRIPT_EXT.has(ext) || ent.name === "package.json") {
    scriptFiles.push(full);
  } else if (ext === "" && (fs.statSync(full).mode & 0o111)) {
    scriptFiles.push(full);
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
    if (scriptAllowed(r)) continue;
  } else {
    if (allowed(r)) continue;
    if (!TEXT_EXT.has(ext) && ext !== "") continue;
  }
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
  console.error("FATAL: retired payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85 found in served payment/discovery data or scripts:");
  for (const h of hits) console.error("  " + h.count + "  " + h.file);
  process.exit(1);
}
console.log("old-payto guard: 0 retired-wallet occurrences in public/, dist/, api/, scripts/, and repo-root scripts");
