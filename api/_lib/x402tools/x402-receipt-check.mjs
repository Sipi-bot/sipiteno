// x402-receipt-check: verify receipt line items against the
// receipt total, offline. Bookkeeping agents reconcile receipts
// all day: do the line items actually add up to what was charged?
// This tool parses line-item amounts and the receipt total from
// raw text, sums the items, and reports whether the math closes
// within tolerance. Cross-check companion to x402-invoice-check.
// Pure regex + arithmetic, no upstream, nothing stored. Send
// text=<receipt text> (URL-encoded, max 60000 chars).
// tolerance=0.01 default. $0.003 USDC on Base.
// Preview at /api/x402/x402-receipt-check-preview.

const AMT = /(?:[$€£]\s*)?(-?\d[\d.,]*)/g;
const TOTAL_RX = /\b(grand\s+total|total\s+due|amount\s+due|balance\s+due|total|sum)\b/i;
const SUBTOTAL_RX = /sub\s*-?\s*total|net\b/i;
const TAX_RX = /\b(tax|vat|gst|hst|tip|gratuity)\b/i;
const DATE_RX = /\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/;

function parseAmount(raw) {
  if (!raw) return null;
  let s = raw.replace(/[$€£\s]/g, "");
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".")
      ? s.replace(/\./g, "").replace(",", ".")
      : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    const parts = s.split(",");
    s = parts.length === 2 && parts[1].length !== 3 ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

export const receiptCheckTool = {
  slug: "x402-receipt-check",
  path: "/api/x402/x402-receipt-check",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Receipt Check",
  tags: ["receipt", "accounting", "verification"],
  description:
    "Verify receipt line items against the receipt total, offline: parses item amounts and the total from raw receipt text, sums items, and reports whether the math closes within tolerance. Send text= (URL-encoded, max 60000 chars). $0.003 USDC on Base. Preview at /api/x402/x402-receipt-check-preview.",
  params: { text: { description: "raw receipt text" }, tolerance: { description: "max allowed mismatch, default 0.01" } },
  required: ["text"],
  exampleQuery: { text: "Coffee x2  9.00\nBagel  4.50\nTax  1.21\nTotal  14.71" },
  outputSchema: { type: "object", properties: { math_ok: { type: "boolean" }, "items_found": { "type": "number" }, "items_sum": { "type": "number" }, "subtotal": { "type": ["string", "null"] }, "tax": { "type": "number" }, "total": { "type": "number" }, "computed_total": { "type": "number" }, "discrepancy": { "type": ["string", "null"] }, "tolerance": { "type": "number" }, "note": { "type": "string" }, "char_count": { "type": "number" } }, required: ["math_ok"] },
  outputExample: {
      "math_ok": true,
      "items_found": 2,
      "items_sum": 13.5,
      "subtotal": null,
      "tax": 1.21,
      "total": 14.71,
      "computed_total": 14.71,
      "discrepancy": null,
      "tolerance": 0.01,
      "note": "receipt math checks out",
      "char_count": 50
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "text_required_receipt_text" };
    if (text.length > 60000) return { ok: false, error: "text_too_long_max_60000" };
    let tol = Number(q?.tolerance);
    if (!Number.isFinite(tol) || tol < 0) tol = 0.01;
    return { ok: true, value: { text, tolerance: tol } };
  },
  async run(v) {
    const lines = v.text.split(/\r?\n/);
    let subtotal = null, tax = null, total = null;
    const items = [];
    for (const line of lines) {
      const t = line.trim();
      if (!t || DATE_RX.test(t) && !/\d\.\d{2}\b/.test(t)) continue;
      const amounts = [...t.matchAll(AMT)].map(m => parseAmount(m[1])).filter(x => x !== null);
      if (!amounts.length) continue;
      const amt = amounts[amounts.length - 1];
      if (TOTAL_RX.test(t) && !SUBTOTAL_RX.test(t)) { total = Math.max(total ?? -Infinity, amt); continue; }
      if (SUBTOTAL_RX.test(t)) { subtotal = amt; continue; }
      if (TAX_RX.test(t)) { tax = (tax ?? 0) + amt; continue; }
      items.push(amt);
    }
    const itemsSum = Math.round(items.reduce((a, b) => a + b, 0) * 100) / 100;
    const expected = subtotal !== null ? subtotal + (tax ?? 0) : itemsSum + (tax ?? 0);
    let mathOk = null, discrepancy = null;
    if (total !== null) {
      discrepancy = Math.round((total - expected) * 100) / 100;
      mathOk = Math.abs(discrepancy) <= v.tolerance;
    }
    return { ok: true, result: {
      math_ok: mathOk,
      items_found: items.length,
      items_sum: itemsSum,
      subtotal, tax, total,
      computed_total: Math.round(expected * 100) / 100,
      discrepancy: mathOk === false ? discrepancy : null,
      tolerance: v.tolerance,
      note: total === null ? "no receipt total found; cannot verify" : (mathOk ? "receipt math checks out" : `items do not add up to total: off by ${discrepancy}`),
      char_count: v.text.length,
    } };
  },
};
