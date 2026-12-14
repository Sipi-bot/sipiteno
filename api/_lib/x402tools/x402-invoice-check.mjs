// x402-invoice-check: extract and VERIFY invoice math, offline.
// Bookkeeping agents need more than extraction: they need to know
// if the numbers on an invoice actually add up. This tool pulls
// labeled amounts (subtotal, tax/VAT, total) out of raw invoice
// text and cross-checks the arithmetic: subtotal + tax == total
// within a cent. Pure regex + arithmetic, no upstream, no PII
// storage. Send text=<invoice text> (URL-encoded, max 60000
// chars). tolerance=0.02 cents default. $0.003 USDC on Base.
// Preview at /api/x402/x402-invoice-check-preview.

const MONEY = /(?:[$€£]\s*)?(-?\d[\d.,]*)/g;
const LABELS = {
  subtotal: /sub\s*-?\s*total/i,
  tax: /\b(tax|vat|gst|hst|sales\s+tax)\b/i,
  total: /\b(grand\s+total|total\s+due|amount\s+due|balance\s+due|total)\b/i,
};
const CUR = /[$€£]/;

function parseAmount(raw) {
  if (!raw) return null;
  let s = raw.replace(/[$€£\s]/g, "");
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  // European style: 1.234,56 ; Anglo: 1,234.56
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

function findLabeled(text, rx) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!rx.test(line)) continue;
    for (const m of line.matchAll(MONEY)) {
      const v = parseAmount(m[1]);
      if (v !== null) out.push(v);
    }
  }
  return out;
}

export const invoiceCheckTool = {
  slug: "x402-invoice-check",
  path: "/api/x402/x402-invoice-check",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Invoice Check",
  tags: ["invoice", "accounting", "verification"],
  description:
    "Extract labeled amounts (subtotal, tax/VAT, total) from raw invoice or receipt text and VERIFY the math offline: subtotal + tax == total within a cent, plus a discrepancy report. Send text= (URL-encoded, max 60000 chars). $0.003 USDC on Base. Preview at /api/x402/x402-invoice-check-preview.",
  params: { text: { description: "raw invoice or receipt text" }, tolerance: { description: "max allowed mismatch, default 0.02" } },
  required: ["text"],
  exampleQuery: { text: "Subtotal: 100.00\nVAT (20%): 20.00\nTotal: 120.00" },
  outputSchema: { type: "object", properties: { math_ok: { type: "boolean" }, "subtotal": { "type": "number" }, "tax": { "type": "number" }, "total": { "type": "number" }, "computed_total": { "type": "number" }, "discrepancy": { "type": ["string", "null"] }, "tolerance": { "type": "number" }, "found": { "type": "object" }, "note": { "type": "string" }, "char_count": { "type": "number" } }, required: ["math_ok"] },
  outputExample: {
      "math_ok": true,
      "subtotal": 100,
      "tax": 20,
      "total": 120,
      "computed_total": 120,
      "discrepancy": null,
      "tolerance": 0.02,
      "found": {
        "subtotal_candidates": 1,
        "tax_candidates": 2,
        "total_candidates": 1
      },
      "note": "invoice math checks out",
      "char_count": 47
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "text_required_invoice_or_receipt_text" };
    if (text.length > 60000) return { ok: false, error: "text_too_long_max_60000" };
    let tol = Number(q?.tolerance);
    if (!Number.isFinite(tol) || tol < 0) tol = 0.02;
    return { ok: true, value: { text, tolerance: tol } };
  },
  async run(v) {
    const t = v.text;
    const money = (rx) => findLabeled(t, rx);
    const sub = money(LABELS.subtotal);
    const tax = money(LABELS.tax);
    const tot = money(LABELS.total);
    const subtotal = sub.length ? sub[sub.length - 1] : null;
    const total = tot.length ? Math.max(...tot) : null;
    // tax: prefer the largest on a tax-labeled line that is < total
    const taxVals = tax.filter(x => total === null || x <= total);
    const taxAmt = taxVals.length ? taxVals[taxVals.length - 1] : null;
    let mathOk = null, discrepancy = null;
    if (subtotal !== null && total !== null) {
      const expected = subtotal + (taxAmt ?? 0);
      discrepancy = Math.round((total - expected) * 100) / 100;
      mathOk = Math.abs(discrepancy) <= v.tolerance;
    }
    return { ok: true, result: {
      math_ok: mathOk,
      subtotal, tax: taxAmt, total,
      computed_total: subtotal !== null ? Math.round((subtotal + (taxAmt ?? 0)) * 100) / 100 : null,
      discrepancy: mathOk === false ? discrepancy : null,
      tolerance: v.tolerance,
      found: { subtotal_candidates: sub.length, tax_candidates: tax.length, total_candidates: tot.length },
      note: mathOk === null ? "subtotal or total line not found; cannot verify" : (mathOk ? "invoice math checks out" : `numbers do not add up: off by ${discrepancy}`),
      char_count: t.length,
    } };
  },
};
