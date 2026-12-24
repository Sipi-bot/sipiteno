// GET /api/x402-preview: free catalog preview alias for agents and SKILL.md.
import { TOOLS } from "./x402/[tool].mjs";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed", allowed: "GET" });
  }
  const tools = Object.values(TOOLS).map((t) => ({
    slug: t.slug,
    path: t.path,
    preview: `${t.path}-preview`,
    method: t.method || "GET",
    price_usdc: t.priceLabel || (t.priceAtomic != null ? (t.priceAtomic / 1e6).toString() : null),
    service: t.serviceName || t.slug,
  }));
  return res.status(200).json({
    preview: true,
    charged: false,
    catalog: "https://sipiteno.com/x402-catalog.html",
    openapi: "https://sipiteno.com/openapi.json",
    skill: "https://sipiteno.com/SKILL.md",
    note: "Every paid endpoint has a free preview at /api/x402/<slug>-preview. This catalog preview lists those URLs.",
    count: tools.length,
    tools,
  });
}
