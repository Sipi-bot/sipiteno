#!/usr/bin/env node
// Discovery sync for mydata-precheck (pm-cuts/mydata-precheck-2026-12-16.md): adds the paid route to
// public/.well-known/x402 (resources + services), public/openapi.json and llms.txt (root + public).
// Idempotent. Price comes from the tool module ($0.01). Run from the repo root.
import fs from "fs";
import { mydataPrecheckTool as t } from "../api/_lib/x402tools/mydata-precheck.mjs";
import { discoveryFor } from "../api/_lib/x402-discovery-meta.mjs";

const URL = "https://sipiteno.com" + t.path;
const PREVIEW = "/api/x402/mydata-precheck-preview";
const usd = (t.priceAtomic / 1e6).toFixed(2);
const longDesc = t.description + " Params: " + Object.keys(t.params).map((k) => k + "=").join(", ") + ". Free preview at " + PREVIEW + ".";

// 1. manifest
const mp = "public/.well-known/x402";
const mani = JSON.parse(fs.readFileSync(mp, "utf8"));
const tmpl = mani.resources.find((r) => r.url.endsWith("/api/x402/vat-check"));
if (!mani.resources.some((r) => r.url === URL)) {
  mani.resources.push({ url: URL, description: longDesc, methods: ["POST"], category: "Invoice", path: t.path, method: "POST", priceUsdc: Number(usd),
    accepts: [{ ...tmpl.accepts[0], amount: String(t.priceAtomic) }], output: "application/json", network: "eip155:8453", x402Version: 2 });
}
if (!mani.services.some((s) => s.name === t.slug)) {
  const st = mani.services.find((s) => s.name === "vat-check");
  mani.services.push({ ...st, id: "sipiteno." + t.slug, name: t.slug, description: t.description.slice(0, 300), endpoint: URL, method: "POST", price_atomic: t.priceAtomic, price_usdc: usd, category: "Invoice", preview: "https://sipiteno.com" + PREVIEW });
}
fs.writeFileSync(mp, JSON.stringify(mani, null, 2));

// 2. openapi
const op = "public/openapi.json";
const oa = JSON.parse(fs.readFileSync(op, "utf8"));
const summary = "Pre-check a Greek myDATA invoice before sending it to AADE";
const props = {};
for (const [k, p] of Object.entries(t.params)) props[k] = { type: p.type || "string", description: p.description };
oa.paths[t.path] = { post: {
  operationId: "api_x402_mydata_precheck", summary, description: t.description, tags: ["x402"],
  "x-payment-info": { offers: [{ intent: "charge", method: "x402", amount: String(t.priceAtomic), currency: "usdc", description: summary }], price: { mode: "fixed", currency: "USD", amount: usd }, protocols: [{ x402: {} }, { mpp: { method: "x402", intent: "charge", currency: "USDC" } }] },
  requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: props }, example: t.exampleQuery } } },
  responses: { "200": { description: "Precheck report (pass, errors[], warnings[], aade_doc_version, disclaimer)", content: { "application/json": { schema: t.outputSchema } } }, "400": { description: "Invalid input; nothing charged" }, "402": { description: "Payment Required" } },
} };
fs.writeFileSync(op, JSON.stringify(oa, null, 2) + "\n");

// 3. llms.txt (root + public), under "### Invoice"
const line = "- [" + t.slug + "](" + URL + ") - POST. " + longDesc;
for (const f of ["llms.txt", "public/llms.txt"]) {
  let txt = fs.readFileSync(f, "utf8");
  if (txt.includes("](" + URL + ")")) continue;
  const i = txt.indexOf("### Invoice\n");
  if (i >= 0) {
    // pre-SEO layout: append at the end of the "### Invoice" section
    let end = txt.indexOf("\n\n###", i + 12);
    if (end < 0) end = txt.replace(/\s*$/, "").length;
    txt = txt.slice(0, end) + "\n" + line + txt.slice(end);
  } else {
    // SEO short llms.txt (no per-tool sections): put the line in its own small section before
    // "## Machine-readable discovery", else before "## Other Sipiteno offers", else at the end.
    const block = "## Invoice pre-check\n\n" + line + "\n\n";
    const anchors = ["## Machine-readable discovery", "## Other Sipiteno offers"].map((a) => txt.indexOf("\n" + a)).filter((x) => x >= 0);
    if (anchors.length) { const at = Math.min(...anchors) + 1; txt = txt.slice(0, at) + block + txt.slice(at); }
    else txt = txt.replace(/\s*$/, "\n\n") + block.replace(/\n\n$/, "\n");
  }
  fs.writeFileSync(f, txt);
}
console.log("synced", t.slug, "price $" + usd, "resources", mani.resources.length, "openapi paths", Object.keys(oa.paths).length, "discovery", discoveryFor(t).serviceName);

