import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEADLINE, renderAfterDeadline, generate } from "../scripts/gen-coinbase-deadline.mjs";
import middleware, { config } from "../middleware.js";

const page = "/deadline/coinbase-agentic-wallet-jan-15-2027";
const source = fs.readFileSync(new URL("../public" + page + "/index.html", import.meta.url), "utf8");
const after = renderAfterDeadline(source);

assert.equal(DEADLINE, Date.parse("2027-01-15T12:00:00-05:00"));
assert.ok(source.includes("How to withdraw and switch your agent"));
assert.ok(source.includes('fills your full balance without reserving fees'));
assert.ok(source.includes("particularly on Solana"));
assert.ok(source.includes('<main id="main">'));
assert.ok(!after.includes("How to withdraw and switch your agent"));
assert.ok(!after.includes("Withdrawal fees on the old wallet"));
assert.ok(after.includes('<div id="deadline-passed" class="cta">'));
assert.ok(after.includes("The withdrawal deadline has passed."));
assert.ok(!after.includes("Withdraw by 15 January 2027"));
assert.equal(renderAfterDeadline(after), after);
assert.ok(after.includes('<link rel="canonical" href="https://sipiteno.com' + page + '">'));
assert.ok(after.includes("Sipiteno is not affiliated with Coinbase"));

for (const html of [source, after]) {
  const schemas = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  assert.equal(schemas.length, 2);
  const faq = schemas.find(s => s["@type"] === "FAQPage");
  assert.equal(faq.mainEntity.length, 4);
}
const afterFaq = JSON.parse(after.match(/<script type="application\/ld\+json" id="faq-schema">([\s\S]*?)<\/script>/)[1]);
assert.equal(afterFaq.mainEntity[0].name, "What was the deadline to withdraw from Coinbase Agentic Wallet?");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "coinbase-deadline-"));
try {
  fs.mkdirSync(tmp + page, { recursive: true });
  fs.writeFileSync(tmp + page + "/index.html", source);
  generate(tmp, DEADLINE - 1);
  assert.equal(fs.readFileSync(tmp + page + "/index.html", "utf8"), source);
  assert.equal(fs.readFileSync(tmp + page + "/after.html", "utf8"), after);
  generate(tmp, DEADLINE);
  assert.equal(fs.readFileSync(tmp + page + "/index.html", "utf8"), after);
  generate(tmp, DEADLINE + 1);
  assert.equal(fs.readFileSync(tmp + page + "/after.html", "utf8"), after);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

const realNow = Date.now;
try {
  for (const suffix of ["", "/", "/index", "/index.html"]) {
    assert.ok(config.matcher.includes(page + suffix));
    for (const method of ["GET", "HEAD"]) {
      Date.now = () => DEADLINE - 1;
      let res = await middleware(new Request("https://sipiteno.com" + page + suffix + "?utm_source=test", { method }));
      assert.equal(res.headers.get("x-middleware-next"), "1");
      assert.equal(res.headers.get("cache-control"), "no-store, max-age=0");
      Date.now = () => DEADLINE;
      res = await middleware(new Request("https://sipiteno.com" + page + suffix, { method }));
      assert.equal(res.headers.get("x-middleware-rewrite"), "https://sipiteno.com" + page + "/after.html");
      assert.equal(res.headers.get("vercel-cdn-cache-control"), "no-store");
    }
  }
  assert.ok(!config.matcher.includes(page + "/after.html"));
  const other = await middleware(new Request("https://sipiteno.com/openapi.json"));
  assert.equal(other.headers.get("x-middleware-next"), "1");
} finally {
  Date.now = realNow;
}
console.log("coinbase deadline tests passed");
