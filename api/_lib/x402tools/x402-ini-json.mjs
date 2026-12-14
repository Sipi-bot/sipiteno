// x402-ini-json: INI config to JSON and back, offline.
// Agents read config files and dotfiles. Send ini= with mode=json
// (default) to parse INI text into an object: sections become nested
// objects, key=value pairs with optional whitespace, ; and # comments
// stripped, values stay strings. mode=ini with json= converts an
// object back to INI text: scalars become top-level keys, objects
// become [sections], null/true/false render as bare words. Also
// returns counts (sections, keys). Deterministic, no external calls.
// Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-ini-json-preview.

function stripComment(line) {
  let out = "";
  let inQ = false;
  for (const ch of line) {
    if (ch === '"') inQ = !inQ;
    if ((ch === ";" || ch === "#") && !inQ) break;
    out += ch;
  }
  return out.trim();
}

export const iniJsonTool = {
  slug: "x402-ini-json",
  path: "/api/x402/x402-ini-json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 INI JSON",
  tags: ["data", "dev"],
  description:
    "INI config to JSON and back, offline. ini= with mode=json (default) parses INI text: sections become nested objects, key=value pairs, ; and # comments stripped, values stay strings. mode=ini with json= converts an object back to INI text: scalars become top-level keys, objects become [sections]. Returns the converted text plus section and key counts. For config files and dotfiles. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-ini-json-preview.",
  params: {
    ini: { description: "INI text to parse (mode=json)", example: "[server]\nport=8080" },
    json: { description: "JSON object to render (mode=ini)", example: '{"server":{"port":"8080"}}' },
    mode: { description: "json (default) or ini", example: "json" },
  },
  required: [],
  exampleQuery: { ini: "[server]\nport=8080", mode: "json" },
  outputSchema: { type: "object", properties: { text: { type: "object" }, sections: { type: "number" }, keys: { type: "number" } }, required: ["text", "sections", "keys"] },
  outputExample: {
      "text": {
        "server": {
          "port": "8080"
        }
      },
      "sections": 1,
      "keys": 1
    },
  validate(q) {
    const mode = String(q?.mode || "json").toLowerCase();
    if (!["json", "ini"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "json or ini" };
    if (mode === "json") {
      const ini = String(q?.ini ?? "");
      if (!ini.trim()) return { ok: false, error: "missing_ini" };
      if (ini.length > 100000) return { ok: false, error: "too_long" };
      return { ok: true, value: { mode, ini } };
    }
    const json = String(q?.json ?? "");
    if (!json.trim()) return { ok: false, error: "missing_json" };
    let obj;
    try { obj = JSON.parse(json); } catch { return { ok: false, error: "invalid_json" }; }
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, error: "invalid_json", hint: "object required" };
    return { ok: true, value: { mode, obj } };
  },
  async run(v) {
    if (v.mode === "json") {
      const obj = {};
      let section = null;
      let sections = 0;
      let keys = 0;
      for (const raw of v.ini.split(/\r?\n/)) {
        const line = stripComment(raw);
        if (!line) continue;
        const sec = line.match(/^\[([^\]]+)\]$/);
        if (sec) { section = sec[1].trim(); obj[section] = obj[section] || {}; sections++; continue; }
        const kv = line.match(/^([^=]+?)\s*=\s*(.*)$/);
        if (!kv) continue;
        const key = kv[1].trim();
        const val = kv[2].trim().replace(/^"(.*)"$/, "$1");
        const target = section ? obj[section] : obj;
        target[key] = val;
        keys++;
      }
      return { ok: true, result: { text: obj, sections, keys } };
    }
    const lines = [];
    let sections = 0;
    let keys = 0;
    const scalar = (val) => (val === true || val === false || val === null ? String(val) : String(val));
    for (const [k, val] of Object.entries(v.obj)) {
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        lines.push(`[${k}]`);
        sections++;
        for (const [sk, sv] of Object.entries(val)) {
          if (sv !== null && typeof sv === "object" && !Array.isArray(sv)) continue;
          lines.push(`${sk}=${scalar(sv)}`);
          keys++;
        }
      } else {
        lines.push(`${k}=${scalar(val)}`);
        keys++;
      }
    }
    return { ok: true, result: { text: lines.join("\n"), sections, keys } };
  },
};
