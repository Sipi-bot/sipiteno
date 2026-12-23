// x402-json-flatten: flatten nested JSON to dot-keys, or rebuild it back.
// Agents store API responses in flat stores (spreadsheets, search docs,
// Airtable, vector metadata) and keep hand-rolling flatten/unflatten with
// wrong array indexes or lost nulls. Send json= plus mode=flatten (default)
// or mode=unflatten, optional delimiter= (default "."). Arrays become
// numeric keys (a.0.b). Nulls and empty strings are preserved; values are
// never stringified or coerced. Explicit error on unflatten when two keys
// collide (a.b and a as a scalar).
// Deterministic, no external calls. Charged immediately. $0.002 USDC on Base.
// Preview at /api/x402/x402-json-flatten-preview.

function flatten(obj, prefix, delim, out) {
  if (Array.isArray(obj)) {
    if (obj.length === 0) { out[prefix === "" ? "0" : prefix] = []; return; }
    obj.forEach((v, i) => flatten(v, prefix === "" ? String(i) : prefix + delim + i, delim, out));
    return;
  }
  if (obj !== null && typeof obj === "object") {
    const keys = Object.keys(obj);
    if (keys.length === 0) { out[prefix] = {}; return; }
    for (const k of keys) flatten(obj[k], prefix === "" ? k : prefix + delim + k, delim, out);
    return;
  }
  out[prefix] = obj;
}

function unflatten(flat, delim) {
  const root = {};
  // insert in sorted key order so parents are created before children collide
  const keys = Object.keys(flat).sort((a, b) => a.split(delim).length - b.split(delim).length || (a < b ? -1 : 1));
  for (const key of keys) {
    const parts = key.split(delim);
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      const nextIsIndex = /^\d+$/.test(parts[i + 1]);
      if (cur[p] === undefined) cur[p] = nextIsIndex ? [] : {};
      else if (typeof cur[p] !== "object" || cur[p] === null) throw new Error("unflatten_collision_at_" + parts.slice(0, i + 1).join(delim));
      cur = cur[p];
    }
    const last = parts[parts.length - 1];
    if (typeof cur === "object" && cur !== null && cur[last] !== undefined) throw new Error("unflatten_collision_at_" + key);
    cur[last] = flat[key];
  }
  return root;
}

export const jsonFlattenTool = {
  slug: "x402-json-flatten",
  path: "/api/x402/x402-json-flatten",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 JSON Flatten",
  tags: ["json", "flatten", "spreadsheet", "dev", "agents"],
  description:
    "Flatten nested JSON to dot-keys or rebuild it back, offline. Send json= (string) with mode=flatten (default) or unflatten, optional delimiter= (default '.'). Arrays become numeric keys (a.0.b); nulls, empty objects and empty arrays are preserved as explicit values; nothing is stringified. Collision errors on ambiguous unflatten keys instead of silent data loss. For spreadsheets and flat stores. $0.002 USDC on Base. Preview at /api/x402/x402-json-flatten-preview.",
  params: {
    json: { description: "JSON string (object for flatten, flat object for unflatten)", example: '{"a":{"b":[1,{"c":2}]}}' },
    mode: { description: "flatten (default) or unflatten", example: "flatten" },
    delimiter: { description: "Key delimiter, default '.'", example: "." },
  },
  required: ["json"],
  exampleQuery: { json: '{"a":{"b":[1,{"c":2}]}}' },
  outputSchema: {
    type: "object",
    properties: {
      result: { type: "object" },
      key_count: { type: "number" },
      mode: { type: "string" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["result", "key_count", "mode"],
  },
  outputExample: { result: { "a.b.0": 1, "a.b.1.c": 2 }, key_count: 2, mode: "flatten" },
  validate(q) {
    const raw = String(q?.json || "");
    if (!raw.trim()) return { ok: false, error: "missing_json", hint: "send json=<string>" };
    let obj;
    try { obj = JSON.parse(raw); } catch (e) { return { ok: false, error: "invalid_json", hint: String(e && e.message).slice(0, 80) }; }
    if (obj === null || typeof obj !== "object") return { ok: false, error: "not_an_object", hint: "pass a JSON object or array" };
    const mode = q?.mode === "unflatten" ? "unflatten" : "flatten";
    if (mode === "unflatten" && Array.isArray(obj)) return { ok: false, error: "unflatten_needs_object", hint: "unflatten takes a flat object, not an array" };
    const delim = String(q?.delimiter || ".");
    if (!delim || delim.length > 4) return { ok: false, error: "invalid_delimiter", hint: "1-4 chars" };
    return { ok: true, value: { obj, mode, delim } };
  },
  async run(v) {
    try {
      if (v.mode === "unflatten") {
        const result = unflatten(v.obj, v.delim);
        return { ok: true, result: { result, key_count: Object.keys(v.obj).length, mode: v.mode } };
      }
      const out = {};
      flatten(v.obj, "", v.delim, out);
      return { ok: true, result: { result: out, key_count: Object.keys(out).length, mode: v.mode } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      return {
        ok: true,
        result: {
          result: null,
          key_count: 0,
          mode: v.mode,
          error: msg.startsWith("unflatten_collision") ? msg : "unflatten_collision",
          hint: "two flat keys claim the same parent (e.g. a.b and a) - rename one",
        },
      };
    }
  },
};
