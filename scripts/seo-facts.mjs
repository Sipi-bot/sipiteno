// seo-facts.mjs (SWE, 16 Dec 2026): ONE source for the public tool count and price range.
// Source of truth = the paid tool registry that backs the MCP server (api/mcp-x402.mjs PAID,
// itself built from the HTTP router registry api/x402/[tool].mjs TOOLS + store-check).
// Count = number of PAID tools an agent can call (MCP tools/list minus the free list_tools_pricing).
// It INCLUDES the paid catalog tool GET /api/x402 ($0.005) and Store Check (/api/x402-store-check, $0.05).
// It EXCLUDES free endpoints (list_tools_pricing, x402-feedback, source-search-preview, *-preview routes).
import { PAID, usd } from "../api/mcp-x402.mjs";

export function toolFacts() {
  const tools = PAID.map((p) => ({
    slug: p.slug,
    path: p.tool.path || `/api/x402/${p.slug}`,
    name: String(p.tool.serviceName || p.slug).replace(/^Sipiteno\s+/, ""),
    priceAtomic: Number(p.tool.priceAtomic),
    price: usd(p.tool.priceAtomic),
    method: p.method,
    description: String(p.tool.description || ""),
    tags: p.tool.tags || [],
  }));
  const prices = tools.map((t) => t.priceAtomic).filter((n) => n > 0);
  const min = Math.min(...prices), max = Math.max(...prices);
  return { count: tools.length, minAtomic: min, maxAtomic: max, minPrice: usd(min), maxPrice: usd(max), tools };
}

export function pageSlugFor(t) {
  // Landing pages live at /x402-tools/<slug>; store-check's page dir is x402-store-check.
  return t.slug === "store-check" ? "x402-store-check" : t.slug;
}
