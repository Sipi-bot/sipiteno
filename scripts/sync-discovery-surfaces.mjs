#!/usr/bin/env node
// sync-discovery-surfaces.mjs: keep the discovery surfaces the build did not
// regenerate (agent.json counts, Postman collection) aligned with the paid
// route registry, so check-discovery-counts.mjs validates built output that
// matches production instead of stale committed counts. Idempotent.
import { readFileSync, writeFileSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";

const paid = PAID.length;

function syncCount(path, pattern, replacement) {
  const doc = JSON.parse(readFileSync(path, "utf8"));
  const before = String(doc.description || "");
  if (!pattern.test(before)) {
    throw new Error(`${path} description does not match ${pattern}: ${before}`);
  }
  doc.description = before.replace(pattern, replacement);
  writeFileSync(path, JSON.stringify(doc, null, 2) + "\n");
}

syncCount("public/agent.json", /^\d+ paid API tools/, `${paid} paid API tools`);
syncCount(
  "public/.well-known/agent.json",
  /^\d+ pay-per-call x402 APIs/,
  `${paid} pay-per-call x402 APIs`,
);

const pathOf = (p) => p.tool.path || `/api/x402/${p.slug}`;
const methodOf = (p) => String(p.method || p.tool.method || "GET").toUpperCase();
const paidByPath = new Map(PAID.map((p) => [pathOf(p), p]));

const postmanPath = "public/postman_collection.json";
const postman = JSON.parse(readFileSync(postmanPath, "utf8"));
const folder = (postman.item || []).find((item) => Array.isArray(item.item));
if (!folder) throw new Error(`${postmanPath} has no request folder`);

const existing = new Map();
for (const item of folder.item) {
  const raw =
    typeof item.request?.url === "string"
      ? item.request.url
      : item.request?.url?.raw || "";
  const path = raw.replace("https://sipiteno.com", "");
  if (paidByPath.has(path) && !existing.has(path)) existing.set(path, item);
}

folder.item = PAID.map((p) => {
  const path = pathOf(p);
  const method = methodOf(p);
  const have = existing.get(path);
  if (have) {
    have.name = `${method} ${path}`;
    have.request.method = method;
    return have;
  }
  return {
    name: `${method} ${path}`,
    request: {
      method,
      header: [{ key: "Accept", value: "application/json" }],
      url: {
        raw: `https://sipiteno.com${path}`,
        host: ["sipiteno.com"],
        path: path.split("/").filter(Boolean),
      },
      description: p.tool.serviceName || p.tool.name || p.slug,
    },
  };
});

const infoBefore = String(postman.info?.description || "");
if (!/^All \d+ Sipiteno pay-per-call APIs/.test(infoBefore)) {
  throw new Error(`${postmanPath} info description drifted: ${infoBefore}`);
}
postman.info.description = infoBefore.replace(
  /^All \d+ Sipiteno pay-per-call APIs/,
  `All ${paid} Sipiteno pay-per-call APIs`,
);
writeFileSync(postmanPath, JSON.stringify(postman));

console.log(`discovery surfaces synced: paid=${paid} postman=${folder.item.length}`);
