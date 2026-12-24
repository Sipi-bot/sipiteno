#!/usr/bin/env node
// Coverage sync: every tool module must exist in openapi.json, both llms.txt
// files, and get a pSEO page. Adds what's missing; never removes.
// Run `node scripts/gen-x402-tool-pages.mjs` afterwards to build new pages.
import fs from "fs";
import { readdirSync, readFileSync, existsSync } from "fs";
import { pathToFileURL } from "url";
import path from "path";

const DIR = path.resolve("api/_lib/x402tools");
const files = readdirSync(DIR).filter(f => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));

const mani = JSON.parse(readFileSync("public/.well-known/x402", "utf8"));
const oa = JSON.parse(readFileSync("public/openapi.json", "utf8"));

const CLOSED = new Set(["x402-extract-vins","x402-extract-imeis","x402-extract-pluscodes","x402-extract-bloodtypes","x402-extract-shoesizes","x402-morse-code"]);

const shortDesc = (t) => {
  let d = t.description || "";
  if (d.startsWith(t.slug)) d = d.slice(t.slug.length).trim();
  for (const cut of [" Params:", " Deterministic math", " Pure math", " Offline arithmetic", " Verdict "]) {
    const i = d.indexOf(cut);
    if (i > 40) d = d.slice(0, i);
  }
  if (d.length > 180) d = d.slice(0, 180).replace(/\s+\S*$/, "") + "...";
  return d.trim();
};

let addedOa = 0, updatedOa = 0, addedLlms = 0, missingPage = [], missingMani = [];
const llmsLines = { root: [], pub: [] };

for (const f of files) {
  const mod = await import(pathToFileURL(path.join(DIR, f)).href);
  let tool = null;
  for (const v of Object.values(mod)) {
    if (v && typeof v === "object" && v.slug && (v.outputSchema || v.run)) { tool = v; break; }
  }
  if (!tool) continue;
  const slug = tool.slug;
  if (CLOSED.has(f.replace(/\.mjs$/, ""))) continue;
  const apiPath = (tool.path || `/api/x402/${slug}`).replace(/^https:\/\/sipiteno\.com/, "");
  const url = "https://sipiteno.com" + apiPath;

  // manifest
  if (!mani.resources.some(r => r.url.replace("https://sipiteno.com", "") === apiPath)) {
    missingMani.push(slug);
  }

  // openapi
  if (!oa.paths[apiPath] && oa.paths["/api/x402/" + slug.replace(/^x402-/, "")] === undefined) {
    const params = Object.entries(tool.params || {}).map(([name, p]) => ({
      name, in: "query", required: (tool.required || []).includes(name),
      schema: { type: "string" },
      description: (p && p.description) || name,
      example: String((tool.exampleQuery || {})[name] ?? "")
    }));
    const op = {
      summary: (tool.serviceName || slug).replace(/^Sipiteno /, ""),
      description: tool.description || "",
      parameters: params,
      responses: { "200": { description: "result" }, "402": { description: "x402 v2 payment challenge" } }
    };
    // paid routes must carry x-payment-info discovery metadata
    if (tool.priceAtomic !== undefined) {
      op["x-payment-info"] = {
        offers: [{
          intent: "charge", method: "x402", amount: String(tool.priceAtomic),
          currency: "usdc", description: tool.serviceName || slug
        }],
        price: { mode: "fixed", currency: "USD", amount: (tool.priceAtomic / 1e6).toString() },
        protocols: [{ x402: {} }, { mpp: { method: "x402", intent: "charge", currency: "USDC" } }]
      };
    }
    oa.paths[apiPath] = { get: op };
    addedOa++;
  } else if (tool.priceAtomic !== undefined) {
    // Price/description drift: tool modules are the source of truth. Update the
    // existing openapi entry when the module price or description changed.
    const op0 = oa.paths[apiPath].get || oa.paths[apiPath].post;
    if (op0) {
      let changed = false;
      const xpi = op0["x-payment-info"];
      const newAtomic = String(tool.priceAtomic);
      const newUsd = (tool.priceAtomic / 1e6).toString();
      if (xpi) {
        if (Array.isArray(xpi.offers) && xpi.offers[0] && xpi.offers[0].amount !== newAtomic) {
          xpi.offers[0].amount = newAtomic; changed = true;
        }
        if (xpi.price && xpi.price.amount !== newUsd) { xpi.price.amount = newUsd; changed = true; }
        if (!Array.isArray(xpi.offers) && xpi.amount !== undefined && xpi.amount !== newAtomic) {
          xpi.amount = newAtomic; changed = true;
        }
      }
      if (op0.description !== tool.description) { op0.description = tool.description; changed = true; }
      if (changed) updatedOa++;
    }
  }

  // llms.txt (bullet format, consistent with premium entries)
  const short = (tool.serviceName || slug).replace(/^Sipiteno /, "");
  const price = tool.priceLabel ? (String(tool.priceLabel).match(/\$[0-9.]+/) || ["free"])[0] : "free";
  const line = `- [${short}](${url}): ${slug} ${shortDesc(tool)} ${price === "free" ? "" : price + "/call."}`.replace(/\s+/g, " ").trim();
  for (const [key, file] of [["root", "llms.txt"], ["pub", "public/llms.txt"]]) {
    if (!readFileSync(file, "utf8").includes(apiPath + ")") && !readFileSync(file, "utf8").includes("GET " + url)) {
      llmsLines[key].push(line);
    }
  }

  // page
  if (!existsSync(`public/x402-tools/${slug}/index.html`)) missingPage.push(slug);
}

fs.writeFileSync("public/openapi.json", JSON.stringify(oa, null, 2) + "\n");
for (const [key, file] of [["root", "llms.txt"], ["pub", "public/llms.txt"]]) {
  if (llmsLines[key].length) {
    let txt = fs.readFileSync(file, "utf8");
    if (!txt.endsWith("\n")) txt += "\n";
    txt += llmsLines[key].join("\n") + "\n";
    fs.writeFileSync(file, txt);
  }
}

console.log("openapi paths added:", addedOa, "| prices/descriptions updated:", updatedOa);
console.log("llms lines added: root", llmsLines.root.length, "pub", llmsLines.pub.length);
console.log("pages missing (gen after):", missingPage.length, missingPage.slice(0, 12).join(","));
console.log("manifest missing:", missingMani.join(",") || "none");
await import("./gen-openapi.mjs");
