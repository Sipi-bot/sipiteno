// Run: node tests-x402/test-openai-apps-challenge-routing.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const challenge = "/.well-known/openai-apps-challenge";
const escape = (s) => s.replace(/[.*+?^$|()[\]\\]/g, "\\$&");

// Compile the path syntax used by this project's vercel.json rewrites.
function compile(source) {
  let regex = "";
  const names = [];
  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === ":") {
      const m = /^:([A-Za-z_][A-Za-z0-9_]*)/.exec(source.slice(i));
      assert.ok(m, "parameter in " + source);
      i += m[0].length;
      let pattern = "[^/]+";
      if (source[i] === "(") {
        const end = closing(source, i);
        pattern = source.slice(i + 1, end);
        i = end + 1;
      }
      if (source[i] === "*" || source[i] === "+") {
        pattern = source[i] === "*" ? ".*" : ".+";
        if (source[i] === "*" && regex.endsWith("/")) {
          regex = regex.slice(0, -1) + "/?";
        }
        i++;
      }
      names.push(m[1]);
      regex += "(?<" + m[1] + ">" + pattern + ")";
    } else if (c === "(") {
      const end = closing(source, i);
      const index = names.filter((n) => /^\d+$/.test(n)).length + 1;
      names.push(String(index));
      regex += "(" + source.slice(i + 1, end) + ")";
      i = end + 1;
    } else {
      regex += escape(c);
      i++;
    }
  }
  return { regex: new RegExp("^" + regex + "$", "i"), names };
}

function closing(s, start) {
  let depth = 0;
  let inClass = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { i++; continue; }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (!inClass && c === "(") depth++;
    else if (!inClass && c === ")" && --depth === 0) return i;
  }
  throw new Error("Unclosed group in " + s);
}

function destination(template, compiled, match) {
  return template
    .replace(/\$(\d+)/g, (_, n) => {
      const index = compiled.names.indexOf(n);
      return index < 0 ? "" : (match[index + 1] ?? "");
    })
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)(\*)?/g, (all, name) =>
      match.groups && Object.hasOwn(match.groups, name) ? (match.groups[name] ?? "") : all);
}

const isFile = (p) => {
  try { return fs.statSync(p).isFile(); } catch { return false; }
};

function exists(destinationPath) {
  const p = destinationPath.split("?")[0];
  if (isFile(path.join(root, "public", p))) return true;
  if (p === "/index.html") return isFile(path.join(root, "index.html"));
  if (p.startsWith("/api/")) {
    return [".mjs", ".js", ".ts"].some((ext) => isFile(path.join(root, p + ext)));
  }
  return false;
}

const compiledRules = config.rewrites.map((rule) => ({ rule, compiled: compile(rule.source) }));

function resolve(urlPath, host = "sipiteno.com") {
  const trace = [];
  // Vercel checks the filesystem before evaluating vercel.json rewrites.
  if (isFile(path.join(root, "public", urlPath))) return { destination: urlPath, kind: "static", trace };

  let current = urlPath;
  for (const { rule, compiled } of compiledRules) {
    if (rule.has?.some((h) => h.type === "host" ? h.value !== host : true)) continue;
    if (rule.missing?.some((h) => h.type === "host" ? h.value === host : false)) continue;
    const match = compiled.regex.exec(current);
    if (!match) continue;
    const dest = destination(rule.destination, compiled, match);
    trace.push({ from: current, source: rule.source, destination: dest });
    if (exists(dest)) {
      return { destination: dest, kind: dest.startsWith("/api/") ? "function" : "static", trace };
    }
    // A missing destination on the final SPA fallback falls through to the 404 page.
    // Earlier misses continue routing with the rewritten pathname, as Vercel does.
    current = dest.split("?")[0];
  }
  return { destination: "/404", kind: "not-found", trace };
}

function response() {
  return {
    code: 0,
    headers: {},
    body: "",
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.code = c; return this; },
    send(b) { this.body = b; return this; },
    end() { return this; },
  };
}

test("/.well-known/openai-apps-challenge maps to the challenge function", async () => {
  const result = resolve(challenge);
  assert.equal(result.destination, "/api/openai-apps-challenge", JSON.stringify(result.trace));
  assert.equal(result.kind, "function");
  assert.equal(fs.existsSync(path.join(root, "public", challenge)), false);

  const { default: handler } = await import(pathToFileURL(path.join(root, result.destination + ".mjs")).href);
  const saved = process.env.OPENAI_APPS_CHALLENGE;
  try {
    delete process.env.OPENAI_APPS_CHALLENGE;
    let res = response();
    handler({ method: "GET", headers: {} }, res);
    assert.equal(res.code, 404);
    assert.equal(res.body, "Not found");
    assert.match(res.headers["content-type"], /^text\/plain/);
    assert.match(res.headers["cache-control"], /no-store/);

    process.env.OPENAI_APPS_CHALLENGE = "test-token-123";
    res = response();
    handler({ method: "GET", headers: {} }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body, "test-token-123");
    assert.match(res.headers["content-type"], /^text\/plain/);

    res = response();
    handler({ method: "POST", headers: {} }, res);
    assert.equal(res.code, 405);
  } finally {
    if (saved === undefined) delete process.env.OPENAI_APPS_CHALLENGE;
    else process.env.OPENAI_APPS_CHALLENGE = saved;
  }
});

test("existing static .well-known files continue to resolve", () => {
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push("/" + path.relative(path.join(root, "public"), full).split(path.sep).join("/"));
    }
  }
  walk(path.join(root, "public", ".well-known"));
  for (const required of ["mcp.json", "x402", "x402.json", "mcp/server-card.json", "mcp/directory/server-card.json"]) {
    assert.ok(files.includes("/.well-known/" + required), required);
  }
  for (const file of files) {
    assert.deepEqual(
      { destination: resolve(file).destination, kind: resolve(file).kind },
      { destination: file, kind: "static" },
      file,
    );
    // Ensure the new exact route cannot shadow a static file even independently of filesystem precedence.
    for (const rule of config.rewrites.filter((r) => r.destination === "/api/openai-apps-challenge")) {
      assert.equal(compile(rule.source).regex.test(file), false, file);
    }
  }
});

test("existing dynamic .well-known routes and country routes continue to resolve", () => {
  const expected = {
    "/.well-known/sipiteno-receipt-key.json": "/api/receipt-key",
    "/.well-known/openapi.json": "/openapi.json",
    "/.well-known/http-message-signatures-directory": "/api/wba-directory",
    "/api/mcp-x402/.well-known/glama.json": "/glama-claim.json",
  };
  for (const [source, dest] of Object.entries(expected)) {
    assert.equal(resolve(source).destination, dest, source);
  }
  assert.ok(config.rewrites.some((r) =>
    r.source === "/.well-known/x402" &&
    r.destination === "/checks/well-known-x402.json" &&
    r.has?.some((h) => h.type === "host" && h.value === "checks.sipiteno.com")));
  assert.ok(isFile(path.join(root, "public", "checks", "well-known-x402.json")));

  const countryRule = config.rewrites.find((r) => r.source === "/:country/:service");
  assert.equal(countryRule?.destination, "/:country/:service/index.html");

  for (const unknown of ["/.well-known/does-not-exist", challenge + "-extra", challenge + "/extra"]) {
    assert.notEqual(resolve(unknown).destination, "/api/openai-apps-challenge", unknown);
  }
});

test("/docs/mcp serves the directory documentation before the generic country rewrite", () => {
  const result = resolve("/docs/mcp");
  assert.equal(result.destination, "/docs/mcp/index.html", JSON.stringify(result.trace));
  assert.equal(result.kind, "static");
  assert.equal(result.trace.length, 1, JSON.stringify(result.trace));
  assert.equal(result.trace[0].source, "/docs/mcp");

  const exact = config.rewrites.findIndex((r) => r.source === "/docs/mcp");
  const generic = config.rewrites.findIndex((r) => r.source === "/:country/:service");
  assert.ok(exact >= 0 && generic >= 0 && exact < generic);

  for (const redirect of config.redirects || []) {
    const applies = !redirect.has?.some((h) => h.type === "host" ? h.value !== "sipiteno.com" : true);
    if (applies) assert.equal(compile(redirect.source).regex.test("/docs/mcp"), false, JSON.stringify(redirect));
  }

  const html = fs.readFileSync(path.join(root, "public", result.destination), "utf8");
  assert.match(html, /<section id="directory">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/sipiteno.com\/docs\/mcp">/);
  const sitemap = fs.readFileSync(path.join(root, "public", "sitemap.xml"), "utf8");
  assert.equal(sitemap.split("<loc>https://sipiteno.com/docs/mcp</loc>").length - 1, 1);

  const docsRule = config.rewrites[exact];
  for (const other of ["/docs", "/mcp", "/mcp/directory", "/docs/mcp-extra", "/docs/mcp/extra", "/bazaar-indexing-fix"]) {
    assert.equal(compile(docsRule.source).regex.test(other), false, other);
  }
  assert.ok(isFile(path.join(root, "public", "bazaar-indexing-fix", "index.html")));
  assert.notEqual(resolve("/docs/does-not-exist").destination, "/docs/mcp/index.html");
});
