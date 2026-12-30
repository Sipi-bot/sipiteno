import { configuredPayTo } from "../api/_lib/pay-to.mjs";
// gen-api-catalog.mjs (dr eggbot, 19 Dec 2026): generate public/.well-known/api-catalog
// per RFC 9727 (well-known URI) + RFC 9264 (linkset JSON). Source of truth = PAID in
// api/mcp-x402.mjs (same as sync-well-known-paid.mjs), so every new paid tool lands here
// automatically on the next build. Idempotent; compact single-line JSON (627+ items).
// Extension fields (price_usdc, method) ride on the linkset item context per RFC 9264
// extension rules; conformant parsers ignore unknown fields.
import { writeFileSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";

const items = [
  {
    href: "https://sipiteno.com/openapi.json",
    rel: "describedby",
    type: "application/vnd.oai.openapi+json;version=3.1",
    title: "OpenAPI 3.1 description of all paid sipiteno.com x402 APIs",
  },
];

for (const p of PAID) {
  const t = p.tool;
  const path = t.path || `/api/x402/${p.slug}`;
  items.push({
    href: `https://sipiteno.com${path}`,
    title: p.slug,
    type: "application/json",
    method: p.method || t.method || "GET",
    price_usdc: Number(t.priceAtomic) / 1e6,
    network: "eip155:8453",
    pay_to: configuredPayTo(),
  });
}

const doc = { linkset: [{ anchor: "https://sipiteno.com", item: items }] };
const json = JSON.stringify(doc);
writeFileSync("public/.well-known/api-catalog", json);
console.log(`well-known api-catalog: ${items.length} items, ${(json.length / 1024).toFixed(1)} KB`);
