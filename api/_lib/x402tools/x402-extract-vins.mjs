// x402-extract-vins: pull vehicle identification numbers out of
// text, offline. Fleet sheets, insurance claims and auction
// listings carry VINs like 1HGCM82633A004352. Send text= to get
// each VIN found that passes the full standard format (17
// characters, no I, O or Q) and the North American check digit
// (position 9, weighted transliteration sum mod 11, X for ten),
// deduplicated, with first-seen position, normalized upper case,
// the model year digit and the world manufacturer identifier
// (first 3 characters). Codes with an invalid check digit are
// excluded, so serials and typos stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-vins-preview.

export const extractVinsTool = {
  slug: "x402-extract-vins",
  path: "/api/x402/x402-extract-vins",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract VINs",
  tags: ["text", "data"],
  description:
    "Pull vehicle identification numbers out of text, offline. Fleet sheets, insurance claims and auction listings carry VINs like 1HGCM82633A004352. text= returns each VIN that passes the 17-character format (no I, O or Q) and the North American check digit at position 9, deduplicated, with first-seen position, upper case form, model year digit and WMI. Invalid check digits are excluded, so serials and typos stay out. $0.002 USDC on Base. Preview at /api/x402/x402-extract-vins-preview.",
  params: {
    text: { description: "Text to scan", example: "vin 1HGCM82633A004352, chassis WBAKB8C50CDK12345" },
  },
  required: [],
  exampleQuery: { text: "vin 1HGCM82633A004352" },
  outputSchema: { type: "object", properties: { vins: { type: "array" }, count: { type: "number" } }, required: ["vins", "count"] },
  outputExample: {
      "vins": [
        {
          "raw": "1HGCM82633A004352",
          "vin": "1HGCM82633A004352",
          "model_year_digit": "3",
          "wmi": "1HG",
          "first_at": 4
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
    const TRANS = {
      A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4,
      N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
    };
    const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
    const validCheck = (vin) => {
      let sum = 0;
      for (let i = 0; i < 17; i++) {
        const ch = vin[i];
        const val = /\d/.test(ch) ? parseInt(ch, 10) : TRANS[ch];
        if (val === undefined) return false;
        sum += val * WEIGHTS[i];
      }
      const rem = sum % 11;
      const expect = rem === 10 ? "X" : String(rem);
      return vin[8] === expect;
    };
    const seen = new Set();
    const vins = [];
    for (const m of v.text.matchAll(/\b[A-HJ-NPR-Z0-9]{17}\b/gi)) {
      const vin = m[0].toUpperCase();
      if (!validCheck(vin)) continue;
      if (seen.has(vin)) continue;
      seen.add(vin);
      vins.push({ raw: m[0], vin, model_year_digit: vin[9], wmi: vin.slice(0, 3), first_at: m.index });
    }
    vins.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { vins, count: vins.length } };
  },
};
