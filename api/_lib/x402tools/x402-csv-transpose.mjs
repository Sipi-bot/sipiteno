// x402-csv-transpose: swap rows and columns of a CSV, offline.
// Agents get long CSVs with dozens of row-records and need them
// sideways for wide tables, pivots or reports, and hand-rolled
// text.split("\n") breaks on quoted commas. Send csv= and get the
// transposed grid back as CSV: rows become columns and columns become
// rows, RFC-4180 quoted fields, escaped quotes and embedded newlines
// are respected, delimiter= supports , ; \t | (auto-detected by
// default), out_delimiter= changes the output delimiter. Deterministic,
// no external calls. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-csv-transpose-preview.

function parseCsv(text, delim) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field); field = "";
    } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      if (ch === "\r") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); if (row.length > 1 || row[0] !== "") rows.push(row); }
  return rows;
}

function unparse(rows, delim) {
  return rows.map((r) => r.map((f) => {
    if (new RegExp(`[${"\\\\".repeat(0)}]`).test("")) return f;
    const needs = f.includes(delim) || f.includes('"') || f.includes("\n") || f.includes("\r");
    return needs ? '"' + f.replace(/"/g, '""') + '"' : f;
  }).join(delim)).join("\n") + "\n";
}

function detect(text) {
  const sample = text.slice(0, 4000);
  const counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  let inQ = false;
  for (const ch of sample) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

export const csvTransposeTool = {
  slug: "x402-csv-transpose",
  path: "/api/x402/x402-csv-transpose",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 CSV Transpose",
  tags: ["csv", "data", "dev"],
  description:
    "Swap rows and columns of a CSV, offline. Rows become columns and columns become rows for wide tables, pivots and reports. RFC-4180 quoted fields, escaped quotes and embedded newlines are respected; delimiter= supports comma, semicolon, tab and pipe with auto-detection by default; out_delimiter= changes the output delimiter. Send csv=. Hand-rolled text.split() breaks on quoted commas; this does not. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-csv-transpose-preview.",
  params: {
    csv: { description: "The CSV text to transpose", example: "name,age\nAda,36\nAlan,41" },
    delimiter: { description: "Input delimiter, default auto-detect", example: "," },
    out_delimiter: { description: "Output delimiter, defaults to input delimiter", example: ";" },
  },
  required: ["csv"],
  exampleQuery: { csv: "name,age\nAda,36\nAlan,41" },
  outputSchema: { type: "object", properties: { rows: { type: "number" }, cols: { type: "number" }, csv: { type: "string" } }, required: ["rows", "cols", "csv"] },
  outputExample: { rows: 2, cols: 3, csv: "name,Ada,Alan\nage,36,41\n" },
  validate(q) {
    const csv = String(q?.csv ?? "");
    if (!csv.trim()) return { ok: false, error: "missing_csv" };
    if (csv.length > 100000) return { ok: false, error: "too_long" };
    let delim = q?.delimiter === undefined || String(q.delimiter) === "" ? null : String(q.delimiter);
    if (delim === "\\t") delim = "\t";
    if (delim && !",;\t|".includes(delim)) return { ok: false, error: "invalid_delimiter", hint: ", ; tab or |" };
    let out = q?.out_delimiter === undefined || String(q.out_delimiter) === "" ? null : String(q.out_delimiter);
    if (out === "\\t") out = "\t";
    if (out && !",;\t|".includes(out)) return { ok: false, error: "invalid_out_delimiter", hint: ", ; tab or |" };
    return { ok: true, value: { csv, delim, out } };
  },
  async run(v) {
    const delim = v.delim || detect(v.csv);
    const outDelim = v.out || delim;
    const rows = parseCsv(v.csv, delim);
    if (!rows.length) return { ok: false, error: "empty_csv" };
    const cols = Math.max(...rows.map((r) => r.length));
    const padded = rows.map((r) => { const c = r.slice(); while (c.length < cols) c.push(""); return c; });
    const grid = Array.from({ length: cols }, (_, c) => padded.map((r) => r[c]));
    return { ok: true, result: { rows: grid.length, cols, csv: unparse(grid, outDelim) } };
  },
};
