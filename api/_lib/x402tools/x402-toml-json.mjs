// x402-toml-json: TOML to JSON and JSON to TOML, offline.
// TOML is the config language of pyproject.toml, Cargo.toml and
// wrangler.toml: agents touch it daily and keep breaking it by hand.
// Send mode=toml (default) with a TOML document to get JSON; send
// mode=json with a JSON object to get clean TOML (tables, inline arrays,
// escaped strings, no invalid nesting). Supports tables, dotted keys,
// arrays of tables, inline tables, basic and literal strings, integers,
// floats, booleans. Date literals are returned as strings. Deterministic,
// no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-toml-json-preview.

function parseToml(text) {
  const root = {};
  let cur = root;
  const lines = String(text).split(/\r?\n/);
  let i = 0;
  const parseVal = (s) => {
    s = s.trim();
    if (!s) throw new Error("empty value");
    if (s.startsWith('"')) {
      let out = "";
      let j = 1;
      while (j < s.length && s[j] !== '"') {
        if (s[j] === "\\") {
          const c = s[j + 1];
          out += c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : c === '"' ? '"' : c === "\\" ? "\\" : c;
          j += 2;
        } else { out += s[j]; j++; }
      }
      if (s[j] !== '"') throw new Error("unterminated string");
      return out;
    }
    if (s.startsWith("'")) {
      const j = s.indexOf("'", 1);
      if (j < 0) throw new Error("unterminated literal string");
      return s.slice(1, j);
    }
    if (s.startsWith("[") && s.endsWith("]") && !/^\[\[/.test(s)) {
      const inner = s.slice(1, -1);
      const items = [];
      let depth = 0, buf = "", q = null;
      for (const ch of inner) {
        if (q) { buf += ch; if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'") { q = ch; buf += ch; continue; }
        if (ch === "[") depth++;
        if (ch === "]") depth--;
        if (ch === "," && depth === 0) { items.push(buf); buf = ""; continue; }
        buf += ch;
      }
      if (buf.trim()) items.push(buf);
      return items.map((x) => parseVal(x));
    }
    if (s.startsWith("{") && s.endsWith("}")) {
      const inner = s.slice(1, -1);
      const obj = {};
      let depth = 0, buf = "", q = null;
      for (const ch of inner) {
        if (q) { buf += ch; if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'") { q = ch; buf += ch; continue; }
        if (ch === "{") depth++;
        if (ch === "}") depth--;
        if (ch === "," && depth === 0) { assignInline(obj, buf); buf = ""; continue; }
        buf += ch;
      }
      if (buf.trim()) assignInline(obj, buf);
      return obj;
    }
    if (s === "true") return true;
    if (s === "false") return false;
    if (/^[+-]?\d+$/.test(s.replace(/_/g, ""))) return parseInt(s.replace(/_/g, ""), 10);
    if (/^[+-]?(\d+\.\d+|\d+([eE][+-]?\d+))$/.test(s.replace(/_/g, ""))) return parseFloat(s.replace(/_/g, ""));
    return s; // dates, times: kept as strings
  };
  const assignInline = (obj, pair) => {
    const eq = pair.indexOf("=");
    if (eq < 0) return;
    const key = pair.slice(0, eq).trim();
    obj[key] = parseVal(pair.slice(eq + 1));
  };
  const getKey = (k) => {
    const parts = [];
    let buf = "", q = null;
    for (const ch of k.trim()) {
      if (q) { if (ch === q) q = null; else buf += ch; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === "." && !q) { parts.push(buf.trim()); buf = ""; continue; }
      buf += ch;
    }
    parts.push(buf.trim());
    return parts;
  };
  const descend = (path, lastIsArray) => {
    let node = root;
    for (let d = 0; d < path.length; d++) {
      if (d === path.length - 1) {
        const t = {};
        if (lastIsArray) { if (!Array.isArray(node[path[d]])) node[path[d]] = []; node[path[d]].push(t); return t; }
        else if (node[path[d]] === undefined) node[path[d]] = t;
        return node[path[d]];
      }
      if (node[path[d]] === undefined) node[path[d]] = {};
      node = Array.isArray(node[path[d]]) ? node[path[d]][node[path[d]].length - 1] : node[path[d]];
    }
    return node;
  };
  for (i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[[")) {
      const end = line.indexOf("]]");
      const path = getKey(line.slice(2, end));
      cur = descend(path, true);
      continue;
    }
    if (line.startsWith("[")) {
      const end = line.indexOf("]");
      const path = getKey(line.slice(1, end));
      cur = descend(path, false);
      continue;
    }
    const eq = line.indexOf("=");
    if (eq < 0) throw new Error("line " + (i + 1) + ": expected key = value");
    const parts = getKey(line.slice(0, eq));
    const val = parseVal(line.slice(eq + 1));
    let node = cur;
    for (let d = 0; d < parts.length - 1; d++) {
      if (node[parts[d]] === undefined || Array.isArray(node[parts[d]])) node[parts[d]] = {};
      node = node[parts[d]];
    }
    node[parts[parts.length - 1]] = val;
  }
  return root;
}

function toToml(obj, top = true) {
  const esc = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t") + '"';
  const inline = (v) => {
    if (v === null || v === undefined) return '""';
    if (typeof v === "string") return esc(v);
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (Array.isArray(v)) return "[" + v.map(inline).join(", ") + "]";
    return "{" + Object.entries(v).map(([k, x]) => k + " = " + inline(x)).join(", ") + "}";
  };
  const tables = [];
  const scalars = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) tables.push([k, v]);
    else scalars.push([k, v]);
  }
  let out = "";
  for (const [k, v] of scalars) out += k + " = " + inline(v) + "\n";
  for (const [k, v] of tables) {
    out += "\n[" + k + "]\n" + (top ? toToml(v, false).split("\n").map((l) => l ? l : l).join("\n") : "");
    for (const [k2, v2] of Object.entries(v)) {
      if (v2 !== null && typeof v2 === "object" && !Array.isArray(v2)) continue;
    }
  }
  // simpler recursive emit
  out = "";
  const emit = (node, prefix) => {
    const simple = [];
    const subs = [];
    for (const [k, v] of Object.entries(node)) {
      if (v !== null && typeof v === "object" && !Array.isArray(v)) subs.push([k, v]);
      else simple.push([k, v]);
    }
    for (const [k, v] of simple) out += k + " = " + inline(v) + "\n";
    for (const [k, v] of subs) {
      out += "\n[" + prefix + k + "]\n";
      emit(v, prefix + k + ".");
    }
  };
  emit(obj, "");
  return out.trimEnd() + "\n";
}

export const tomlJsonTool = {
  slug: "x402-toml-json",
  path: "/api/x402/x402-toml-json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 TOML JSON",
  tags: ["config", "toml", "json", "dev"],
  description:
    "TOML to JSON and JSON to TOML, offline. mode=toml (default) parses a TOML document (pyproject.toml, Cargo.toml, wrangler.toml) into JSON: tables, dotted keys, arrays of tables, inline tables, strings, ints, floats, booleans; dates as strings. mode=json converts a JSON object to clean TOML with escaped strings. Hand-editing config is how agents break builds. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-toml-json-preview.",
  params: {
    mode: { description: "toml (default) or json", example: "toml" },
    input: { description: "The TOML document or JSON object", example: "[tool]\nname = \"demo\"" },
  },
  required: ["input"],
  exampleQuery: { mode: "toml", input: "[tool]%0Aname = %22demo%22" },
  outputSchema: {
    type: "object",
    properties: { json: { type: "object" }, toml: { type: "string" }, "mode": { "type": "string" }, "warnings": { "type": "array" } },
    required: [],
  },
  outputExample: {
      "mode": "toml",
      "json": {
        "tool": {}
      },
      "warnings": []
    },
  validate(q) {
    const mode = String(q?.mode || "toml").toLowerCase();
    const input = String(q?.input || "");
    if (!input.trim()) return { ok: false, error: "missing_input" };
    if (input.length > 30000) return { ok: false, error: "too_long" };
    if (!["toml", "json"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "toml or json" };
    return { ok: true, value: { mode, input } };
  },
  async run(v) {
    const warnings = [];
    if (v.mode === "toml") {
      try {
        const parsed = parseToml(v.input);
        return { ok: true, result: { mode: "toml", json: parsed, warnings } };
      } catch (e) {
        return { ok: true, result: { mode: "toml", error: "toml_parse_failed", hint: String(e.message || e), warnings } };
      }
    }
    try {
      const obj = JSON.parse(v.input);
      if (obj === null || Array.isArray(obj)) return { ok: true, result: { mode: "json", error: "need_object", hint: "top level must be a JSON object", warnings } };
      return { ok: true, result: { mode: "json", toml: toToml(obj), warnings } };
    } catch (e) {
      return { ok: true, result: { mode: "json", error: "json_parse_failed", hint: String(e.message || e).slice(0, 200), warnings } };
    }
  },
};
