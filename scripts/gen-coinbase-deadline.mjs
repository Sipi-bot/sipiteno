#!/usr/bin/env node
// Generate the JavaScript-independent post-deadline Coinbase page from the
// fully built page. middleware.js selects it using the server clock.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEADLINE = Date.parse("2027-01-15T17:00:00Z");

export function renderAfterDeadline(input) {
  if (/<body\b[^>]*\sdata-deadline-expired(?:\s|=|>)/.test(input)) return input;
  let html = input;
  const before = html;

  const div = html.match(/<div data-before-deadline>[\s\S]*?<\/div>/);
  if (!div || /<div\b/.test(div[0].slice(4))) {
    throw new Error("Coinbase deadline page: unexpected withdrawal section");
  }
  html = html.replace(div[0], "");
  html = html.replace(/<span data-before-deadline>[\s\S]*?<\/span>/g, "");
  html = html.replace(/<span data-after-deadline hidden>/g, "<span data-after-deadline>");
  html = html.replace('<div id="deadline-passed" class="cta" hidden>', '<div id="deadline-passed" class="cta">');

  html = html.replace(/<meta\b[^>]*\sdata-after-content="([^"]*)"[^>]*>/g, (tag, value) =>
    tag
      .replace(/ data-after-content="[^"]*"/, "")
      .replace(/ content="[^"]*"/, () => ` content="${value}"`)
  );

  const schemas = [...html.matchAll(/<script type="application\/json" data-after-schema="([^"]+)">([\s\S]*?)<\/script>\n?/g)];
  if (schemas.length !== 2) throw new Error("Coinbase deadline page: expected two post-deadline schemas");
  for (const [whole, id, data] of schemas) {
    JSON.parse(data);
    const marker = `<script type="application/ld+json" id="${id}">`;
    const start = html.indexOf(marker);
    if (start < 0) throw new Error(`Coinbase deadline page: missing ${id}`);
    const end = html.indexOf("</script>", start + marker.length);
    html = html.slice(0, start + marker.length) + data + html.slice(end);
    html = html.replace(whole, "");
  }

  if (!html.includes("<body>")) throw new Error("Coinbase deadline page: missing body");
  html = html.replace("<body>", "<body data-deadline-expired>");
  if (/<(?:div|span) data-before-deadline/.test(html) || /<meta[^>]+data-after-content/.test(html) || html === before) {
    throw new Error("Coinbase deadline page: incomplete post-deadline rendering");
  }
  return html;
}

export function generate(dir = "dist", now = Date.now()) {
  const folder = path.join(dir, "deadline", "coinbase-agentic-wallet-jan-15-2027");
  const currentPath = path.join(folder, "index.html");
  const afterPath = path.join(folder, "after.html");
  const current = fs.readFileSync(currentPath, "utf8");
  const after = renderAfterDeadline(current);
  fs.writeFileSync(afterPath, after);
  if (now >= DEADLINE) fs.writeFileSync(currentPath, after);
  return { currentPath, afterPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = generate(process.argv[2] || "dist");
  console.log(`coinbase deadline: wrote ${result.afterPath}`);
}
