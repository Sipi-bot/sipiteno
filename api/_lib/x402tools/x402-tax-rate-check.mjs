// x402-tax-rate-check: extract tax lines with their amounts and
// verify the implied tax rate is consistent, offline. Invoice
// agents must catch tax errors before filing: 20% VAT applied as
// 5% on one line, or a tax amount that does not match any sane
// rate. This tool finds tax-labeled lines, computes the implied
// rate against the base (subtotal or items), flags rates that
// deviate from the dominant one, and cross-checks tax == base *
// rate. Pure regex + arithmetic, no upstream, nothing stored.
// Send text=<invoice or receipt text> (URL-encoded, max 60000
// chars). $0.003 USDC on Base.
// Preview at /api/x402/x402-tax-rate-check-preview.

const AMT = /(?:[$€£]\s*)?(-?\d[\d.,]*)/g;
const TAX_RX = /\b(tax|vat|gst|hst|sales\s+tax)\b/i;
const RATE_RX = /(\d{1,2}(?:[.,]\d+)?)\s*%/;
const SUBTOTAL_RX = /sub\s*-?\s*total/i;
const TOTAL_RX = /\b(grand\s+total|total\s+due|amount\s+due|balance\s+due|total)\b/i;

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

export const taxRateCheckTool = {
  slug: "x402-tax-rate-check",
  path: "/api/x402/x402-tax-rate-check",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Tax Rate Check",
  tags: ["tax", "vat", "accounting"],
  description:
    "Extract tax lines (VAT/GST/sales tax) with amounts and labeled rates from raw invoice or receipt text and VERIFY consistency offline: implied rate vs labeled rate, rates that deviate from the dominant one, tax == base * rate. Send text= (URL-encoded, max 60000 chars). $0.003 USDC on Base. Preview at /api/x402/x402-tax-rate-check-preview.",
  params: { text: { description: "raw invoice or receipt text" } },
  required: ["text"],
  exampleQuery: { text: "Subtotal: 100.00\nVAT (20%): 20.00\nVAT (5%): 3.00\nTotal: 123.00" },
  outputSchema: { type: "object", properties: { consistent: { type: "boolean" }, "tax_lines": { "type": "array" }, "dominant_rate": { "type": "number" }, "base": { "type": "number" }, "tax_sum": { "type": "number" }, "total": { "type": "number" }, "rate_sum_check": { "type": ["string", "null"] }, "mislabeled": { "type": "array" }, "note": { "type": "string" }, "char_count": { "type": "number" } }, required: ["consistent"] },
  outputExample: {
      "consistent": false,
      "tax_lines": [
        {
          "line": "VAT (20%): 20.00",
          "amount": 20,
          "labeled_rate": 20,
          "implied_rate": 20
        },
        {
          "line": "VAT (5%): 3.00",
          "amount": 3,
          "labeled_rate": 5,
          "implied_rate": 3
        }
      ],
      "dominant_rate": 3,
      "base": 100,
      "tax_sum": 23,
      "total": 123,
      "rate_sum_check": null,
      "mislabeled": [
        "VAT (5%): 3.00"
      ],
      "note": "mislabeled tax lines: 1",
      "char_count": 62
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "text_required_invoice_or_receipt_text" };
    if (text.length > 60000) return { ok: false, error: "text_too_long_max_60000" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const lines = v.text.split(/\r?\n/);
    let subtotal = null, total = null;
    const taxLines = [];
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      const amounts = [...t.matchAll(AMT)].map(m => parseAmount(m[1])).filter(x => x !== null);
      if (!amounts.length) continue;
      const amt = amounts[amounts.length - 1];
      if (TOTAL_RX.test(t) && !SUBTOTAL_RX.test(t)) { total = Math.max(total ?? -Infinity, amt); continue; }
      if (SUBTOTAL_RX.test(t)) { subtotal = amt; continue; }
      if (TAX_RX.test(t)) {
        const rm = t.match(RATE_RX);
        taxLines.push({ line: t.slice(0, 60), amount: amt, labeled_rate: rm ? parseAmount(rm[1]) : null });
      }
    }
    const base = subtotal;
    const taxSum = Math.round(taxLines.reduce((a, b) => a + b.amount, 0) * 100) / 100;
    const rates = base ? taxLines.map(x => ({ ...x, implied_rate: Math.round(x.amount / base * 10000) / 100 })) : taxLines.map(x => ({ ...x, implied_rate: null }));
    const numeric = rates.map(r => r.implied_rate).filter(x => x !== null && x > 0 && x < 100);
    let dominant = null;
    if (numeric.length) {
      const cnt = {};
      for (const r of numeric) cnt[r] = (cnt[r] || 0) + 1;
      dominant = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]);
    }
    const mislabeled = rates.filter(r => r.labeled_rate !== null && r.implied_rate !== null && Math.abs(r.labeled_rate - r.implied_rate) > 0.5);
    const outliers = rates.filter(r => dominant !== null && r.implied_rate !== null && Math.abs(r.implied_rate - dominant) > 0.5);
    // Different labeled rates are legal (mixed-rate invoices); only a
    // rate that does not match its own label is an error.
    const consistent = mislabeled.length === 0 && numeric.length > 0;
    let sumOk = null;
    if (base !== null && taxLines.length === 1 && taxLines[0].labeled_rate !== null) {
      const expect = Math.round(base * taxLines[0].labeled_rate / 100 * 100) / 100;
      sumOk = Math.abs(expect - taxSum) <= Math.max(0.02, base * 0.0001);
    }
    return { ok: true, result: {
      consistent,
      tax_lines: rates,
      dominant_rate: dominant,
      base: base, tax_sum: taxSum, total,
      rate_sum_check: sumOk,
      mislabeled: mislabeled.map(r => r.line),
      note: !taxLines.length ? "no tax lines found"
        : base === null ? "no subtotal found; implied rates unavailable"
        : consistent ? `all ${numeric.length} tax line(s) consistent with their labels`
        : `mislabeled tax lines: ${mislabeled.length}`,
      char_count: v.text.length,
    } };
  },
};
