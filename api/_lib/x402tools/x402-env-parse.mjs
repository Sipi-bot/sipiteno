// x402-env-parse: .env file text to JSON and back, offline.
// Agents read deployment configs and dotfiles. Send env= with mode=json
// (default) to parse .env text: KEY=VALUE pairs, optional "export "
// prefix, single or double quotes stripped from values, # comments and
// blank lines skipped, inline comments after a space kept out.
// expand=true interpolates ${VAR} references from keys parsed earlier.
// mode=env with json= converts an object back to .env text (values
// containing spaces get double quotes). Returns the converted value
// plus the key count. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-env-parse-preview.

export const envParseTool = {
  slug: "x402-env-parse",
  path: "/api/x402/x402-env-parse",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Env Parse",
  tags: ["data", "dev"],
  description:
    ".env file text to JSON and back, offline. env= with mode=json (default) parses .env text: KEY=VALUE pairs, quotes stripped, comments and blank lines skipped. expand=true interpolates ${VAR} references from keys parsed earlier. mode=env with json= converts an object back to .env text (values with spaces get quotes). Returns the converted value plus the key count. For deployment configs and dotfiles. $0.002 USDC on Base. Preview at /api/x402/x402-env-parse-preview.",
  params: {
    env: { description: ".env text to parse (mode=json)", example: "PORT=8080\nHOST=localhost" },
    json: { description: "JSON object to render (mode=env)", example: '{"PORT":"8080"}' },
    mode: { description: "json (default) or env", example: "json" },
    expand: { description: "true to interpolate ${VAR} references", example: "false" },
  },
  required: [],
  exampleQuery: { env: "PORT=8080\nHOST=localhost", mode: "json" },
  outputSchema: { type: "object", properties: { text: { type: "object" }, keys: { type: "number" } }, required: ["text", "keys"] },
  outputExample: {
      "text": {
        "PORT": "8080",
        "HOST": "localhost"
      },
      "keys": 2
    },
  validate(q) {
    const mode = String(q?.mode || "json").toLowerCase();
    if (!["json", "env"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "json or env" };
    const expand = String(q?.expand || "").toLowerCase() === "true";
    if (mode === "json") {
      const env = String(q?.env ?? "");
      if (!env.trim()) return { ok: false, error: "missing_env" };
      if (env.length > 100000) return { ok: false, error: "too_long" };
      return { ok: true, value: { mode, env, expand } };
    }
    const json = String(q?.json ?? "");
    if (!json.trim()) return { ok: false, error: "missing_json" };
    let obj;
    try { obj = JSON.parse(json); } catch { return { ok: false, error: "invalid_json" }; }
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, error: "invalid_json", hint: "object required" };
    return { ok: true, value: { mode, obj, expand } };
  },
  async run(v) {
    if (v.mode === "json") {
      const obj = {};
      let keys = 0;
      for (const raw of v.env.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const body = line.replace(/^export\s+/i, "");
        const m = body.match(/^([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
        if (!m) continue;
        let val = m[2].trim();
        if ((val.startsWith('"') && val.endsWith('"') && val.length >= 2) || (val.startsWith("'") && val.endsWith("'") && val.length >= 2)) {
          val = val.slice(1, -1);
        } else {
          const hash = val.indexOf(" #");
          if (hash !== -1) val = val.slice(0, hash).trim();
        }
        obj[m[1]] = val;
        keys++;
      }
      if (v.expand) {
        for (const k of Object.keys(obj)) {
          obj[k] = String(obj[k]).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (full, ref) => (obj[ref] !== undefined ? obj[ref] : full));
        }
      }
      return { ok: true, result: { text: obj, keys } };
    }
    const lines = [];
    let keys = 0;
    for (const [k, val] of Object.entries(v.obj)) {
      let s = String(val);
      if (/\s/.test(s)) s = `"${s.replace(/"/g, '\\"')}"`;
      lines.push(`${k}=${s}`);
      keys++;
    }
    return { ok: true, result: { text: lines.join("\n"), keys } };
  },
};
