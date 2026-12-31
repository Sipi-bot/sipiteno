// x402-geocode: forward and reverse geocoding via the
// keyless OpenStreetMap Nominatim API. Agents doing address
// cleanup, delivery routing or map pinning need both
// directions: "Kyiv" -> lat/lon and lat/lon -> address.
// Normalized JSON with country, city, street and postcode
// where available. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-geocode-preview.

export const geocodeTool = {
  slug: "x402-geocode",
  path: "/api/x402/x402-geocode",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Geocode",
  tags: ["maps", "geo", "dev"],
  description:
    "Forward and reverse geocoding via OpenStreetMap Nominatim, keyless: place name to lat/lon, or lat/lon to address with country, city, street, postcode. Send q=Kyiv (forward) or lat=50.45&lon=30.52 (reverse). $0.002 USDC on Base. Preview at /api/x402/x402-geocode-preview.",
  params: {
    q: { description: "place name or address (forward mode)" },
    lat: { description: "latitude (reverse mode)" },
    lon: { description: "longitude (reverse mode)" },
  },
  required: [],
  exampleQuery: { q: "Kyiv" },
  outputSchema: { type: "object", properties: {
    "error": {"type":"string","nullable":true}, display_name: { type: "string" }, "found": { "type": "boolean" }, "mode": { "type": "string" }, "query": { "type": "string" }, "lat": { "type": "number" }, "lon": { "type": "number" }, "type": { "type": "string" }, "address": { "type": "object" }, "importance": { "type": "number" } }, required: ["display_name"] },
  outputExample: {
      "found": true,
      "mode": "forward",
      "query": "Kyiv",
      "display_name": "Київ, Україна",
      "lat": 50.4500336,
      "lon": 30.5241361,
      "type": "administrative",
      "address": {
        "city": "Київ",
        "ISO3166-2-lvl4": "UA-30",
        "country": "Україна",
        "country_code": "ua"
      },
      "importance": 0.7858116068463067
    },
  validate(q) {
    if (q?.q) {
      const s = String(q.q).trim();
      if (!s || s.length > 200) return { ok: false, error: "bad_query" };
      return { ok: true, value: { mode: "forward", q: s } };
    }
    const lat = Number(q?.lat), lon = Number(q?.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) return { ok: true, value: { mode: "reverse", lat, lon } };
    return { ok: false, error: "no_input", hint: "send q= (forward) or lat=&lon= (reverse)" };
  },
  async run(v) {
    const UA = { "User-Agent": "SipiBot/1.0 (sales@sipiteno.com)", Accept: "application/json" };
    try {
      let raw, res;
      if (v.mode === "forward") {
        res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(v.q)}&format=json&limit=1&addressdetails=1`, { headers: UA, signal: AbortSignal.timeout(5000) });
        if (!res.ok) return { ok: false, status: 502, error: "nominatim_http_" + res.status };
        const arr = await res.json();
        if (!arr.length) return { ok: true, result: { found: false, query: v.q } };
        raw = arr[0];
        return { ok: true, result: { found: true, mode: "forward", query: v.q, display_name: raw.display_name, lat: Number(raw.lat), lon: Number(raw.lon), type: raw.type || null, address: raw.address || null, importance: raw.importance ?? null } };
      }
      res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${v.lat}&lon=${v.lon}&format=json&addressdetails=1`, { headers: UA, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, status: 502, error: "nominatim_http_" + res.status };
      raw = await res.json();
      if (raw.error) return { ok: true, result: { found: false, lat: v.lat, lon: v.lon, note: String(raw.error).slice(0, 80) } };
      return { ok: true, result: { found: true, mode: "reverse", display_name: raw.display_name, address: raw.address || null, lat: v.lat, lon: v.lon } };
    } catch (e) { return { ok: false, status: 502, error: "nominatim_unreachable" }; }
  },
};
