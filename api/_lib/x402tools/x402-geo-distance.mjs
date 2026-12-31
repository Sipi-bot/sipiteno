// x402-geo-distance: coordinate format conversion and distance, offline.
// Agents handle coordinates constantly (logistics, geo-fencing, map
// ordering) and trip over the two classic problems: coordinates arrive in
// mixed formats (decimal "40.7128, -74.0060" vs DMS "40°42'46\"N
// 74°00'21\"W"), and distances need haversine math done right. One call
// parses both formats, converts in either direction, and returns the
// great-circle distance between two points in km, miles and nautical
// miles. No geocoding, no upstream calls, works fully offline. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-geo-distance-preview.

const D2R = Math.PI / 180;
const R_KM = 6371.0088;

function parseCoord(s) {
  const str = String(s).trim();
  // DMS form: 40°42'46.1"N / 74°0'21"W
  const dms = str.match(/^(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D*?([NSEWnsew])?$/);
  if (dms) {
    let deg = Number(dms[1]) + Number(dms[2]) / 60 + Number(dms[3]) / 3600;
    const hemi = (dms[4] || "").toUpperCase();
    if (hemi === "S" || hemi === "W") deg = -deg;
    return { deg, fmt: "dms" };
  }
  const dec = str.match(/^(-?\d+(?:\.\d+)?)\s*[°,\s]?\s*([NSnsew]?)$/);
  if (dec) {
    let deg = Number(dec[1]);
    const hemi = (dec[2] || "").toUpperCase();
    if ((hemi === "S" || hemi === "W") && deg > 0) deg = -deg;
    return { deg, fmt: "decimal" };
  }
  return null;
}

export const geoDistanceTool = {
  slug: "x402-geo-distance",
  path: "/api/x402/x402-geo-distance",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Geo Distance",
  tags: ["geo", "math", "logistics", "dev"],
  description:
    "Use when you need coordinate parsing or great-circle distance offline. Coordinate math, fully offline. Parse decimal or DMS coordinates (40.7128,-74.0060 or 40deg42'46\"N 74deg0'21\"W), convert DMS to decimal and decimal to DMS (mode=dms), or compute the great-circle distance between two points (points=A|B) in km, miles and nautical miles. No geocoding, no upstream calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-geo-distance-preview.",
  params: {
    points: { description: "Two points joined by | , each decimal or DMS", example: "40.7128,-74.0060|34.0522,-118.2437" },
    mode: { description: "distance (default) or dms (convert a and b to DMS)", example: "distance" },
  },
  required: ["points"],
  exampleQuery: {"points": "40.7128,-74.0060|34.0522,-118.2437"},
  outputSchema: {
    type: "object",
    properties: { distance_km: { type: "number" }, distance_mi: { type: "number" }, "points": { "type": "array" }, "distance_nm": { "type": "number" }, "warnings": { "type": "array" } },
    required: ["distance_km", "distance_mi"],
  },
  outputExample: {
      "points": [
        {
          "input": "40.7128,-74.0060",
          "lat": 40.7128,
          "lon": -74.006,
          "format": "decimal"
        },
        {
          "input": "34.0522,-118.2437",
          "lat": 34.0522,
          "lon": -118.2437,
          "format": "decimal"
        }
      ],
      "distance_km": 3935.7517,
      "distance_mi": 2445.5627,
      "distance_nm": 2125.1359,
      "warnings": []
    },
  validate(q) {
    const points = String(q?.points || "").trim();
    const mode = String(q?.mode || "distance").toLowerCase();
    if (!points) return { ok: false, error: "missing_points" };
    if (points.length > 400) return { ok: false, error: "too_long" };
    if (!["distance", "dms"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "distance or dms" };
    const parts = points.split("|");
    if (parts.length !== 2) return { ok: false, error: "need_two_points", hint: "join exactly two points with |" };
    return { ok: true, value: { parts, mode } };
  },
  async run(v) {
    const warnings = [];
    const parsed = v.parts.map((p) => {
      const [latS, lonS] = p.includes("\u00b0")
        ? (p.match(/^(.*?[NS])[\s,]+(.*?[EW])$/i) || []).slice(1)
        : p.split(",").map((x) => x.trim());
      const lat = parseCoord(latS), lon = parseCoord(lonS);
      if (!lat || !lon) return { input: p.trim(), error: "unparseable", hint: "use decimal (40.7128,-74.0060) or DMS (40deg42'46\"N 74deg0'21\"W)" };
      if (Math.abs(lat.deg) > 90) warnings.push("latitude " + lat.deg + " outside +-90");
      if (Math.abs(lon.deg) > 180) warnings.push("longitude " + lon.deg + " outside +-180");
      return { input: p.trim(), lat: Number(lat.deg.toFixed(6)), lon: Number(lon.deg.toFixed(6)), format: lat.fmt === "dms" || lon.fmt === "dms" ? "dms" : "decimal" };
    });
    if (parsed.some((p) => p.error)) return { ok: false, status: 400, error: "unparseable_point", body: { points: parsed } };
    const toDms = (deg, isLat) => {
      const hemi = isLat ? (deg < 0 ? "S" : "N") : (deg < 0 ? "W" : "E");
      const a = Math.abs(deg);
      const d = Math.floor(a);
      const m = Math.floor((a - d) * 60);
      const s = Number((((a - d) * 60) - m) * 60).toFixed(1);
      return `${d}\u00b0${m}'${s}"${hemi}`;
    };
    if (v.mode === "dms") {
      return { ok: true, result: { points: parsed.map((p) => ({ ...p, dms: toDms(p.lat, true) + " " + toDms(p.lon, false) })), warnings } };
    }
    const [p1, p2] = parsed;
    const dLat = (p2.lat - p1.lat) * D2R, dLon = (p2.lon - p1.lon) * D2R;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(p1.lat * D2R) * Math.cos(p2.lat * D2R) * Math.sin(dLon / 2) ** 2;
    const km = 2 * R_KM * Math.asin(Math.sqrt(h));
    return { ok: true, result: {
      points: parsed,
      distance_km: Number(km.toFixed(4)),
      distance_mi: Number((km * 0.62137119).toFixed(4)),
      distance_nm: Number((km * 0.53995680).toFixed(4)),
      warnings,
    } };
  },
};
