import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const expected = "https://buy.stripe.com/5kQ9ASeNlg3S7kq5rO0x21L";
const built = process.argv.includes("--dist");

const audit = read(built ? "dist/audit/index.html" : "public/audit/index.html");
const card = audit.match(/<div class="card"><h2>Fix Pack \$29, credited in full<\/h2>([\s\S]*?)<\/div>/);
assert.ok(card, "/audit lists the Fix Pack $29");
const auditLinks = [...card[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
assert.equal(auditLinks.length, 1, "/audit Fix Pack has one checkout link");
assert.equal(auditLinks[0][1].match(/\shref="([^"]*)"/)?.[1], expected);
assert.equal(auditLinks[0][2], "Buy Fix Pack $29");

function check(file, expectedSprintHref) {
  const source = read(file).replace(/<!--[\s\S]*?-->/g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  const section = source.match(/<h2\b[^>]*>Find why agents do not pay you<\/h2>\s*<p\b[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(section, file + ": homepage seller paragraph exists");
  const paragraph = section[1];
  assert.equal(paragraph.split("Fix Pack $29").length - 1, 1, file + ": one Fix Pack $29 mention");

  // Record the anchor stack around every occurrence.
  const stack = [];
  const wrappers = [];
  const tokens = paragraph.match(/<\/?a\b[^>]*>|[^<]+|<[^>]*>/gi) || [];
  for (const token of tokens) {
    if (/^<a\b/i.test(token)) stack.push(token);
    else if (/^<\/a\b/i.test(token)) stack.pop();
    else if (!token.startsWith("<") && token.includes("Fix Pack $29")) wrappers.push([...stack]);
  }
  assert.equal(wrappers.length, 1, file + ': "Fix Pack $29" must be inside an anchor');
  assert.equal(wrappers[0].length, 1, file + ': "Fix Pack $29" must be inside exactly one anchor');
  assert.equal(wrappers[0][0].match(/\shref="([^"]*)"/)?.[1], expected, file + ": Fix Pack checkout href");

  if (expectedSprintHref) {
    assert.ok(source.includes('<a href="' + expectedSprintHref + '">Seller Fix Sprint $149</a>'), file + ": Seller Fix Sprint remains linked");
  }
}

if (built) {
  check("dist/index.html", "https://sipiteno.com/audit");
} else {
  check("scripts/prerender.mjs", "https://sipiteno.com/audit");
  check("src/pages/AgentHome.tsx");
  // JSX drops whitespace between lines; verify the text visitors actually see.
  const reactParagraph = read("src/pages/AgentHome.tsx").match(/<h2\b[^>]*>Find why agents do not pay you<\/h2>\s*(<p\b[\s\S]*?<\/p>)/);
  assert.ok(reactParagraph);
  const compiled = ts.transpileModule("const paragraph = (" + reactParagraph[1] + ");", {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const rendered = renderToStaticMarkup(new Function("React", compiled + "\nreturn paragraph;")(React));
  const visible = rendered.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  assert.ok(visible.includes("your top 3 leaks. Fix Pack $29, then Seller Fix Sprint $149 credited toward the Organic Payer Audit within 14 days. Organic Payer Audit $750"), "React homepage keeps the spacing around Fix Pack $29: " + visible);

  const button = read("src/pages/AgentHome.tsx");
  assert.ok(button.includes('<a href="https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c">Seller Fix Sprint $149</a>'));
}
console.log("Homepage Fix Pack link (" + (built ? "dist" : "source") + "): all checks passed");
