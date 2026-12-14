// x402-plist-json: Apple property list (XML plist) to JSON and back, offline.
// Agents read macOS and iOS configs: Info.plist, .mobileconfig, LaunchAgents.
// Send plist= with mode=json (default) to parse plist XML into an object:
// dict -> object, array -> list, integer/real -> numbers, true/false ->
// booleans, date -> ISO string, data -> base64 string. mode=plist with
// json= converts an object back to plist XML text. Returns the converted
// value plus the top-level type. Deterministic, no external calls.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-plist-json-preview.

function nextTag(s, i) {
  const open = s.indexOf("<", i);
  if (open === -1) return null;
  let close;
  if (s.startsWith("<?", open) || s.startsWith("<!", open)) {
    close = s.indexOf(">", open);
    return { tag: null, next: close + 1 };
  }
  close = s.indexOf(">", open);
  if (close === -1) return null;
  const inner = s.slice(open + 1, close).trim();
  const next = close + 1;
  if (inner.startsWith("/")) return { close: inner.slice(1).trim(), next };
  if (inner.endsWith("/")) return { selfclose: inner.slice(0, -1).trim(), next };
  return { open: inner, next };
}

function decodeEntities(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10))).replace(/&amp;/g, "&");
}

function parseNodes(s, i, parent, endTag) {
  while (i < s.length) {
    const t = nextTag(s, i);
    if (!t) break;
    if (t.close !== undefined) {
      if (t.close === endTag) return t.next;
      i = t.next;
      continue;
    }
    if (t.tag === null) { i = t.next; continue; }
    const name = (t.open || t.selfclose || "").split(/[\s>]/)[0];
    if (t.selfclose !== undefined) { i = t.next; continue; }
    const start = t.next;
    if (name === "key" && parent && parent.__isDict) {
      // read raw text until </key>
      const e = s.indexOf("</key>", start);
      const keyName = decodeEntities(s.slice(start, e).trim());
      const t2 = nextTag(s, e + 6);
      if (!t2) { parent[keyName] = ""; i = s.length; continue; }
      if (t2.open !== undefined) {
        const [val, ni] = parseValue(s, t2.next, t2.open.split(/[\s>]/)[0]);
        parent[keyName] = val;
        i = ni;
      } else {
        parent[keyName] = t2.selfclose === "true" ? true : t2.selfclose === "false" ? false : t2.selfclose === "dict" ? {} : t2.selfclose === "array" ? [] : "";
        i = t2.next;
      }
    } else {
      const [val, ni] = parseValue(s, start, name);
      parent.push(val);
      i = ni;
    }
  }
  return i;
}

function parseValue(s, start, name) {
  if (name === "dict") {
    const obj = {};
    obj.__isDict = true;
    const end = parseNodes(s, start, obj, "dict");
    delete obj.__isDict;
    return [obj, end];
  }
  if (name === "array") {
    const arr = [];
    arr.__isArray = true;
    const end = parseNodes(s, start, arr, "array");
    return [arr, end];
  }
  const e = s.indexOf("</" + name + ">", start);
  const raw = e === -1 ? "" : decodeEntities(s.slice(start, e).trim());
  const end = e === -1 ? s.length : e + name.length + 3;
  if (name === "integer") return [parseInt(raw, 10) || 0, end];
  if (name === "real") return [parseFloat(raw) || 0, end];
  if (name === "true") return [true, start];
  if (name === "false") return [false, start];
  return [raw, end];
}

function plistValue(v, indent) {
  const pad = "    ".repeat(indent);
  const padIn = "    ".repeat(indent + 1);
  if (v === true) return `${pad}<true/>`;
  if (v === false) return `${pad}<false/>`;
  if (v === null) return `${pad}<string></string>`;
  if (typeof v === "number") return Number.isInteger(v) ? `${pad}<integer>${v}</integer>` : `${pad}<real>${v}</real>`;
  if (Array.isArray(v)) {
    if (v.length === 0) return `${pad}<array/>`;
    return `${pad}<array>\n${v.map((x) => plistValue(x, indent + 1)).join("\n")}\n${pad}</array>`;
  }
  if (typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length === 0) return `${pad}<dict/>`;
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inner = keys.map((k) => `${padIn}<key>${esc(k)}</key>\n${plistValue(v[k], indent + 1)}`).join("\n");
    return `${pad}<dict>\n${inner}\n${pad}</dict>`;
  }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `${pad}<string>${esc(v)}</string>`;
}

export const plistJsonTool = {
  slug: "x402-plist-json",
  path: "/api/x402/x402-plist-json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Plist JSON",
  tags: ["data", "dev"],
  description:
    "Apple property list (XML plist) to JSON and back, offline. plist= with mode=json (default) parses plist XML: dict becomes an object, array a list, integer/real numbers, true/false booleans, date an ISO string, data its base64 string. mode=plist with json= converts an object back to plist XML. Works on Info.plist and .mobileconfig text. Returns the converted value plus the top-level type. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-plist-json-preview.",
  params: {
    plist: { description: "Plist XML text to parse (mode=json)", example: "<plist><dict><key>id</key><integer>7</integer></dict></plist>" },
    json: { description: "JSON object to render (mode=plist)", example: '{"id":7}' },
    mode: { description: "json (default) or plist", example: "json" },
  },
  required: [],
  exampleQuery: { plist: "<plist><dict><key>id</key><integer>7</integer></dict></plist>", mode: "json" },
  outputSchema: { type: "object", properties: { text: { type: "object" }, type: { type: "string" } }, required: ["text", "type"] },
  outputExample: {
      "text": {
        "id": 7
      },
      "type": "dict"
    },
  validate(q) {
    const mode = String(q?.mode || "json").toLowerCase();
    if (!["json", "plist"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "json or plist" };
    if (mode === "json") {
      const plist = String(q?.plist ?? "");
      if (!plist.trim()) return { ok: false, error: "missing_plist" };
      if (plist.length > 200000) return { ok: false, error: "too_long" };
      if (!/<plist/i.test(plist)) return { ok: false, error: "invalid_plist", hint: "XML plist required" };
      return { ok: true, value: { mode, plist } };
    }
    const json = String(q?.json ?? "");
    if (!json.trim()) return { ok: false, error: "missing_json" };
    let obj;
    try { obj = JSON.parse(json); } catch { return { ok: false, error: "invalid_json" }; }
    return { ok: true, value: { mode, obj } };
  },
  async run(v) {
    if (v.mode === "json") {
      const t = nextTag(v.plist, v.plist.search(/<plist/i));
      if (!t || t.open === undefined) return { ok: false, error: "invalid_plist" };
      const t2 = nextTag(v.plist, t.next);
      if (!t2 || t2.open === undefined) return { ok: false, error: "invalid_plist", hint: "empty plist" };
      const name = t2.open.split(/[\s>]/)[0];
      const [val] = parseValue(v.plist, t2.next, name);
      return { ok: true, result: { text: val, type: name } };
    }
    const body = plistValue(v.obj, 0);
    const text = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${body}\n</plist>`;
    return { ok: true, result: { text, type: Array.isArray(v.obj) ? "array" : typeof v.obj === "object" ? "dict" : "scalar" } };
  },
};
