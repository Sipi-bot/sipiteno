// x402-mercator: Web Mercator math for agent maps, offline.
// Forward mode (default): lat/lon to world pixel coordinates
// and tile numbers at a zoom you pick (0-18, 256px tiles).
// Unproject mode (mode=unproject): x,y tile coords plus zoom
// back to lat/lon. Agents building static maps, QR-free map
// embeds, or geohash previews need exact tile math. Result
// carries both tile numbers and pixel coords at the requested
// zoom. Bad coordinates are rejected. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-mercator-preview.

const clampLat = (lat) => Math.max(-85.05112878, Math.min(85.05112878, lat));

function project(lat, lon, z) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latR = (clampLat(lat) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n;
  const world = n * 256;
  return { x, y, tile: { x: Math.floor(x), y: Math.floor(y) }, pixel: { x: Math.round((x - Math.floor(x)) * 256), y: Math.round((y - Math.floor(y)) * 256) }, world_size_px: world };
}

function unproject(tx, ty, z) {
  const n = 2 ** z;
  const lon = (tx / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty / n)))) * 180) / Math.PI;
  return { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
}

export const mercatorTool = {
  slug: "x402-mercator",
  path: "/api/x402/x402-mercator",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Mercator",
  tags: ["geo", "data"],
  description:
    "Web Mercator math for agent maps, offline. Forward mode: lat/lon to tile numbers and pixel offsets at a zoom 0-18 (256px tiles). Unproject mode (mode=unproject&x=&y=&zoom=): tile coords back to lat/lon. Agents building static maps or geohash previews need exact tile math. Send lat=&lon=&zoom= (default 10) or mode=unproject with x,y,zoom. Result carries tile numbers, pixel offsets and world size. Bad coordinates are rejected. $0.002 USDC on Base. Preview at /api/x402/x402-mercator-preview.",
  params: {
    lat: { description: "Latitude -85 to 85", example: "50.4501" },
    lon: { description: "Longitude -180 to 180", example: "30.5234" },
    zoom: { description: "Zoom level 0-18", example: "10" },
    mode: { description: "project (default) | unproject", example: "project" },
    x: { description: "Tile x (unproject)", example: "611" },
    y: { description: "Tile y (unproject)", example: "362" },
  },
  required: [],
  exampleQuery: { lat: "50.4501", lon: "30.5234", zoom: "10" },
  outputSchema: { type: "object", properties: { tile: { type: "object" }, "mode": { "type": "string" }, "lat": { "type": "number" }, "lon": { "type": "number" }, "zoom": { "type": "number" }, "pixel": { "type": "object" }, "world_size_px": { "type": "number" }, "tile_url": { "type": "string" } }, required: ["tile"] },
  outputExample: {
      "mode": "project",
      "lat": 50.4501,
      "lon": 30.5234,
      "zoom": 10,
      "tile": {
        "x": 598,
        "y": 345
      },
      "pixel": {
        "x": 210,
        "y": 72
      },
      "world_size_px": 262144,
      "tile_url": "https://tile.openstreetmap.org/10/598/345.png"
    },
  validate(q) {
    const mode = String(q?.mode || "project").trim().toLowerCase();
    if (!["project", "unproject"].includes(mode)) return { ok: false, error: "bad_mode" };
    if (mode === "project") {
      const lat = Number(q?.lat), lon = Number(q?.lon);
      if (!Number.isFinite(lat) || lat < -85.06 || lat > 85.06) return { ok: false, error: "bad_lat", hint: "-85 to 85" };
      if (!Number.isFinite(lon) || lon < -180 || lon > 180) return { ok: false, error: "bad_lon", hint: "-180 to 180" };
      let zoom = 10;
      if (q?.zoom !== undefined && q?.zoom !== "") {
        zoom = Number(q.zoom);
        if (!Number.isInteger(zoom) || zoom < 0 || zoom > 18) return { ok: false, error: "bad_zoom", hint: "0-18" };
      }
      return { ok: true, value: { mode, lat, lon, zoom } };
    }
    const x = Number(q?.x), y = Number(q?.y);
    let zoom = 10;
    if (q?.zoom !== undefined && q?.zoom !== "") {
      zoom = Number(q.zoom);
      if (!Number.isInteger(zoom) || zoom < 0 || zoom > 18) return { ok: false, error: "bad_zoom", hint: "0-18" };
    }
    const n = 2 ** zoom;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= n || y >= n) return { ok: false, error: "bad_tile", hint: `x,y must be within 0..${n - 1} at zoom ${zoom}` };
    return { ok: true, value: { mode, x: Math.floor(x), y: Math.floor(y), zoom } };
  },
  async run(v) {
    if (v.mode === "unproject") {
      const c = unproject(v.x, v.y, v.zoom);
      return { ok: true, result: { mode: v.mode, zoom: v.zoom, tile: { x: v.x, y: v.y }, lat: c.lat, lon: c.lon } };
    }
    const r = project(v.lat, v.lon, v.zoom);
    return { ok: true, result: { mode: "project", lat: v.lat, lon: v.lon, zoom: v.zoom, tile: r.tile, pixel: r.pixel, world_size_px: r.world_size_px, tile_url: `https://tile.openstreetmap.org/${v.zoom}/${r.tile.x}/${r.tile.y}.png` } };
  },
};
