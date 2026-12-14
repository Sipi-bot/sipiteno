// x402-extract-money: pull money amounts out of text, offline.
// Invoices, receipts and scraped pages mention money as $1,250.50,
// EUR 100 or 50 USD. Send text= to get each amount normalized: the
// numeric value, the ISO currency code, and the raw form as written,
// deduplicated with first-seen position. The summary groups totals
// per currency so one call answers "how much and in what". Symbol
// coverage: $ USD, EUR, GBP, JPY, CNY, CHF, CAD, AUD, INR, UAH,
// PLN, SEK, NOK, DKK, BRL, MXN, ZAR, TRY, SGD, HKD. No conversion
// between currencies, no network. Deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-money-preview.

export const extractMoneyTool = {
  slug: "x402-extract-money",
  path: "/api/x402/x402-extract-money",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Money",
  tags: ["text", "dev"],
  description:
    "Pull money amounts out of text, offline. Invoices and pages mention money as $1,250.50, EUR 100 or 50 USD. text= returns each amount normalized: numeric value, ISO currency code and the raw form, deduplicated with first-seen position. The summary groups totals per currency so one call answers how much. Covers USD, EUR, GBP, JPY, CNY, CHF, CAD, AUD, INR, UAH, PLN, SEK, NOK, DKK, BRL, MXN, ZAR, TRY, SGD, HKD. No conversion. Deterministic. Preview at /api/x402/x402-extract-money-prev $0.002/call.",
  params: {
    text: { description: "Text to scan", example: "invoice $1,250.50, deposit EUR 100, fee 50 USD" },
  },
  required: [],
  exampleQuery: { text: "invoice $1,250.50, deposit EUR 100, fee 50 USD" },
  outputSchema: { type: "object", properties: { amounts: { type: "array" }, totals: { type: "object" } }, required: ["amounts", "totals"] },
  outputExample: {
      "amounts": [
        {
          "value": 1250.5,
          "currency": "USD",
          "raw": "$1,250.50",
          "first_at": 8
        },
        {
          "value": 100,
          "currency": "EUR",
          "raw": "EUR 100",
          "first_at": 27
        },
        {
          "value": 50,
          "currency": "USD",
          "raw": "50 USD",
          "first_at": 40
        }
      ],
      "totals": {
        "USD": 1300.5,
        "EUR": 100
      }
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const SYM = { "$": "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "元": "CNY", "₴": "UAH", "₺": "TRY", "₹": "INR", "zł": "PLN", "R$": "BRL" };
    const CODES = ["USD", "EUR", "GBP", "JPY", "CNY", "CHF", "CAD", "AUD", "INR", "UAH", "PLN", "SEK", "NOK", "DKK", "BRL", "MXN", "ZAR", "TRY", "SGD", "HKD"];
    const seen = new Map();
    const NUM = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
    const re = new RegExp(String.raw`([$€£¥元₴₺₹]\s?${NUM})|(R\$\s?${NUM})|(zł\s?${NUM})|(${NUM}\s?zł)|(${NUM}\s?(?:USD|EUR|GBP|JPY|CNY|CHF|CAD|AUD|INR|UAH|PLN|SEK|NOK|DKK|BRL|MXN|ZAR|TRY|SGD|HKD)\b)|((?:USD|EUR|GBP|JPY|CNY|CHF|CAD|AUD|INR|UAH|PLN|SEK|NOK|DKK|BRL|MXN|ZAR|TRY|SGD|HKD)\s?${NUM})`, "gi");
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      if (seen.has(raw)) continue;
      let code = null;
      let numPart = raw;
      const symKeys = Object.keys(SYM).sort((a, b) => b.length - a.length);
      for (const sym of symKeys) {
        if (numPart.startsWith(sym)) {
          code = SYM[sym];
          numPart = numPart.slice(sym.length);
          break;
        }
        if (numPart.endsWith(sym)) {
          code = SYM[sym];
          numPart = numPart.slice(0, -sym.length);
          break;
        }
      }
      if (!code) {
        for (const c of CODES) {
          if (numPart.toUpperCase().includes(c)) {
            code = c;
            numPart = numPart.replace(new RegExp(c, "i"), "");
            break;
          }
        }
      }
      const value = Number(numPart.replace(/[\s,]/g, ""));
      if (!Number.isFinite(value) || value <= 0) continue;
      seen.set(raw, { value, currency: code, raw, first_at: m.index });
    }
    const amounts = [...seen.values()];
    const totals = {};
    for (const a of amounts) totals[a.currency] = Math.round(((totals[a.currency] || 0) + a.value) * 100) / 100;
    return { ok: true, result: { amounts, totals } };
  },
};
