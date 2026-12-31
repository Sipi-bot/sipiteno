// Regression tests for the 2026-12-31 API quality fix pack (items 12-13).
// Run: node tests-x402/test-api-quality-pack-20261231.mjs
import { readFileSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";
import { discoveryFor, shortServiceName } from "../api/_lib/x402-discovery-meta.mjs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

// Signed receipts are spec only: no unqualified live claim on discovery surfaces.
for (const f of ["scripts/gen-llms-short.mjs", "scripts/sync-well-known-paid.mjs", "llms.txt", "public/llms.txt"]) {
  const s = readFileSync(f, "utf8");
  ok(!/may return a signed receipt/i.test(s), `${f}: no signed-receipt live claim`);
  ok(/signed receipts are spec only/i.test(s), `${f}: signed receipts labelled spec only`);
}

// Service names: <=32, unique, no mid-word truncation of the known pairs.
const names = PAID.map((p) => discoveryFor(p.tool).serviceName);
ok(names.every((n) => n.length <= 32), "all serviceNames <= 32 chars");
ok(new Set(names).size === names.length, `duplicate serviceNames = 0 (${names.length} tools)`);
ok(shortServiceName("Sipiteno Cart Abandonment Recovery Math") !== shortServiceName("Sipiteno Cart Abandonment Recovery"), "cart pair distinct");
ok(shortServiceName("Sipiteno Free Shipping Threshold Fit") !== shortServiceName("Sipiteno Free Shipping Threshold Optimizer"), "free-shipping pair distinct");

// Manifest completeness at source: every paid tool has tags.
const noTags = PAID.filter((p) => !discoveryFor(p.tool).tags.length).map((p) => p.slug);
ok(noTags.length === 0, `missing tags = 0 (${noTags.join(",") || "none"})`);

// Preview naming: paid slug ending in -preview gets a free-preview alias,
// and no generator or router source derives preview-preview.
for (const f of ["scripts/sync-well-known-paid.mjs", "scripts/gen-openapi.mjs", "api/x402/[tool].mjs"]) {
  const s = readFileSync(f, "utf8");
  ok(s.includes("subject-line-length-free-preview"), `${f}: free-preview special case present`);
}
const subject = PAID.find((p) => p.slug === "subject-line-length-preview");
ok(Boolean(subject) && !subject.tool.description.includes("preview-preview"), "subject-line description has no preview-preview");

// No-input preview examples for the three audited tools point at stable
// first-party pages, not example.com paths that 404 into a 424.
for (const slug of ["affiliate-program-audit", "subscription-recovery-readiness", "review-schema-mismatch"]) {
  const t = PAID.find((p) => p.slug === slug);
  ok(Boolean(t) && String(t.tool.exampleQuery.url).startsWith("https://sipiteno.com"), `${slug} example is first-party`);
}

// OpenAPI preview coverage by extension on the committed document.
const oa = JSON.parse(readFileSync("public/openapi.json", "utf8"));
const ops = Object.entries(oa.paths).flatMap(([p, ms]) => Object.values(ms).filter((o) => o && typeof o === "object").map((o) => [p, o]));
const withPreview = ops.filter(([, o]) => o["x-sipiteno-preview"]);
ok(withPreview.length >= 1000, `x-sipiteno-preview coverage ${withPreview.length} ops`);

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
