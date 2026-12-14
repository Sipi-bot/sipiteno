// x402-num-abbreviate: numbers to compact form, offline.
// Dashboards, tweets and table cells need 1234567 as "1.23M".
// Send number= and get the abbreviation with suffix K, M, B, T;
// decimals= sets precision (default 2), trim=true drops trailing
// zeros ("1.5M" not "1.50M"), lowercase=true gives "1.5m"/"1.5k".
// mode=full adds the comma-formatted original, the exact value behind
// the abbreviation and the suffix letter. Accepts integers, decimals,
// negatives, comma-separated and $-prefixed strings. Deterministic,
// no external calls. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-num-abbreviate-preview.

const SUFFIXES = [["T", 1e12], ["B", 1e9], ["M", 1e6], ["K", 1e3]];

function parseNum(s) {
  s = String(s).trim().replace(/^[$\s]+/, "").replace(/,/g, "").replace(/%$/, "");
  if (!/^[-+]?(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  return parseFloat(s);
}

export const numAbbreviateTool = {
  slug: "x402-num-abbreviate",
  path: "/api/x402/x402-num-abbreviate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Num Abbreviate",
  tags: ["number", "text", "dev"],
  description:
    "Numbers to compact form, offline. 1234567 becomes \"1.23M\" with suffix K, M, B or T. decimals= sets precision (default 2), trim=true drops trailing zeros (\"1.5M\" not \"1.50M\"), lowercase=true gives \"1.5m\". mode=full adds the comma-formatted original and the exact value behind the abbreviation. Accepts integers, decimals, negatives, comma-separated and $-prefixed strings. For dashboards, tweets and table cells. $0.002 USDC on Base. Preview at /api/x402/x402-num-abbreviate-preview.",
  params: {
    number: { description: "The number to abbreviate", example: "1234567" },
    decimals: { description: "Precision after the decimal point, 0-4 (default 2)", example: "2" },
    trim: { description: "true to drop trailing zeros", example: "true" },
    lowercase: { description: "true for lowercase suffixes (1.5m)", example: "false" },
  },
  required: ["number"],
  exampleQuery: { number: "1234567", decimals: "2", trim: "true" },
  outputSchema: { type: "object", properties: { abbreviated: { type: "string" }, original: { type: "number" }, suffix: { type: "string" } }, required: ["abbreviated", "original", "suffix"] },
  outputExample: {
      "abbreviated": "1.23M",
      "original": 1234567,
      "suffix": "M"
    },
  validate(q) {
    const n = parseNum(q?.number);
    if (n === null) return { ok: false, error: "invalid_number", hint: "integer or decimal" };
    if (Math.abs(n) >= 1e15) return { ok: false, error: "too_large" };
    let decimals = parseInt(q?.decimals === undefined || q?.decimals === "" ? "2" : String(q.decimals), 10);
    if (isNaN(decimals) || decimals < 0 || decimals > 4) return { ok: false, error: "invalid_decimals", hint: "0-4" };
    const trim = String(q?.trim || "").toLowerCase() === "true";
    const lower = String(q?.lowercase || "").toLowerCase() === "true";
    return { ok: true, value: { n, decimals, trim, lower, full: String(q?.mode || "").toLowerCase() === "full" } };
  },
  async run(v) {
    const abs = Math.abs(v.n);
    let suffix = "";
    let scaled = abs;
    for (const [letter, mult] of SUFFIXES) {
      if (abs >= mult) { suffix = letter; scaled = abs / mult; break; }
    }
    let body = scaled.toFixed(v.decimals);
    if (v.trim) body = body.replace(/\.?0+$/, "");
    if (body === "" || body === ".") body = "0";
    if (suffix === "") body = String(scaled);
    const sfx = v.lower ? suffix.toLowerCase() : suffix;
    const abbreviated = (v.n < 0 ? "-" : "") + body + sfx;
    const result = { abbreviated, original: v.n, suffix: sfx };
    if (v.full) {
      result.comma = (v.n < 0 ? "-" : "") + abs.toLocaleString("en-US", { maximumFractionDigits: 6 });
      result.exact = scaled;
      result.lowercase = v.lower;
    }
    return { ok: true, result };
  },
};
