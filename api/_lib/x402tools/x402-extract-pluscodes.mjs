// x402-extract-pluscodes: pull Open Location Code (plus code)
// strings out of text, offline. Addresses, delivery notes and
// mapping datasets carry plus codes like 8FVC9G8F+6W or
// 8FVC9G8F+6WX2M9. Send text= to get each valid full plus code
// found, deduplicated, with first-seen position, its normalized
// form, the decoded latitude and longitude center and the cell
// size in degrees. The 8+2..6 shape must decode inside valid
// bounds and a "plus code" or OLC context word must sit nearby,
// so hex strings and random words stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-pluscodes-preview.

export const extractPluscodesTool = {
  slug: "x402-extract-pluscodes",
  path: "/api/x402/x402-extract-pluscodes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Plus Codes",
  tags: ["text", "data"],
  description:
    "Pull Open Location Code strings from text, offline. Addresses, delivery notes and mapping datasets carry plus codes like 8FVC9G8F+6W or 8FVC9G8F+6WX2M9. text= returns each valid full plus code found, deduplicated, with first-seen position, normalized form, decoded latitude and longitude center and cell size. The 8+2..6 shape must decode in bounds and a plus code context word must sit nearby, so hex strings stay out. $0.002 USDC on Base. Preview at /api/x402/x402-extract-pluscodes-preview.",
  params: {
    text: { description: "Text to scan", example: "deliver to plus code 8FVC9G8F+6W" },
  },
  required: [],
  exampleQuery: { text: "plus code 8FVC9G8F+6W" },
  outputSchema: { type: "object", properties: { pluscodes: { type: "array" }, count: { type: "number" } }, required: ["pluscodes", "count"] },
  outputExample: {
      "pluscodes": [
        {
          "raw": "8FVC9G8F+6W",
          "code": "8FVC9G8F+6W",
          "latitude": 47.365562,
          "longitude": 8.524813,
          "cell_degrees": 0.000125,
          "first_at": 10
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
    const ALPHABET = "23456789CFGHJMPQRVWX";
    const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];
    const GRID_SIZE = 0.000125;
    // google/openlocationcode reference: pair section is the first
    // 10 chars (+ stripped): even index -> lat digit, odd -> lon,
    // each weighted by PAIR_RESOLUTIONS; grid section after char 10
    // uses a 5x4 sub-grid on a 0.000125 degree base.
    const decode = (digits) => {
      if (digits.length !== 10 && digits.length < 12) return null;
      if (digits.length > 16) return null;
      const seq = (offset) => {
        let value = 0;
        let i = 0;
        while (i * 2 + offset < 10) {
          const d = ALPHABET.indexOf(digits[i * 2 + offset]);
          if (d < 0) return null;
          value += d * PAIR_RESOLUTIONS[i];
          i += 1;
        }
        return [value, value + PAIR_RESOLUTIONS[i - 1]];
      };
      const lat = seq(0);
      const lon = seq(1);
      if (!lat || !lon) return null;
      let latLo = lat[0] - 90;
      let lonLo = lon[0] - 180;
      let latHi = lat[1] - 90;
      let lonHi = lon[1] - 180;
      for (let i = 10; i < digits.length; i++) {
        const d = ALPHABET.indexOf(digits[i]);
        if (d < 0) return null;
        const row = Math.floor(d / 4);
        const col = d % 4;
        latLo += (row * GRID_SIZE) / Math.pow(5, i - 10 + 1);
        lonLo += (col * GRID_SIZE) / Math.pow(4, i - 10 + 1);
        latHi = latLo + GRID_SIZE / Math.pow(5, i - 10 + 1);
        lonHi = lonLo + GRID_SIZE / Math.pow(4, i - 10 + 1);
      }
      return {
        latitude: Math.round(((latLo + latHi) / 2) * 1e6) / 1e6,
        longitude: Math.round(((lonLo + lonHi) / 2) * 1e6) / 1e6,
        latCell: Math.round((latHi - latLo) * 1e9) / 1e9,
        lonCell: Math.round((lonHi - lonLo) * 1e9) / 1e9,
      };
    };
    const seen = new Set();
    const pluscodes = [];
    const ctxRanges = [];
    for (const m of v.text.matchAll(/plus codes?|open location code|\bOLC\b/gi)) {
      ctxRanges.push([m.index, m.index + m[0].length]);
    }
    const inCtx = (start, end) => ctxRanges.some(([a, b]) => (start >= a - 60 && start <= b) || (end >= a && end <= b + 30));
    for (const m of v.text.matchAll(/\b[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,6}\b/gi)) {
      const raw = m[0].toUpperCase();
      const digits = raw.replace("+", "");
      if (!inCtx(m.index, m.index + raw.length)) continue;
      const d = decode(digits);
      if (!d) continue;
      if (seen.has(digits)) continue;
      seen.add(digits);
      pluscodes.push({
        raw,
        code: raw,
        latitude: d.latitude,
        longitude: d.longitude,
        cell_degrees: Math.max(d.latCell, d.lonCell),
        first_at: m.index,
      });
    }
    pluscodes.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { pluscodes, count: pluscodes.length } };
  },
};
