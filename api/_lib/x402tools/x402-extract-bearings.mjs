// x402-extract-bearings: pull bearings and compass directions
// out of text, offline. Navigation notes, drone logs and sailing
// reports carry headings like 45 degrees, heading NE or wind from
// the southwest. Send text= to get each bearing found,
// deduplicated, with first-seen position, the raw text, its
// degrees value and a 16-point compass name (N, NNE, NE, ...).
// Degree values are normalized into 0-359. Cardinal words alone,
// like north, are included; numbers without a degree marker stay
// out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-bearings-preview.

export const extractBearingsTool = {
  slug: "x402-extract-bearings",
  path: "/api/x402/x402-extract-bearings",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Bearings",
  tags: ["text", "data"],
  description:
    "Pull bearings and compass directions out of text, offline. Navigation notes, drone logs and sailing reports carry headings like 45 degrees, heading NE or wind from the southwest. text= returns each bearing found, deduplicated, with first-seen position, its degrees value and a 16-point compass name. Degree values wrap into 0 to 359, cardinal words alone are included and plain numbers stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-bearings-preview.",
  params: {
    text: { description: "Text to scan", example: "heading 45 degrees, then NE, wind from southwest" },
  },
  required: [],
  exampleQuery: { text: "heading 45 degrees, then NE" },
  outputSchema: { type: "object", properties: { bearings: { type: "array" }, count: { type: "number" } }, required: ["bearings", "count"] },
  outputExample: {
      "bearings": [
        {
          "raw": "45 degrees",
          "degrees": 45,
          "compass": "NE",
          "first_at": 8
        },
        {
          "raw": "NE",
          "degrees": 45,
          "compass": "NE",
          "first_at": 25
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const CARDINAL = {
      north: 0, n: 0, south: 180, s: 180, east: 90, e: 90, west: 270, w: 270,
      northeast: 45, ne: 45, southeast: 135, se: 135, southwest: 225, sw: 225,
      northwest: 315, nw: 315,
      nne: 22.5, ene: 67.5, ese: 112.5, sse: 157.5, ssw: 202.5, wsw: 247.5, wnw: 292.5, nnw: 337.5,
    };
    const seen = new Map();
    const push = (raw, deg, at) => {
      const normalized = ((Math.round(deg * 10) / 10) % 360 + 360) % 360;
      const compass = COMPASS[Math.round(normalized / 22.5) % 16];
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, degrees: normalized, compass, first_at: at });
    };
    for (const m of v.text.matchAll(/(\d+(?:\.\d+)?)\s?(?:°|º|degrees?|deg)(?![a-zA-Z])/gi)) {
      push(m[0].trim(), parseFloat(m[1]), m.index);
    }
    for (const m of v.text.matchAll(/\b(north(?:east|west)?|south(?:east|west)?|northeast|northwest|southeast|southwest|nne|ene|ese|sse|ssw|wsw|wnw|nnw|north|south|east|west|n|ne|e|se|s|sw|w|nw)\b/gi)) {
      const low = m[1].toLowerCase();
      if (low.length === 1 && low !== "n" && low !== "s" && low !== "e" && low !== "w") continue;
      push(m[0], CARDINAL[low], m.index);
    }
    const bearings = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { bearings, count: bearings.length } };
  },
};
