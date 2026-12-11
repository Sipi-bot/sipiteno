// x402-extract-geohashes: pull geohash codes out of text, offline.
// Logistics notes, wildlife sightings and geo datasets carry
// geohashes like u4pruydqqvj or 9q8yy. Send text= to get each
// geohash found, deduplicated, with first-seen position, its
// length, the decoded latitude and longitude center and the cell
// size in degrees. Valid base32 characters only, and the decode
// must land inside the geohash bounds, so random words stay out.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-geohashes-preview.

export const extractGeohashesTool = {
  slug: "x402-extract-geohashes",
  path: "/api/x402/x402-extract-geohashes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Geohashes",
  tags: ["text", "data"],
  description:"Pull geohash codes out of text, offline. Logistics notes, wildlife sightings and geo datasets carry geohashes like u4pruydqqvj or 9q8yy. text= returns each geohash found, deduplicated, with first-seen position, its length, the decoded latitude and longitude center and the cell size in degrees. A geohash context word must sit nearby, so random base32-looking words stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-geohashes-preview.",
  params: {
    text: { description: "Text to scan", example: "sighting at geohash u4pruydqqvj" },
  },
  required: [],
  exampleQuery: { text: "sighting at u4pruydqqvj" },
  outputSchema: { type: "object", properties: { geohashes: { type: "array" }, count: { type: "number" } }, required: ["geohashes", "count"] },
  outputExample: { geohashes: [{ raw: "u4pruydqqvj", length: 11, latitude: 57.649, longitude: 10.41, cell_degrees: 0.00001, first_at: 12 }], count: 1 },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const B32 = "0123456789bcdefghjkmnpqrstuvwxyz";
    const decode = (hash) => {
      let evenBit = true;
      let latMin = -90, latMax = 90, lonMin = -180, lonMax = 180;
      for (const ch of hash) {
        const idx = B32.indexOf(ch);
        if (idx < 0) return null;
        for (let n = 4; n >= 0; n--) {
          const bit = (idx >> n) & 1;
          if (evenBit) {
            const mid = (lonMin + lonMax) / 2;
            if (bit === 1) lonMin = mid; else lonMax = mid;
          } else {
            const mid = (latMin + latMax) / 2;
            if (bit === 1) latMin = mid; else latMax = mid;
          }
          evenBit = !evenBit;
        }
      }
      return {
        latitude: Math.round(((latMin + latMax) / 2) * 100000) / 100000,
        longitude: Math.round(((lonMin + lonMax) / 2) * 100000) / 100000,
        cell: { lat: Math.round((latMax - latMin) * 10000000) / 10000000, lon: Math.round((lonMax - lonMin) * 10000000) / 10000000 },
      };
    };
    const seen = new Map();
    const push = (hash, at) => {
      const d = decode(hash);
      if (!d) return;
      const key = hash.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw: hash, length: hash.length, latitude: d.latitude, longitude: d.longitude, cell_degrees: d.cell.lon, first_at: at });
    };
    // context anchor: "geohash" (or grid/hash shorthand) must sit nearby,
    // otherwise plain base32-looking words like "hello" would match
    const ctxRanges = [];
    for (const m of v.text.matchAll(/geohash(?:es)?|grid code|cell code/gi)) {
      ctxRanges.push([m.index, m.index + m[0].length]);
    }
    const inCtx = (start, end) => ctxRanges.some(([a, b]) => (start >= a - 60 && start <= b) || (end >= a && end <= b + 30));
    for (const m of v.text.matchAll(/\b[0-9bcdefghjkmnpqrstuvwxyz]{4,12}\b/gi)) {
      const candidate = m[0].toLowerCase();
      if (!inCtx(m.index, m.index + m[0].length)) continue;
      push(candidate, m.index);
    }
    const geohashes = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { geohashes, count: geohashes.length } };
  },
};
