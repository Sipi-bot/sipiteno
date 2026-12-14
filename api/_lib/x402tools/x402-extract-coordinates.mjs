// x402-extract-coordinates: pull GPS coordinates out of text,
// offline. Travel logs, delivery notes and sensor dumps carry
// coordinates like 48.8566, 2.3522 or 48°51'24"N 2°21'03"E. Send
// text= to get each pair found, deduplicated, with first-seen
// position, decimal latitude and longitude (converted when the
// text uses degrees-minutes-seconds), and hemisphere letters
// when present. Values outside the valid ranges stay out. No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-coordinates-preview.

export const extractCoordinatesTool = {
  slug: "x402-extract-coordinates",
  path: "/api/x402/x402-extract-coordinates",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Coordinates",
  tags: ["text", "data"],
  description:
    "Pull GPS coordinates out of text, offline. Travel logs, delivery notes and sensor dumps carry pairs like 48.8566, 2.3522 or degrees-minutes-seconds forms like 48 51 24 N. text= returns each pair found, deduplicated, with position, decimal latitude and longitude converted when needed, and hemisphere letters when present. Out-of-range values stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-coordinates-preview.",
  params: {
    text: { description: "Text to scan", example: "Eiffel 48.8566, 2.3522; London 51 30 26 N, 0 7 39 W" },
  },
  required: [],
  exampleQuery: { text: "Eiffel 48.8566, 2.3522" },
  outputSchema: { type: "object", properties: { coordinates: { type: "array" }, count: { type: "number" } }, required: ["coordinates", "count"] },
  outputExample: {
      "coordinates": [
        {
          "latitude": 48.8566,
          "longitude": 2.3522,
          "lat_hemi": null,
          "lon_hemi": null,
          "first_at": 7
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    const dms = /(\d{1,3})[°\s]+(\d{1,2})(?:['\u2032\s]+(\d{1,2}(?:\.\d+)?))?[°\u201d"\s]*([NSEW])\s*[,;]?\s*(\d{1,3})[°\s]+(\d{1,2})(?:['\u2032\s]+(\d{1,2}(?:\.\d+)?))?[°\u201d"\s]*([NSEW])/g;
    const dec = /(-?\d{1,3}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)/g;
    for (const m of v.text.matchAll(dms)) {
      const toDec = (d, mi, s, hemi) => {
        let val = parseInt(d, 10) + parseInt(mi, 10) / 60 + parseFloat(s || "0") / 3600;
        if (hemi === "S" || hemi === "W") val = -val;
        return Math.round(val * 10000) / 10000;
      };
      const lat = toDec(m[1], m[2], m[3], m[4]);
      const lon = toDec(m[5], m[6], m[7], m[8]);
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      const key = lat + ":" + lon;
      if (seen.has(key)) continue;
      seen.set(key, { latitude: lat, longitude: lon, lat_hemi: m[4], lon_hemi: m[8], first_at: m.index });
    }
    for (const m of v.text.matchAll(dec)) {
      const lat = parseFloat(m[1]);
      const lon = parseFloat(m[2]);
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      const key = lat + ":" + lon;
      if (seen.has(key)) continue;
      seen.set(key, { latitude: lat, longitude: lon, lat_hemi: null, lon_hemi: null, first_at: m.index });
    }
    const coordinates = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { coordinates, count: coordinates.length } };
  },
};
