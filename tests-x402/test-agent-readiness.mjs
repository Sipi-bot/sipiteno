import assert from "node:assert/strict";
import { agentReadinessTool as t } from "../api/_lib/x402tools/x402-agent-readiness.mjs";

const ok = (cond, name) => { assert.ok(cond, "FAIL " + name); console.log("PASS", name); };

// slug/path/price house shape
ok(t.slug === "x402-agent-readiness", "slug");
ok(t.path === "/api/x402/x402-agent-readiness", "path");
ok(t.method === "GET", "method");
ok(t.priceAtomic === 3000 && t.priceLabel === "0.003", "price atomic/label");
ok(t.serviceName === "Sipiteno Agent Readiness Audit", "service name");
ok(typeof t.description === "string" && t.description.length <= 500, "description <=500 chars, got " + (t.description?.length || 0));
ok(t.description.startsWith("x402-agent-readiness"), "description opens with slug");

// validate
let w = t.validate({});
ok(!w.ok && w.error === "missing_url", "missing url rejected");
ok(!t.validate({ url: "localhost" }).ok, "dotless hostname rejected");
ok(!t.validate({ url: "http:// a b.com" }).ok, "unparsable url rejected");
w = t.validate({ url: "acme.com" });
ok(w.ok && w.value.url === "https://acme.com", "bare domain normalized to origin");
ok(t.validate({ url: "https://acme.com/x" }).value.url === "https://acme.com", "origin only");

// run: all checks missing -> 0 / F
const res404 = () => Promise.resolve(new Response("not found", { status: 404 }));
let r = await t.run({ url: "https://example.com" }, { fetch: res404 });
ok(r.ok === true, "run ok flag");
ok(r.result.score === 0 && r.result.grade === "F", "all-missing -> 0/F");
ok(r.result.checks.length === 5 && r.result.fixes.length === 5, "five checks, five fixes");
ok(r.result.checks.every((c) => c.present === false), "all present=false");

// run: everything present -> 100 / A
const goodBody = (p) => {
  if (p === "/robots.txt") return Promise.resolve(new Response("User-agent: *\nDisallow: /private\nUser-agent: GPTBot\nAllow: /\nUser-agent: ClaudeBot\nAllow: /\n", { status: 200 }));
  if (p === "/.well-known/ai-plugin.json") return Promise.resolve(new Response(JSON.stringify({ schema_version: "v1", name: "x" }), { status: 200 }));
  if (p === "/.well-known/agents.json") return Promise.resolve(new Response(JSON.stringify({ name: "x" }), { status: 200 }));
  if (p === "/.well-known/x402") return Promise.resolve(new Response(JSON.stringify({ resources: [] }), { status: 200 }));
  if (p === "/llms.txt") return Promise.resolve(new Response("# docs\n", { status: 200 }));
  return Promise.resolve(new Response("nope", { status: 404 }));
};
let r2 = await t.run({ url: "https://good.com" }, { fetch: (u) => goodBody(new URL(u).pathname) });
ok(r2.result.score === 100 && r2.result.grade === "A", "all-present -> 100/A");
ok(r2.result.fixes.length === 0, "no fixes when all present");

// partial: robots without AI directives = miss; x402 non-JSON with 'resources' = hit
const partialBody = (p) => {
  if (p === "/robots.txt") return Promise.resolve(new Response("User-agent: *\nDisallow: /\n", { status: 200 }));
  if (p === "/.well-known/x402") return Promise.resolve(new Response("endpoints: yes resources: yes", { status: 200 }));
  return Promise.resolve(new Response("nope", { status: 404 }));
};
let r3 = await t.run({ url: "https://part.com" }, { fetch: (u) => partialBody(new URL(u).pathname) });
const byKey = Object.fromEntries(r3.result.checks.map((c) => [c.key, c]));
ok(byKey.robots_ai_rules.present === false && /no AI-crawler/.test(byKey.robots_ai_rules.hint), "robots without AI rules misses with hint");
ok(byKey.x402_manifest.present === true, "x402 non-JSON with resources counts");
ok(r3.result.score === 25 && r3.result.grade === "E", "partial score 25 -> grade E");

// gradeOf ladder
ok(t.gradeOf(90) === "A" && t.gradeOf(75) === "B" && t.gradeOf(60) === "C" && t.gradeOf(40) === "D" && t.gradeOf(20) === "E" && t.gradeOf(19) === "F", "grade ladder");

// exampleQuery determinism
ok(t.exampleQuery && t.exampleQuery.url === "stripe.com", "exampleQuery present");

// outputExample consistency with all-missing shape
ok(t.outputExample.score === 25 || t.outputExample.score === 0, "outputExample is a plausible static example");
ok(Array.isArray(t.outputExample.fixes) && t.outputExample.fixes.length >= 1, "outputExample fixes array");

console.log("ALL-16-PASS");
