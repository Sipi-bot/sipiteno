// x402-extract-dates: find calendar dates in text and return
// them normalized to ISO 8601, offline. Contracts, invoices,
// emails and notes carry dates as 2024-03-15, 03/15/2024,
// 15.03.2024, March 15 2024 or 15 Mar. Send text= to get each
// match with its raw form and ISO date. Numeric day/month
// order is marked ambiguous:true when both readings are valid
// (03/04/2024 could be March 4 or April 3); day > 12 or month
// > 12 disambiguates. Years 1900-2099. No network calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-dates-preview.

export const extractDatesTool = {
  slug: "x402-extract-dates",
  path: "/api/x402/x402-extract-dates",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Dates",
  tags: ["text", "data"],
  description:
    "Find calendar dates in text and return them normalized to ISO 8601, offline. Contracts, invoices, emails and notes carry dates as 2024-03-15, 03/15/2024, 15.03.2024, March 15 2024 or 15 Mar. Send text= to get each match with its raw form and ISO date. Numeric day/month order is marked ambiguous when both readings are valid (03/04/2024); day over 12 or month over 12 disambiguates. Years 1900-2099. No network calls. $0.002 USDC on Base. Preview at /api/x402/x402-extract-dates-preview.",
  params: { text: { description: "Text to scan for dates", example: "Due 03/15/2024 or 2024-03-15" } },
  required: ["text"],
  exampleQuery: { text: "Due 03/15/2024 or 2024-03-15" },
  outputSchema: { type: "object", properties: { dates: { type: "object" } }, required: ["dates"] },
  outputExample: {
      "dates": {
        "_note": "array of 1",
        "first": {
          "raw": "2024-03-15",
          "iso": "2024-03-15",
          "ambiguous": false
        },
        "all": [
          {
            "raw": "2024-03-15",
            "iso": "2024-03-15",
            "ambiguous": false
          }
        ]
      }
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 100000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const days = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    const valid = (y, m, d) => y >= 1900 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= days(y, m);
    const out = [];
    const seen = new Set();
    const push = (raw, y, mo, d, amb) => {
      const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (seen.has(iso)) return;
      seen.add(iso);
      out.push({ raw, iso, ambiguous: !!amb });
    };
    const text = v.text;
    let m;
    const reISO = /\b(19\d\d|20\d\d)-(\d{1,2})-(\d{1,2})\b/g;
    while ((m = reISO.exec(text))) if (valid(+m[1], +m[2], +m[3])) push(m[0], +m[1], +m[2], +m[3]);
    const reNum = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](19\d\d|20\d\d)\b/g;
    while ((m = reNum.exec(text))) {
      const a = +m[1], b = +m[2], y = +m[3];
      let y2, mo, d, amb = false;
      if (a > 12 && b <= 12) { mo = b; d = a; }
      else if (b > 12 && a <= 12) { mo = a; d = b; amb = true; }
      else { mo = a; d = b; amb = true; } // default MM/DD (US), flagged
      if (valid(y, mo, d)) push(m[0], y, mo, d, amb);
    }
    const reWord = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(19\d\d|20\d\d)\b/gi;
    while ((m = reWord.exec(text))) {
      const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
      if (mo && valid(+m[3], mo, +m[2])) push(m[0], +m[3], mo, +m[2]);
    }
    const reWord2 = /\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+([A-Za-z]{3,9})\.?,?\s+(19\d\d|20\d\d)\b/gi;
    while ((m = reWord2.exec(text))) {
      const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
      if (mo && valid(+m[3], mo, +m[1])) push(m[0], +m[3], mo, +m[1]);
    }
    const reWordNoYear = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi;
    if (!out.length) {
      while ((m = reWordNoYear.exec(text))) {
        const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
        if (mo && +m[2] >= 1 && +m[2] <= 31) { out.push({ raw: m[0], iso: null, note: "no year", ambiguous: true }); break; }
      }
    }
    const dedup = [];
    const raws = new Set();
    for (const it of out) { if (!raws.has(it.raw)) { raws.add(it.raw); dedup.push(it); } }
    return { ok: true, result: { dates: { _note: `array of ${dedup.length}`, first: dedup[0] || null, all: dedup } } };
  },
};
