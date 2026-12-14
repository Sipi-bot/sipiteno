// x402-json2csv: convert a JSON array to CSV/TSV, offline.
// Agents moving data into spreadsheets, sheets, or DB imports need
// this constantly. Pure JS, proper quoting, no upstream, never
// rate-limited. Send items=[...objects] URL-encoded (max 20000
// chars). Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-json2csv-preview.

function cell(v, delim) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  if (s.includes(delim) || s.includes('"') || /[\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export const json2csvTool = {
  slug: "x402-json2csv",
  path: "/api/x402/x402-json2csv",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno JSON2CSV",
  tags: ["csv", "json", "data"],
  description:
    "Convert a JSON array of objects to CSV or TSV, fully offline: proper quoting, custom delimiter, field selection, optional header row. Send items=[...] URL-encoded (max 20000 chars), delimiter=,|;|tab, fields=a,b, header=true|false. $0.002 USDC on Base. Preview at /api/x402/x402-json2csv-preview.",
  params: {
    items: { description: "JSON array of objects (URL-encoded)" },
    delimiter: { description: ", | ; | tab (default ,)" },
    fields: { description: "comma-separated column order (default: union of keys, insertion order)" },
    header: { description: "include header row (default true)" },
  },
  required: ["items"],
  exampleQuery: { items: '[{"name":"Ada","score":9},{"name":"Nikola","score":10}]' },
  outputSchema: { type: "object", properties: { csv: { type: "string" }, rows: { type: "number" }, "columns": { "type": "number" }, "delimiter": { "type": "string" } }, required: ["csv", "rows"] },
  outputExample: {
      "csv": "name,score\nAda,9\nNikola,10",
      "rows": 2,
      "columns": 2,
      "delimiter": ","
    },
  validate(q) {
    const raw = String(q?.items ?? "").trim();
    if (!raw) return { ok: false, error: "items_required" };
    let arr;
    try { arr = JSON.parse(raw); } catch { return { ok: false, error: "items_not_valid_json" }; }
    if (!Array.isArray(arr)) return { ok: false, error: "items_must_be_array" };
    if (arr.length === 0) return { ok: false, error: "items_empty" };
    if (arr.length > 2000) return { ok: false, error: "too_many_rows_max_2000" };
    for (const it of arr) if (typeof it !== "object" || it === null || Array.isArray(it)) return { ok: false, error: "rows_must_be_objects" };
    const delim = q?.delimiter === ";" ? ";" : q?.delimiter === "tab" || q?.delimiter === "\\t" ? "\t" : ",";
    let fields = null;
    if (q?.fields) {
      fields = String(q.fields).split(",").map(f => f.trim()).filter(Boolean);
      if (!fields.length) return { ok: false, error: "fields_empty" };
    }
    const header = q?.header !== "false";
    return { ok: true, value: { arr, delim, fields, header } };
  },
  async run(v) {
    const keys = v.fields || [...v.arr.reduce((set, o) => { for (const k of Object.keys(o)) set.add(k); return set; }, new Set())];
    const rows = [];
    if (v.header) rows.push(keys.map(k => cell(k, v.delim)).join(v.delim));
    for (const o of v.arr) rows.push(keys.map(k => cell(o[k], v.delim)).join(v.delim));
    return { ok: true, result: { csv: rows.join("\n"), rows: v.arr.length, columns: keys.length, delimiter: v.delim === "\t" ? "tab" : v.delim } };
  },
};
