// x402-locale-number: parse locale-formatted numbers, offline.
// Agents read European invoices (1.234,56), Swiss ones (1'234.56), Indian
// groups (12,34,567.89), US strings ($1,234.56) and keep off-by-thousands
// errors. Send value= (string) and get {number, detected} - the decimal
// separator, thousands separator and grouping style are detected from the
// string itself, with explicit ambiguity errors instead of a guess.
// Send number= plus mode=format with decimal= and thousands= to render a
// number in a chosen locale style. Currency symbols and spaces are stripped.
// Deterministic, no external calls. Charged immediately. $0.002 USDC on Base.
// Preview at /api/x402/x402-locale-number-preview.

function detectAndParse(raw) {
  let s = raw.trim().replace(/^[-+]/, (m) => m);
  const sign = raw.trim().startsWith("-") ? -1 : 1;
  s = s.replace(/[$€£¥₴₺₹CHF|USD|EUR|GBP]/gi, "").trim();
  s = s.replace(/\s|'|\u00A0/g, "");
  if (!/^[\d.,]+$/.test(s)) throw new Error("unparsable_characters");
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot === -1 && lastComma === -1) return { number: sign * parseInt(s, 10), decimal: null, thousands: null, grouping: "none" };
  if (lastComma === -1) {
    // dots only: decimal (3.14) unless grouped thousands (1.234.567)
    const parts = s.split(".");
    if (parts.length > 2) return { number: sign * parseInt(parts.join(""), 10), decimal: null, thousands: ".", grouping: "three" };
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) throw new Error("ambiguous_separators"); // 1.234: US thousand or EU decimal
    return { number: sign * parseFloat(s), decimal: ".", thousands: null, grouping: "none" };
  }
  if (lastDot === -1) {
    const parts = s.split(",");
    if (parts.length > 2) return { number: sign * parseInt(parts.join(""), 10), decimal: null, thousands: ",", grouping: "three" };
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) throw new Error("ambiguous_separators"); // 1,234: US thousand or EU decimal
    return { number: sign * parseFloat(parts.join(".")), decimal: ",", thousands: null, grouping: "none" };
  }
  // both present: the LAST one is the decimal separator
  if (lastComma > lastDot) {
    const dec = s.slice(lastComma + 1);
    if (dec.length > 6) throw new Error("ambiguous_separators");
    return { number: sign * parseFloat(s.slice(0, lastComma).replace(/\./g, "") + "." + dec), decimal: ",", thousands: ".", grouping: "three" };
  }
  const dec = s.slice(lastDot + 1);
  if (dec.length > 6) throw new Error("ambiguous_separators");
  return { number: sign * parseFloat(s.slice(0, lastDot).replace(/,/g, "") + "." + dec), decimal: ".", thousands: ",", grouping: "three" };
}

export const localeNumberTool = {
  slug: "x402-locale-number",
  path: "/api/x402/x402-locale-number",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Locale Number",
  tags: ["numbers", "locale", "invoice", "dev", "agents"],
  description:
    "Parse locale-formatted numbers, offline. Send value= (string) and get {number, detected}: decimal/thousands separators and grouping auto-detected (US 1,234.56, EU 1.234,56, Swiss 1'234.56, spaces, currency symbols). Explicit ambiguity errors instead of an off-by-thousands guess. Or send number= with mode=format plus decimal= and thousands= to render a number in a locale style. $0.002 USDC on Base. Preview at /api/x402/x402-locale-number-preview.",
  params: {
    value: { description: "Locale number string to parse (use value OR number)", example: "1.234,56" },
    number: { description: "Number to format (mode=format)", example: "1234.56" },
    mode: { description: "parse (default) or format", example: "parse" },
    decimal: { description: "Decimal separator for format mode, default ','", example: "," },
    thousands: { description: "Thousands separator for format mode, default '.'", example: "." },
  },
  required: [],
  exampleQuery: { value: "1.234,56" },
  outputSchema: {
    type: "object",
    properties: {
      number: { type: "number" },
      detected: { type: "object" },
      formatted: { type: "string" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["number", "detected"],
  },
  outputExample: { number: 1234.56, detected: { decimal: ",", thousands: ".", grouping: "three" } },
  validate(q) {
    const hasValue = q?.value !== undefined && String(q.value).trim() !== "";
    const hasNumber = q?.number !== undefined && String(q.number).trim() !== "";
    const mode = q?.mode === "format" ? "format" : "parse";
    if (mode === "format" && !hasNumber) return { ok: false, error: "missing_number", hint: "mode=format needs number=" };
    if (mode === "parse" && !hasValue) return { ok: false, error: "missing_value", hint: "send value=<string> or mode=format&number=" };
    if (hasValue && String(q.value).length > 40) return { ok: false, error: "value_too_long" };
    return { ok: true, value: { value: String(q?.value || ""), number: hasNumber ? Number(q.number) : null, mode, decimal: String(q?.decimal || ","), thousands: String(q?.thousands || ".") } };
  },
  async run(v) {
    try {
      if (v.mode === "format") {
        const n = v.number;
        if (!isFinite(n)) throw new Error("unparsable_characters");
        const [intPart, decPart] = Math.abs(n).toFixed(6).replace(/0+$/, "").replace(/\.$/, "").split(".");
        const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, v.thousands);
        const formatted = (n < 0 ? "-" : "") + grouped + (decPart ? v.decimal + decPart : "");
        return { ok: true, result: { number: n, detected: {}, formatted } };
      }
      const d = detectAndParse(v.value);
      return { ok: true, result: { number: d.number, detected: { decimal: d.decimal, thousands: d.thousands, grouping: d.grouping } } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      return {
        ok: true,
        result: {
          number: null,
          detected: {},
          error: msg.startsWith("ambiguous") || msg.startsWith("unparsable") ? msg : "unparsable",
          hint: msg.startsWith("ambiguous")
            ? "decimal part over 6 digits - state the separators explicitly with mode=format"
            : "supported: digits, . , ' spaces, currency symbols, minus",
        },
      };
    }
  },
};
