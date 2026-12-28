// JSON 404 for unknown /api/* paths. More specific filesystem routes win.
export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const parts = req.query && (req.query.path || req.query["...path"]);
  const suffix = (Array.isArray(parts) ? parts.join("/") : String(parts || "")).replace(/\/index\.html$/, "");
  return res.status(404).json({
    error: "not_found",
    path: suffix ? `/api/${suffix}` : "/api",
    hint: "Unknown API path. Catalog: https://sipiteno.com/openapi.json",
  });
}
