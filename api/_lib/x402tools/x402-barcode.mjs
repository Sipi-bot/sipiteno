// x402-barcode: E.13 UPC barcode validation and clean SVG
// output, all offline. Commerce and inventory agents need a
// scannable barcode from a product code. Send ean= the 12 or
// 13 digit code. The check digit is validated or filled in,
// format is detected, and svg=true returns a ready-to-render
// SVG barcode. Wrong input returns the correct check digit so
// the agent can repair the code. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-barcode-preview.

export const barcodeTool = {
  slug: "x402-barcode",
  path: "/api/x402/x402-barcode",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Barcode",
  tags: ["data", "business"],
  description:
    "EAN-13 and UPC-A barcode validation with clean SVG output, all offline. Commerce and inventory agents need a scannable barcode from a product code. Send ean= the 12 or 13 digit code. The check digit is validated or filled in, format detected, and svg=true returns a ready-to-render SVG. Wrong input returns the correct check digit so the agent can repair the code. $0.002 USDC on Base. Preview at /api/x402/x402-barcode-preview.",
  params: {
    ean: { description: "12 or 13 digit product code", example: "590123412345" },
    svg: { description: "true to return SVG bars", example: "true" },
  },
  required: ["ean"],
  exampleQuery: { ean: "590123412345" },
  outputSchema: { type: "object", properties: { valid: { type: "boolean" }, "format": { "type": "string" }, "ean13": { "type": "string" }, "repaired": { "type": "boolean" } }, required: ["valid"] },
  outputExample: {
      "valid": true,
      "format": "EAN-13",
      "ean13": "5901234123457",
      "repaired": true
    },
  validate(q) {
    const ean = String(q?.ean ?? "").replace(/[\s-]/g, "").trim();
    if (!ean) return { ok: false, error: "missing_ean" };
    if (!/^\d{11,13}$/.test(ean)) return { ok: false, error: "bad_length" };
    const svg = ["true", "1", "yes"].includes(String(q?.svg ?? "").trim().toLowerCase());
    return { ok: true, value: { ean, svg } };
  },
  async run(v) {
    const check = (d12) => {
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(d12[i]) * (i % 2 === 0 ? 1 : 3);
      return String((10 - (sum % 10)) % 10);
    };
    let d = v.ean;
    let repaired = false;
    if (d.length === 11) { d = "0" + d; repaired = true; }
    let expected;
    if (d.length === 12) { expected = check(d); d = d + expected; repaired = true; }
    else expected = d[12];
    const actual = check(d.slice(0, 12));
    const valid = actual === expected;
    const format = d[0] === "0" ? "UPC-A" : "EAN-13";
    const out = { valid, format, ean13: d, ...(repaired ? { repaired: true } : {}) };
    if (!valid) out.correct_check_digit = actual;
    if (v.svg && valid) {
      const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
      const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
      const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001010", "1110100"];
      const PAR = ["LLLLLL", "LLGLGG", "LGGGLL", "LGGLGG", "LGGGGL", "LGGLGL", "LGLGGL", "LGLGLG", "LGGLLG", "LGLGGL"];
      const dgs = d.split("").map(Number);
      let bits = "101";
      const par = PAR[dgs[0]];
      for (let i = 1; i <= 6; i++) bits += par[i - 1] === "L" ? L[dgs[i]] : G[dgs[i]];
      bits += "01010";
      for (let i = 7; i <= 12; i++) bits += R[dgs[i]];
      bits += "101";
      const rects = [];
      let x = 0;
      const M = 2;
      for (const b of bits) {
        if (b === "1") rects.push(`<rect x="${x * M}" y="0" width="${M}" height="60"/>`);
        x++;
      }
      out.svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x * M} 60" shape-rendering="crispEdges"><g fill="#000">${rects.join("")}</g></svg>`;
    }
    return { ok: true, result: out };
  },
};
