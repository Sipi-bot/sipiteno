// x402-csv2json: parse CSV into JSON rows, offline.
// The other half of x402-json2csv. Handles quoted fields, embedded
// commas and newlines, delimiter auto-detect (, ; tab |), header
// row, light type inference (number/bool/null). Pure JS, no
// upstream. Send csv=... URL-encoded (max 60000 chars), optional
// delimiter=a,b,tab,|, noheader=true. $0.002 USDC on Base.
// Preview at /api/x402/x402-csv2json-preview.

function splitLine(line, d) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else {
      if (ch === '"') q = true;
      else if (ch === d) { out.push(cur); cur = ""; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}
const infer = s => {
  const t = s.trim();
  if (t === "" || t.toLowerCase() === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) { const n = Number(t); if (Number.isSafeInteger(n) || /^-?\d+\.\d+$/.test(t)) return n; }
  if (t.toLowerCase() === "true") return true;
  if (t.toLowerCase() === "false") return false;
  return t;
};

export const csv2jsonTool = {
  slug: "x402-csv2json",
  path: "/api/x402/x402-csv2json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CSV2JSON",
  tags: ["csv", "json", "conversion"],
  description:
    "Parse CSV into JSON rows, fully offline: quoted fields, embedded commas/newlines, delimiter auto-detect (comma, semicolon, tab, pipe), light type inference (numbers, booleans, null). Send csv=... URL-encoded (max 60000 chars). $0.002 USDC on Base. Preview at /api/x402/x402-csv2json-preview.",
  params: { csv: { description: "CSV text (URL-encoded)" }, delimiter: { description: "optional: , ; tab or |" }, noheader: { description: "true = first row is data" } },
  required: ["csv"],
  exampleQuery: { csv: "id,name\n1,alpha\n2,beta" },
  outputSchema: { type: "object", properties: { rows: { type: "array" }, count: { type: "number" }, "truncated": { "type": "boolean" }, "delimiter": { "type": "string" }, "inferred_types": { "type": "boolean" } }, required: ["rows", "count"] },
  outputExample: {
      "rows": [
        {
          "id": 1,
          "name": "alpha"
        },
        {
          "id": 2,
          "name": "beta"
        }
      ],
      "count": 2,
      "truncated": false,
      "delimiter": ",",
      "inferred_types": true
    },
  validate(q) {
    const csv = String(q?.csv ?? "");
    if (!csv.trim()) return { ok: false, error: "csv_required" };
    if (csv.length > 60000) return { ok: false, error: "csv_too_long_max_60000" };
    let d = String(q?.delimiter ?? "").trim();
    d = d === "tab" ? "\t" : d === "" ? null : d;
    const noheader = String(q?.noheader ?? "").trim().toLowerCase() === "true";
    return { ok: true, value: { csv, d, noheader } };
  },
  async run(v) {
    let lines = [], cur = "", q = false;
    for (const ch of v.csv) {
      if (ch === '"') { q = !q; cur += ch; }
      else if ((ch === "\n") && !q) { lines.push(cur); cur = ""; }
      else cur += ch;
    }
    if (cur.trim()) lines.push(cur);
    lines = lines.filter(l => l.trim() !== "");
    if (!lines.length) return { ok: false, error: "empty_csv" };
    let d = v.d;
    if (!d) {
      const first = lines[0];
      const counts = { ",": (first.match(/,/g) || []).length, ";": (first.match(/;/g) || []).length, "\t": (first.match(/\t/g) || []).length, "|": (first.match(/\|/g) || []).length };
      d = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ",";
    }
    const rows = lines.map(l => splitLine(l, d).map(c => c.replace(/^\s*"|"\s*$/g, "")));
    let headers, dataRows;
    if (v.noheader) { headers = rows[0].map((_, i) => `col_${i + 1}`); dataRows = rows; }
    else { headers = rows[0].map((h, i) => h.trim() || `col_${i + 1}`); dataRows = rows.slice(1); }
    const out = dataRows.map(r => Object.fromEntries(headers.map((h, i) => [h, infer(r[i] ?? "")])));
    return { ok: true, result: {
      rows: out.slice(0, 2000),
      count: out.length,
      truncated: out.length > 2000,
      delimiter: d === "\t" ? "tab" : d,
      inferred_types: v.noheader ? false : true,
    } };
  },
};
