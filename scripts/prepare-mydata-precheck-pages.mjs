#!/usr/bin/env node
// prepare-mydata-precheck-pages.mjs (SWE, 16 Dec 2026, QA P1-2).
// Run ONLY after mydata-precheck-20261216 has been rebased onto the final seo-fixes-20261216 HEAD
// (decision: SEO ships first; myDATA goes in the same deploy). Then:
//   1. node scripts/sync-mydata-precheck.mjs        manifest + openapi + llms.txt line (adds a section if "### Invoice" is missing)
//   2. node scripts/prepare-mydata-precheck-pages.mjs
//        runs the SEO generator scripts/gen-x402-tool-pages.mjs, keeps ONLY public/x402-tools/mydata-precheck/,
//        restores every other existing tool page byte-for-byte except its footer count
//        ("runs N machine-payable APIs", N = paid registry count from scripts/seo-facts.mjs),
//        and removes any page directory the generator newly created for a non-/api/x402/<slug> resource
//        (seen on SEO f39604d64: public/x402-tools/https:/sipiteno.com/api/x402/, which leaked into the sitemap).
//   3. SKIP_SEARCH_PINGS=1 npm run build
//        apply-seo-static adds the /x402-tools row (only for tools whose page exists), gen-llms-short writes
//        the llms-full.txt full list and the short llms.txt, generate-sitemap adds the sitemap entry,
//        sync-well-known-paid adds mydata to /.well-known/x402.json, counts come from the registry -> 602.
//   4. Review git diff + git status (no stray public/x402-tools/https:* dirs), then commit locally.
// Nothing here pushes or deploys.
import { existsSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { toolFacts } from "./seo-facts.mjs";

if (!existsSync("scripts/seo-facts.mjs")) {
  console.error("STOP: scripts/seo-facts.mjs not found. This branch is not rebased onto seo-fixes-20261216 yet; rebase first.");
  process.exit(2);
}
const mani = JSON.parse(readFileSync("public/.well-known/x402", "utf8"));
if (!mani.resources.some((r) => r.url === "https://sipiteno.com/api/x402/mydata-precheck")) {
  console.error("STOP: mydata-precheck missing from public/.well-known/x402; run node scripts/sync-mydata-precheck.mjs first.");
  process.exit(2);
}
const ROOT = "public/x402-tools";
const ME = "mydata-precheck";
const snapshot = new Map(); // relpath -> content
const before = new Set(readdirSync(ROOT));
function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else snapshot.set(p, readFileSync(p));
  }
}
walk(ROOT);

execFileSync(process.execPath, ["scripts/gen-x402-tool-pages.mjs"], { stdio: "inherit" });

// restore every pre-existing file except the footer count
const N = toolFacts().count;
let restored = 0, footers = 0;
for (const [p, buf] of snapshot) {
  if (p.startsWith(join(ROOT, ME) + "/")) continue;
  let s = buf.toString("utf8");
  const t = s.replace(/Sipiteno runs \d+ machine-payable APIs on Base\./, () => { footers++; return "Sipiteno runs " + N + " machine-payable APIs on Base."; });
  if (!existsSync(p) || readFileSync(p, "utf8") !== t) { writeFileSync(p, t); restored++; }
}
// drop directories the generator created for resources that are not /api/x402/<slug>
const removed = [];
for (const n of readdirSync(ROOT)) {
  if (n === ME || (before.has(n) && !n.startsWith("https:"))) continue;
  // only if git does not track it (SEO f39604d64 tracks two such dirs; leave tracked ones alone)
  let tracked = "";
  try { tracked = execFileSync("git", ["ls-files", "--", join(ROOT, n)], { encoding: "utf8" }).trim(); } catch { tracked = "unknown"; }
  if (tracked && tracked !== "unknown") {
    // partly tracked: drop only the untracked files the generator added under it
    const drop = [];
    const scan = (d) => { for (const f of readdirSync(d)) { const q = join(d, f); if (statSync(q).isDirectory()) scan(q); else { let t = ""; try { t = execFileSync("git", ["ls-files", "--", q], { encoding: "utf8" }).trim(); } catch { t = "unknown"; } if (!t) drop.push(q); } } };
    scan(join(ROOT, n));
    for (const q of drop) rmSync(q, { force: true });
    removed.push(n + " (tracked by git, kept; removed untracked files: " + (drop.join(", ") || "none") + ")");
    continue;
  }
  if (tracked === "unknown") { removed.push(n + " (git unavailable, kept)"); continue; }
  rmSync(join(ROOT, n), { recursive: true, force: true });
  removed.push(n);
}
if (!existsSync(join(ROOT, ME, "index.html"))) {
  console.error("FAIL: public/x402-tools/mydata-precheck/index.html was not generated.");
  process.exit(1);
}
console.log("OK: tool page " + join(ROOT, ME, "index.html") + "; other pages restored " + restored + " (footer count -> " + N + " on " + footers + "); removed stray dirs: " + (removed.join(", ") || "none"));
console.log("Next: SKIP_SEARCH_PINGS=1 npm run build, then check the /x402-tools row, sitemap entry, llms-full.txt entry and count 602.");
