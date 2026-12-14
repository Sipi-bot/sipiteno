// x402-url-parse: break a URL into components and rebuild with changes.
// Agents patch URLs with regex and silently break query strings. Send
// url= and get protocol, host, port, path, query as an object, hash and
// a normalized rebuild. Pass overrides to modify in one call: set_host=,
// set_path=, set_param=key=value (repeatable &-joined) or del_param=,
// set_hash=, set_scheme= and get the corrected URL back with the query
// properly re-encoded. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-url-parse-preview.

export const urlParseTool = {
  slug: "x402-url-parse",
  path: "/api/x402/x402-url-parse",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 URL Parse",
  tags: ["url", "dev", "web"],
  description:
    "Break a URL into components and rebuild with changes. Send url= and get protocol, host, port, path, query as an object, hash and a normalized rebuild. Modify in the same call: set_host=, set_path=, set_hash=, set_scheme=, set_param=key=value (&-joined, re-encoded) or del_param=key and get the corrected URL back with the query properly re-encoded. Stops regex URL surgery. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-url-parse-preview.",
  params: {
    url: { description: "The URL to parse", example: "https://example.com:8443/a/b?x=1&x=2&y=3#top" },
    set_host: { description: "Replace the host", example: "api.example.com" },
    set_path: { description: "Replace the path", example: "/v2/items" },
    set_param: { description: "key=value pairs to set, &-joined", example: "page=2" },
    del_param: { description: "Keys to delete, &-joined", example: "y" },
    set_hash: { description: "Replace the hash (without #)", example: "section-2" },
    set_scheme: { description: "Replace the scheme", example: "http" },
  },
  required: ["url"],
  exampleQuery: { url: "https://example.com:8443/a/b?x=1&x=2&y=3#top" },
  outputSchema: {
    type: "object",
    properties: { scheme: { type: "string" }, host: { type: "string" }, query: { type: "object" }, url: { type: "string" }, "port": { "type": "string" }, "path": { "type": "string" }, "hash": { "type": "string" }, "changed": { "type": "boolean" } },
    required: ["scheme", "host", "path", "query", "url"],
  },
  outputExample: {
      "scheme": "https",
      "host": "example.com",
      "port": "8443",
      "path": "/a/b",
      "query": {
        "x": [
          "1",
          "2"
        ],
        "y": "3"
      },
      "hash": "top",
      "url": "https://example.com:8443/a/b?x=1&x=2&y=3#top",
      "changed": false
    },
  validate(q) {
    const url = String(q?.url ?? "").trim();
    if (!url) return { ok: false, error: "missing_url" };
    if (url.length > 3000) return { ok: false, error: "too_long" };
    const grab = (k) => (q?.[k] !== undefined ? String(q[k]) : undefined);
    return { ok: true, value: { url, set_scheme: grab("set_scheme"), set_host: grab("set_host"), set_path: grab("set_path"), set_param: grab("set_param"), del_param: grab("del_param"), set_hash: grab("set_hash") } };
  },
  async run(v) {
    const q = v;
    let u;
    try {
      u = new URL(q.url);
    } catch {
      try { u = new URL("https://" + q.url.replace(/^\/+/, "")); } catch { return { ok: false, error: "invalid_url", hint: "absolute URL or bare host/path" }; }
    }
    const build = (u2) => u2.toString();
    const out = {
      scheme: u.protocol.replace(/:$/, ""),
      host: u.hostname,
      port: u.port || null,
      path: u.pathname,
      query: Object.fromEntries([...u.searchParams.entries()].map(([k, val]) => [k, [...u.searchParams.getAll(k)].length > 1 ? [...u.searchParams.getAll(k)] : val])),
      hash: u.hash ? u.hash.slice(1) : null,
      url: build(u),
    };
    let changed = false;
    for (const key of ["set_scheme", "set_host", "set_path"]) {
      const val = q[key];
      if (val !== undefined && String(val).trim() !== "") {
        if (key === "set_scheme") u.protocol = String(val).replace(/:$/, "") + ":";
        if (key === "set_host") u.hostname = String(val);
        if (key === "set_path") u.pathname = String(val).startsWith("/") ? String(val) : "/" + val;
        changed = true;
      }
    }
    for (const kv of String(q.set_param || "").split("&").filter(Boolean)) {
      const i = kv.indexOf("=");
      if (i > 0) { u.searchParams.set(kv.slice(0, i), kv.slice(i + 1)); changed = true; }
    }
    for (const k of String(q.del_param || "").split("&").filter(Boolean)) { u.searchParams.delete(k); changed = true; }
    if (q.set_hash !== undefined && String(q.set_hash).trim() !== "") { u.hash = String(q.set_hash); changed = true; }
    if (changed) out.url = build(u);
    return { ok: true, result: { ...out, changed } };
  },
};
