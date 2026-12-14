// x402-extract-numbers: pull numbers out of text, offline.
// Invoices, logs and scraped pages bury numbers that agents need
// to sum, filter or rank. Send text= to get every number found in
// plain text: integers and decimals, with comma thousands handled
// (1,234.5 becomes 1234.5). Optional min=/max= filter the results,
// and the summary carries count, sum, min and max so no second
// call is needed. No interpretation of what the numbers mean.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-numbers-preview.

export const extractNumbersTool = {
  slug: "x402-extract-nums",
  path: "/api/x402/x402-extract-nums",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Numbers",
  tags: ["text", "dev"],
  description:
    "Pull numbers out of text, offline. text= returns every number in plain text: integers and decimals, comma thousands handled (1,234.5 becomes 1234.5), hits deduplicated with first-seen position. min= and max= filter the results; the summary carries count, sum, min and max so one call covers totals and ranking. No interpretation of meaning. Built for invoices, logs and scraped pages. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-extract-nums-preview.",
  params: {
    text: { description: "Text to scan", example: "invoice 41: $1,250.50 and $980; total 2230.5" },
    min: { description: "Keep numbers >= min", example: "1000" },
    max: { description: "Keep numbers <= max", example: "2000" },
  },
  required: [],
  exampleQuery: { text: "invoice 41: $1,250.50 and $980; total 2230.5" },
  outputSchema: { type: "object", properties: { numbers: { type: "array" }, count: { type: "number" }, sum: { type: "number" }, "min": { "type": "number" }, "max": { "type": "number" } }, required: ["numbers", "count", "sum"] },
  outputExample: {
      "numbers": [
        {
          "value": 41,
          "raw": "41",
          "first_at": 8
        },
        {
          "value": 1250.5,
          "raw": "1,250.50",
          "first_at": 13
        },
        {
          "value": 980,
          "raw": "980",
          "first_at": 27
        },
        {
          "value": 2230.5,
          "raw": "2230.5",
          "first_at": 38
        }
      ],
      "count": 4,
      "sum": 4502,
      "min": 41,
      "max": 2230.5
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const num = (x, name) => {
      if (x === undefined || String(x).trim() === "") return null;
      const n = Number(String(x).trim());
      if (!Number.isFinite(n)) return { err: { ok: false, error: "invalid_" + name, hint: "number" } };
      return { n };
    };
    const lo = num(q?.min, "min");
    if (lo?.err) return lo.err;
    const hi = num(q?.max, "max");
    if (hi?.err) return hi.err;
    return { ok: true, value: { text, min: lo?.n ?? null, max: hi?.n ?? null } };
  },
  async run(v) {
    const seen = new Map();
    for (const m of v.text.matchAll(/\b\d[\d,]*(?:\.\d+)?\b/g)) {
      const raw = m[0];
      const value = Number(raw.replace(/,/g, ""));
      if (!seen.has(raw)) seen.set(raw, { raw, value, first_at: m.index });
    }
    let hits = [...seen.values()];
    if (v.min !== null) hits = hits.filter((x) => x.value >= v.min);
    if (v.max !== null) hits = hits.filter((x) => x.value <= v.max);
    const numbers = hits.map((x) => ({ value: x.value, raw: x.raw, first_at: x.first_at }));
    const sum = numbers.reduce((a, x) => a + x.value, 0);
    const values = numbers.map((x) => x.value);
    return { ok: true, result: {
      numbers,
      count: numbers.length,
      sum,
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
    } };
  },
};
