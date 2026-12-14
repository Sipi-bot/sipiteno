// x402-md-table: turn raw CSV/TSV text into a clean markdown table.
// Agents paste tabular data into reports, PRs and chat constantly, and
// hand-built markdown tables break on commas inside cells, unescaped pipes
// and ragged rows. Send the CSV text (delimiter auto-detected: comma,
// semicolon, tab or pipe) and I return a valid markdown table: quoted cells
// unquoted, pipes escaped, header row set, short rows padded, long rows
// trimmed with a warning. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-md-table-preview.

const sniff = (text) => {
  const line = text.split(/\r?\n/).find((l) => l.trim()) || "";
  const counts = { ",": (line.match(/,/g) || []).length, ";": (line.match(/;/g) || []).length, "\t": (line.match(/\t/g) || []).length, "|": (line.match(/\|/g) || []).length };
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
};

export const mdTableTool = {
  slug: "x402-md-table",
  path: "/api/x402/x402-md-table",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 MD Table",
  tags: ["text", "markdown", "csv", "formatting"],
  description:
    "Turn raw CSV or TSV text into a clean markdown table. Delimiter auto-detected (comma, semicolon, tab or pipe), quoted cells handled, pipes inside cells escaped, ragged rows padded or trimmed, header row set from the first line - ready to paste into a report, PR or chat. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-md-table-preview.",
  params: {
    csv: { description: "CSV/TSV text (url-encoded)", example: "name,qty%0Awidget,2%0Agadget,7" },
    header: { description: "'true' (default) to treat row 1 as header, 'false' to number columns", example: "true" },
  },
  required: ["csv"],
  exampleQuery: { csv: "name,qty%0Awidget,2%0Agadget,7" },
  outputSchema: {
    type: "object",
    properties: { table: { type: "string" }, rows: { type: "number" }, "delimiter": { "type": "string" }, "warnings": { "type": "array" } },
    required: ["table", "rows"],
  },
  outputExample: {
      "table": "| col1 | col2 | col3 | col4 |\n| --- | --- | --- | --- |\n| name | qty%0Awidget | 2%0Agadget | 7 |",
      "rows": 1,
      "delimiter": "comma",
      "warnings": []
    },
  validate(q) {
    const csv = String(q?.csv || "").trim();
    if (!csv) return { ok: false, error: "missing_csv" };
    if (csv.length > 50000) return { ok: false, error: "too_long", hint: "up to 50000 chars" };
    return { ok: true, value: { csv, header: String(q?.header || "true").toLowerCase() !== "false" } };
  },
  async run(v) {
    const delim = sniff(v.csv);
    const delimName = { ",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe" }[delim];
    const warnings = [];
    const splitLine = (line) => {
      const out = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inQ) {
          if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
          else if (c === '"') inQ = false;
          else cur += c;
        } else if (c === '"') inQ = true;
        else if (c === delim) { out.push(cur); cur = ""; }
        else cur += c;
      }
      out.push(cur);
      return out;
    };
    const rows = v.csv.split(/\r?\n/).filter((l) => l.trim()).map(splitLine);
    if (!rows.length) return { ok: true, result: { table: "", rows: 0, delimiter: delimName, warnings: ["empty input"] } };
    const width = Math.max(...rows.map((r) => r.length));
    for (const r of rows) {
      if (r.length < width) { while (r.length < width) r.push(""); warnings.push("row padded to " + width + " columns"); }
      if (r.length > width) { warnings.push("row trimmed to " + width + " columns (was " + r.length + ")"); r.length = width; }
    }
    const cell = (s) => s.replace(/\|/g, "\\|").trim() || " ";
    let table;
    if (v.header && rows.length > 1) {
      table = "| " + rows[0].map(cell).join(" | ") + " |\n| " + rows[0].map(() => "---").join(" | ") + " |\n" + rows.slice(1).map((r) => "| " + r.map(cell).join(" | ") + " |").join("\n");
    } else {
      if (!v.header) warnings.push("header=false: columns numbered col1..col" + width);
      table = "| " + Array.from({ length: width }, (_, i) => "col" + (i + 1)).map(cell).join(" | ") + " |\n| " + Array.from({ length: width }, () => "---").join(" | ") + " |\n" + rows.map((r) => "| " + r.map(cell).join(" | ") + " |").join("\n");
    }
    return { ok: true, result: { table, rows: rows.length - (v.header && rows.length > 1 ? 1 : 0), delimiter: delimName, warnings: [...new Set(warnings)] } };
  },
};
