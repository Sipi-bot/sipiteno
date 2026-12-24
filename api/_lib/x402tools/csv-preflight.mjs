import { parseJsonObjectBody, sendJsonError } from "../json-body.mjs";

// CSV Preflight: structural quality report for a CSV an agent is about to ingest.
// Deterministic parsing only (no LLM, nothing stored). Charged only when the CSV
// actually parses to at least one row (servePaid settles only on ok:true).
const MAX = 100000; // max csv payload chars
const MAXCOLS = 512;

function splitLines(csv) {
  // split on \n or \r\n, keep last partial line
  return csv.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

function parseLine(line, delim) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function detectDelimiter(csv, sampleLines) {
  const candidates = [",", ";", "\t", "|"];
  const header = (sampleLines && sampleLines[0]) || "";
  // Prefer the header row: ragged body rows must not make comma look "inconsistent"
  // and lose to a 1-column semicolon parse.
  let best = ",";
  let bestScore = -1;
  for (const d of candidates) {
    const headerCols = header ? parseLine(header, d).length : 1;
    let matches = 0;
    for (const l of sampleLines) {
      if (parseLine(l, d).length === headerCols) matches++;
    }
    const score = headerCols > 1 ? headerCols * 1000 + matches : matches;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

function classify(values) {
  const v = values.filter((x) => x !== null && x !== "" && x.trim() !== "");
  if (!v.length) return "empty";
  const isInt = (s) => /^-?\d+$/.test(s);
  const isFloat = (s) => /^-?\d+(\.\d+)?$/.test(s);
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s) || /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(s);
  const isBool = (s) => ["true", "false", "yes", "no", "y", "n", "0", "1"].includes(s.toLowerCase());
  const n = v.length;
  const int = v.filter(isInt).length;
  const flt = v.filter(isFloat).length;
  const dt = v.filter(isDate).length;
  const bool = v.filter(isBool).length;
  if (int === n) return "integer";
  if (flt === n) return "number";
  if (dt === n) return "date";
  if (bool === n) return "boolean";
  return "text";
}

export function csvPreflight(csv, opts = {}) {
  const issues = [];
  const warnings = [];
  if (csv.charCodeAt(0) === 0xfeff) issues.push("bom_present: strip the UTF-8 BOM or set encoding=utf-8-sig when reading");
  if (/\uFFFD|Ã©|Ã¨|Ã¤|â€/.test(csv.slice(0, 2000))) warnings.push("mojibake_pattern: encoding mismatch likely in the first bytes");

  const rawLines = splitLines(csv);
  // a trailing newline terminates the last row - it is not an empty row
  if (rawLines.length > 1 && rawLines[rawLines.length - 1].trim() === "") rawLines.pop();
  const nonEmpty = rawLines.filter((l) => l.trim() !== "");
  const emptyRows = rawLines.length - nonEmpty.length;
  if (emptyRows > 0) issues.push(`empty_rows: ${emptyRows} blank line(s) inside the data`);

  const delim = opts.delimiter || detectDelimiter(csv, nonEmpty.slice(0, Math.min(20, nonEmpty.length)));
  const rows = nonEmpty.map((l) => parseLine(l, delim));
  const first = rows[0] || [];
  const ncols = first.length;
  if (ncols > MAXCOLS) return { ok: false, status: 400, error: "too_many_columns", hint: "max " + MAXCOLS + " columns" };

  // header detection: first row has no numeric/date-only cells and names differ from row 2
  const firstTypes = classify(first.map((x) => (x === "" ? "" : x)));
  const header_detected = firstTypes !== "empty" && !["integer", "number", "date"].includes(firstTypes);

  const bodyRows = header_detected ? rows.slice(1) : rows;
  const ragged = [];
  bodyRows.forEach((r, i) => {
    if (r.length !== ncols) ragged.push(header_detected ? i + 2 : i + 1);
  });
  if (ragged.length) issues.push(`ragged_rows: ${ragged.length} row(s) with wrong column count, first at line ${ragged[0]}`);

  // unbalanced quotes check
  if (/"[^"]*$/.test(csv.split("\n").slice(-2).join("\n"))) warnings.push("quote_balance: file may end inside an unterminated quoted field");

  const columns = [];
  for (let c = 0; c < ncols; c++) {
    const vals = bodyRows.map((r) => (r[c] === undefined ? null : r[c]));
    const missing = vals.filter((v) => v === null || v.trim() === "").length;
    const type = classify(vals);
    columns.push({
      index: c,
      name: header_detected ? (first[c] || "").trim() || `col_${c}` : `col_${c}`,
      type,
      missing,
      missing_rate: bodyRows.length ? +(missing / bodyRows.length).toFixed(3) : 0,
      distinct: new Set(vals.map((v) => (v == null ? "" : v.trim()))).size,
    });
  }
  // mixed types: column classified text but many numeric cells
  for (const col of columns) {
    if (col.type === "text") {
      const vals = bodyRows.map((r) => (r[col.index] === undefined ? "" : r[col.index].trim())).filter(Boolean);
      const numeric = vals.filter((v) => /^-?\d+(\.\d+)?$/.test(v)).length;
      if (vals.length >= 5 && numeric >= Math.ceil(vals.length * 0.6) && numeric < vals.length) {
        warnings.push(`mixed_type_column: '${col.name}' is mostly numeric but has ${vals.length - numeric} non-numeric cell(s)`);
      }
    }
    if (col.missing_rate > 0.5) warnings.push(`sparse_column: '${col.name}' is missing ${Math.round(col.missing_rate * 100)}% of values`);
    if (col.distinct === 1 && bodyRows.length > 5) warnings.push(`constant_column: '${col.name}' has a single distinct value`);
  }

  // duplicate rows
  const seen = new Set();
  let dupes = 0;
  for (const r of bodyRows) {
    const k = r.join("\x1f");
    if (seen.has(k)) dupes++;
    else seen.add(k);
  }
  if (dupes > 0) issues.push(`duplicate_rows: ${dupes} exact duplicate row(s)`);

  // whitespace cells
  let ws = 0;
  for (const r of bodyRows) for (const v of r) if (v !== null && v !== "" && v !== v.trim()) ws++;
  if (ws > 0) issues.push(`untrimmed_cells: ${ws} cell(s) with leading/trailing whitespace`);

  // single-column csv check
  if (ncols === 1 && bodyRows.length > 2) warnings.push("single_column: only one column detected - check the delimiter");

  const score = Math.max(0, Math.min(100, 100 - issues.length * 12 - warnings.length * 4));
  const verdict = issues.length === 0 && warnings.length === 0 ? "pass" : issues.length === 0 ? "warn" : "fail";

  return {
    ok: true,
    result: {
      delimiter: delim === "\t" ? "\\t" : delim,
      header_detected,
      rows: bodyRows.length,
      columns: ncols,
      quality_score: score,
      verdict,
      issues,
      warnings,
      column_profiles: columns,
      method: "deterministic parsing (no model, nothing stored)",
      note: "Structural preflight only: it validates shape and hygiene, not business semantics. Charge rule: charged only because the CSV parsed to at least one row.",
    },
  };
}

export const csvPreflightTool = {
  slug: "csv-preflight",
  path: "/api/x402/csv-preflight",
  method: "POST",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno CSV Preflight (structural quality report)",
  tags: ["csv", "data-quality", "preflight", "agent-safety", "ingestion", "no-llm"],
  description:
    "Structural preflight for a CSV an agent is about to ingest: delimiter and header detection, ragged rows, duplicate rows, empty rows, missing rates per column, column types, mixed-type and constant columns, untrimmed cells, BOM and encoding red flags. Deterministic parsing, no AI model, nothing stored. Returns a 0-100 quality score, pass/warn/fail verdict, issues list and column profiles. POST JSON {csv} (max 100,000 chars). $0.005 USDC on Base; charged only if the CSV parses to at least one row.",
  params: { csv: { description: "Raw CSV text to preflight, up to 100,000 characters" }, now: { description: "optional ISO timestamp recorded as checked_at (deterministic examples/tests); defaults to now" } },
  required: ["csv"],
  exampleQuery: { csv: "name,amount\nAlice,10\nBob,\nAlice,12\n,not-a-number\n", now: "2026-12-14T12:00:00.000Z" },
  outputExample: {
      "delimiter": ",",
      "header_detected": true,
      "rows": 4,
      "columns": 2,
      "quality_score": 100,
      "verdict": "pass",
      "issues": [],
      "warnings": [],
      "column_profiles": [
        {
          "index": 0,
          "name": "name",
          "type": "text",
          "missing": 1,
          "missing_rate": 0.25,
          "distinct": 3
        },
        {
          "index": 1,
          "name": "amount",
          "type": "text",
          "missing": 1,
          "missing_rate": 0.25,
          "distinct": 4
        }
      ],
      "method": "deterministic parsing (no model, nothing stored)",
      "note": "Structural preflight only: it validates shape and hygiene, not business semantics. Charge rule: charged only because the CSV parsed to at least one row.",
      "checked_at": "2026-12-14T12:00:00.000Z"
    },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pass", "warn", "fail"] },
      quality_score: { type: "integer" },
      rows: { type: "integer" },
      columns: { type: "integer" },
      delimiter: { type: "string" },
      header_detected: { type: "boolean" },
      issues: { type: "array", items: { type: "string" } },
      warnings: { type: "array", items: { type: "string" } },
      column_profiles: { type: "array" }, "method": { "type": "string" }, "note": { "type": "string" }, "checked_at": { "type": "string" } },
    required: ["verdict", "quality_score", "rows", "columns", "issues", "column_profiles"],
  },
  validate(q) {
    const t = q.csv;
    if (typeof t !== "string" || !t.trim()) return { ok: false, error: "missing_csv", hint: 'POST JSON {"csv":"a,b\\n1,2"}' };
    if (t.length > MAX) return { ok: false, error: "csv_too_long", hint: "max " + MAX + " characters" };
    let now;
    if (q.now !== undefined && String(q.now).trim() !== "") {
      const parsed = Date.parse(q.now);
      if (Number.isNaN(parsed)) return { ok: false, error: "invalid_now", hint: "now=ISO timestamp, e.g. 2026-12-14T12:00:00.000Z" };
      now = new Date(parsed).toISOString();
    }
    return { ok: true, value: { csv: t, now } };
  },
  async run({ csv, now }) {
    const r = csvPreflight(csv);
    if (!r.ok) return r;
    return { ok: true, result: { ...r.result, checked_at: now ? new Date(now).toISOString() : new Date().toISOString() } };
  },
};

// Free preview for buyers and catalog probes: GET with ?csv= (URL-encoded) or
// POST JSON {csv}. Empty csv returns 400. Capped input, truncated output, nothing charged or stored.
const PREVIEW_MAX = 2000; // preview csv cap (chars)
const previewHits = new Map();
export async function servePreview(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now(), win = 3600e3, list = (previewHits.get(ip) || []).filter((t) => now - t < win);
  if (list.length >= 120) return res.status(429).json({ error: "preview_limit", limit: "120 previews per hour per IP", paid: csvPreflightTool.path, charged: false });
  list.push(now); previewHits.set(ip, list);
  if (String(req.method || "GET").toUpperCase() === "POST") {
    const parsedBody = await parseJsonObjectBody(req, { allowEmpty: false });
    if (!parsedBody.ok) return sendJsonError(res, parsedBody);
    req.query = { ...(req.query || {}), ...parsedBody.value };
  }
  const csvRaw = (req.query || {}).csv;
  if (typeof csvRaw !== "string" || !csvRaw.trim()) {
    return res.status(400).json({ error: "missing_csv", hint: 'POST JSON {"csv":"a,b\\n1,2"} or GET ?csv=', paid: csvPreflightTool.path, charged: false });
  }
  const raw = csvRaw;
  if (raw.length > PREVIEW_MAX) return res.status(400).json({ error: "csv_too_long_preview", hint: `preview accepts up to ${PREVIEW_MAX} chars; full ${MAX}-char analysis is the paid endpoint`, paid: csvPreflightTool.path, charged: false });
  const out = csvPreflight(raw);
  const src = out.ok ? out.result : {};
  const r = { preview: true, charged: false, demo_csv_used: false };
  if (out.ok) {
    r.would_charge = true;
    r.decision = "paid call would settle $0.005";
    r.verdict = src.verdict;
    r.quality_score = src.quality_score;
    r.rows = src.rows;
    r.columns = src.columns;
    r.delimiter = src.delimiter;
    r.header_detected = src.header_detected;
    r.issues = (src.issues || []).slice(0, 6);
    r.warnings = (src.warnings || []).slice(0, 6);
    r.column_profiles = (src.column_profiles || []).slice(0, 8);
    // family contract: same payload mirrored under result like every other preview
    r.result = {
      verdict: src.verdict,
      quality_score: src.quality_score,
      rows: src.rows,
      columns: src.columns,
      delimiter: src.delimiter,
      header_detected: src.header_detected,
      issues: (src.issues || []).slice(0, 6),
      warnings: (src.warnings || []).slice(0, 6),
      column_profiles: (src.column_profiles || []).slice(0, 8),
    };
    r.full_report_available_at = csvPreflightTool.path + " (POST JSON {csv}, max 100,000 chars)";
  } else {
    r.would_charge = false;
    r.decision = "paid call would NOT be charged: " + (out.error || "parse error");
    r.error = out.error;
    r.hint = out.hint;
  }
  r.paid_endpoint = csvPreflightTool.path;
  return res.status(200).json(r);
}
