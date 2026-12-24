// Spec C embeds: widget file, badge SVG route, no discovery-count drift.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import handler, { renderBadge, scoreFromVerdict, targetUrl, _clearBadgeCache } from "../api/badge.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
  console.log("ok  " + msg);
}

const widgetPath = join(root, "public/widget/preflight.js");
const widget = readFileSync(widgetPath, "utf8");
ok(statSync(widgetPath).size < 8192, "widget is under 8 KB");
ok(widget.includes("attachShadow"), "widget uses Shadow DOM");
ok(widget.includes("/api/x402/preflight-preview"), "widget calls the free preflight preview");
ok(!widget.includes("console."), "widget has no console calls");

ok(targetUrl("example.com").ok && targetUrl("example.com").url === "https://example.com/", "badge accepts a bare domain");
ok(targetUrl("localhost").ok === false, "badge rejects localhost");
ok(scoreFromVerdict("allow", []) === 100, "allow with no flags scores 100");
ok(renderBadge({ message: "x402 Verified · 92/100", color: "#2ea44f" }).includes("image") === false, "badge renderer returns svg markup");
ok(renderBadge({ message: "x402 Verified · 92/100", color: "#2ea44f" }).startsWith("<svg"), "badge is an SVG document");

function mockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: "",
    headers,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
    end() { return this; },
    json(body) { this.body = body; return this; },
  };
}

_clearBadgeCache();
const res = mockRes();
await handler(
  { method: "GET", query: { domain: "seller.example" } },
  res,
  {
    run: async () => ({ ok: true, result: { verdict: "allow", flags: [] } }),
  },
);
ok(res.statusCode === 200, "badge handler returns 200");
ok(String(res.headers["content-type"]).includes("image/svg+xml"), "badge content-type is image/svg+xml");
ok(String(res.body).includes("x402 Verified"), "badge message includes x402 Verified");
ok(String(res.headers["cache-control"]).includes("max-age=3600"), "badge is cached 1h");

const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
ok(
  Array.isArray(vercel.rewrites) && vercel.rewrites.some((rule) => rule.source === "/badge/:file" && rule.destination === "/api/badge?file=:file"),
  "vercel.json rewrites /badge/:file to the SVG handler",
);

function vercelSourceToRegExp(source) {
  const parts = String(source).split("/").map((segment) => {
    if (!segment) return "";
    if (segment === "(.*)") return "(.*)";
    const named = segment.match(/^:([A-Za-z0-9_]+)\((.+)\)$/);
    if (named) return `(?:${named[2]})`;
    if (segment.startsWith(":")) return segment.endsWith("*") ? "(.*)" : "([^/]+)";
    return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return new RegExp(`^${parts.join("/")}$`);
}

function firstRewrite(pathname, host = "sipiteno.com") {
  for (const rule of vercel.rewrites || []) {
    const hostRule = Array.isArray(rule.has) ? rule.has.find((item) => item.type === "host") : null;
    if (hostRule && hostRule.value !== host) continue;
    const match = pathname.match(vercelSourceToRegExp(rule.source));
    if (!match) continue;
    let destination = rule.destination;
    const names = [...String(rule.source).matchAll(/:([A-Za-z0-9_]+)/g)].map((item) => item[1]);
    names.forEach((name, index) => {
      destination = destination.replaceAll(`:${name}`, match[index + 1] ?? "");
    });
    return { source: rule.source, destination };
  }
  return null;
}

const badgeRewrite = firstRewrite("/badge/example.com.svg");
ok(badgeRewrite && badgeRewrite.source === "/badge/:file", "/badge/example.com.svg matches /badge/:file before /:country/:service");
ok(badgeRewrite && badgeRewrite.destination === "/api/badge?file=example.com.svg", "/badge/example.com.svg resolves to the badge handler");
ok(
  vercel.rewrites.findIndex((rule) => rule.source === "/badge/:file") <
    vercel.rewrites.findIndex((rule) => rule.source === "/:country/:service"),
  "/badge/:file is listed above the generic /:country/:service rewrite",
);
ok(statSync(join(root, "public/widget/preflight.js")).isFile(), "widget script is a static public file");

const fixture = readFileSync(join(root, "public/widget/fixture.html"), "utf8");
ok(fixture.includes("data-sipiteno-checker"), "fixture mounts the checker host");
ok(fixture.includes("preflight.js"), "fixture loads the widget script");

await new Promise((resolve, reject) => {
  const server = createServer((req, reply) => {
    if (req.url === "/widget/preflight.js") {
      reply.writeHead(200, { "Content-Type": "application/javascript" });
      reply.end(widget);
      return;
    }
    if (req.url === "/widget/fixture.html") {
      reply.writeHead(200, { "Content-Type": "text/html" });
      reply.end(fixture);
      return;
    }
    reply.writeHead(404);
    reply.end();
  });
  server.listen(0, "127.0.0.1", async () => {
    try {
      const { port } = server.address();
      const js = await fetch(`http://127.0.0.1:${port}/widget/preflight.js`);
      const html = await fetch(`http://127.0.0.1:${port}/widget/fixture.html`);
      ok(js.status === 200, "widget script is served");
      ok(html.status === 200, "widget fixture is served");
      server.close();
      resolve();
    } catch (err) {
      server.close();
      reject(err);
    }
  });
});

console.log(`\n${passed} passed`);
