// x402-yaml-json: convert YAML to JSON, offline and deterministic.
// Agents receive YAML configs, CI workflows, compose files and k8s manifests
// and keep mis-parsing indentation by hand. Send yaml= (string) to get the
// JSON object back. Supports the common subset: nested maps (indentation),
// "- " lists (scalar, flow and map items), scalars (ints, floats, bools,
// null, quoted strings), inline flow [a, b] and {k: v}, # comments. Explicit
// error on unsupported syntax (anchors, aliases, multi-line | > blocks) -
// never a silent wrong parse.
// Deterministic, no external calls. Charged immediately. $0.002 USDC on Base.
// Preview at /api/x402/x402-yaml-json-preview.

function parseScalar(s) {
  const t = s.trim();
  if (t === "" || t === "~" || t === "null" || t === "Null") return null;
  if (t === "true" || t === "True") return true;
  if (t === "false" || t === "False") return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d*\.\d+$/.test(t)) return parseFloat(t);
  if ((t.startsWith('"') && t.endsWith('"') && t.length >= 2) || (t.startsWith("'") && t.endsWith("'") && t.length >= 2))
    return t.slice(1, -1);
  return t;
}

function stripComment(line) {
  let out = "";
  let inS = false, inD = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    if (c === "#" && !inS && !inD && (i === 0 || line[i - 1] === " ")) break;
    out += c;
  }
  return out.replace(/\s+$/, "");
}

function splitFlow(s) {
  const parts = [];
  let cur = "", depth = 0, inS = false, inD = false;
  for (const c of s) {
    if (c === "'" && !inD) inS = !inS;
    if (c === '"' && !inS) inD = !inD;
    if ((c === "[" || c === "{") && !inS && !inD) depth++;
    if ((c === "]" || c === "}") && !inS && !inD) depth--;
    if (c === "," && depth === 0 && !inS && !inD) { parts.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function parseFlow(s) {
  const t = s.trim();
  if (/^[&*][\w-]/.test(t)) throw new Error("unsupported_yaml_anchor_or_alias");
  if (t.startsWith("[") && t.endsWith("]")) {
    const inner = t.slice(1, -1).trim();
    return inner ? splitFlow(inner).map(parseScalar) : [];
  }
  if (t.startsWith("{") && t.endsWith("}")) {
    const obj = {};
    const inner = t.slice(1, -1).trim();
    if (!inner) return obj;
    for (const part of splitFlow(inner)) {
      const i = part.indexOf(":");
      if (i < 0) throw new Error("unsupported_flow_map_entry");
      obj[part.slice(0, i).trim().replace(/^["']|["']$/g, "")] = parseScalar(part.slice(i + 1));
    }
    return obj;
  }
  return parseScalar(t);
}

// returns [value, nextIndex]
function parseBlock(lines, i, indent) {
  // find first content line at this indent
  const isListLine = (raw) => raw.trim() === "-" || raw.trim().startsWith("- ");
  let first = null;
  let probe = i;
  while (probe < lines.length) {
    const raw = stripComment(lines[probe]);
    if (raw.trim() === "") { probe++; continue; }
    first = { raw, idx: probe };
    break;
  }
  if (!first) return [null, lines.length];
  const lead = first.raw.match(/^\s*/)[0].length;
  if (lead < indent) return [null, i]; // caller mis-estimate; empty block
  if (lead > indent) throw new Error("unsupported_yaml_indent_at_line_" + (probe + 1));

  if (isListLine(first.raw)) {
    const list = [];
    let j = probe;
    while (j < lines.length) {
      const raw = stripComment(lines[j]);
      if (raw.trim() === "") { j++; continue; }
      const l = raw.match(/^\s*/)[0].length;
      if (l < indent) break;
      if (l > indent) throw new Error("unsupported_yaml_indent_at_line_" + (j + 1));
      const body = raw.trim();
      if (!(body === "-" || body.startsWith("- "))) break;
      const item = body === "-" ? "" : body.slice(2).trim();
      if (item === "") {
        const [val, next] = parseBlock(lines, j + 1, indent + 2);
        list.push(val);
        j = next;
        continue;
      }
      if (/^[[{]/.test(item) || !item.includes(":")) {
        list.push(parseFlow(item));
        j++;
        continue;
      }
      // "- k: v" map item: parse the item + its continuation lines as a map
      // at indent + 2 by rewriting the dash into spaces on a virtual line.
      const virtual = raw.replace(/-\s/, "  ");
      const itemLines = lines.slice(0, j).concat([virtual], lines.slice(j + 1));
      const [val, next] = parseBlock(itemLines, j, indent + 2);
      list.push(val);
      j = next - (next > j ? 0 : 0);
      // parseBlock consumed virtual + continuation lines; indices align because
      // we only modified line j itself.
      continue;
    }
    return [list, j];
  }

  const map = {};
  let j = probe;
  while (j < lines.length) {
    const raw = stripComment(lines[j]);
    if (raw.trim() === "") { j++; continue; }
    const l = raw.match(/^\s*/)[0].length;
    if (l < indent) break;
    if (l > indent) throw new Error("unsupported_yaml_indent_at_line_" + (j + 1));
    const body = raw.trim();
    if (body === "-" || body.startsWith("- ")) break;
    const m = body.match(/^([^:]+):\s*(.*)$/);
    if (!m) throw new Error("unsupported_yaml_syntax_at_line_" + (j + 1));
    const key = m[1].trim().replace(/^["']|["']$/g, "");
    const val = m[2].trim();
    if (/^[|>][-+]?(\s|\d|$)/.test(val)) throw new Error("unsupported_yaml_multiline_block_at_line_" + (j + 1));
    if (val === "") {
      const [sub, next] = parseBlock(lines, j + 1, indent + 2);
      map[key] = sub;
      j = next;
      continue;
    }
    map[key] = parseFlow(val);
    j++;
  }
  return [map, j];
}

export const yamlJsonTool = {
  slug: "x402-yaml-json",
  path: "/api/x402/x402-yaml-json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 YAML to JSON",
  tags: ["yaml", "json", "config", "dev", "agents"],
  description:
    "Convert YAML to JSON, offline. Send yaml= (string) - nested maps by indentation, '- ' lists (scalar, flow and map items), ints/floats/bools/null, quoted strings, inline [a, b] / {k: v} flow, # comments. Explicit unsupported-syntax errors for anchors and multi-line blocks, never a silent wrong parse. For CI workflows, compose files and k8s manifests. $0.002 USDC on Base. Preview at /api/x402/x402-yaml-json-preview.",
  params: {
    yaml: { description: "YAML string to convert (URL-encoded newlines)", example: "a: 1" },
  },
  required: ["yaml"],
  exampleQuery: { yaml: "name: ci\nsteps:\n  - run: build\n  - run: test" },
  outputSchema: {
    type: "object",
    properties: {
      json: { type: "object" },
      top_level_keys: { type: "number" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["json", "top_level_keys"],
  },
  outputExample: {
    json: { name: "ci", steps: [{ run: "build" }, { run: "test" }] },
    top_level_keys: 2,
  },
  validate(q) {
    const y = String(q?.yaml || "");
    if (!y.trim()) return { ok: false, error: "missing_yaml", hint: "send yaml=<string>" };
    if (y.length > 100000) return { ok: false, error: "yaml_too_long", hint: "max 100000 chars" };
    return { ok: true, value: { yaml: y } };
  },
  async run(v) {
    try {
      const lines = v.yaml.replace(/\r\n/g, "\n").split("\n");
      const [parsed] = parseBlock(lines, 0, 0);
      if (parsed === null || parsed === undefined) throw new Error("empty_yaml");
      return { ok: true, result: { json: parsed, top_level_keys: Array.isArray(parsed) ? parsed.length : Object.keys(parsed).length } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      return {
        ok: true,
        result: {
          json: null,
          top_level_keys: 0,
          error: msg.startsWith("unsupported") || msg === "empty_yaml" ? msg : "unsupported_yaml",
          hint: "supported subset: indented maps, '- ' lists, scalars, quoted strings, inline [a, b] / {k: v}, comments; anchors, aliases and multi-line blocks (| >) are not supported",
        },
      };
    }
  },
};
