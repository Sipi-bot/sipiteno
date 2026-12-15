// tests-x402/test-agent-api-pricing-benchmarks.mjs — offline checks for the Dream Customer SEO hub page
import { readFileSync } from "fs";

const t = readFileSync(new URL("../public/agent-api-pricing-benchmarks.html", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("title targets benchmarks", t.includes("Agent API Pricing Benchmarks"));
ok("canonical self", t.includes('href="https://sipiteno.com/agent-api-pricing-benchmarks"'));
ok("meta description present", t.includes('name="description"') && t.includes("520+"));
ok("FAQPage jsonld", t.includes('"FAQPage"'));
ok("3 questions in jsonld", (t.match(/"@type":"Question"/g) || []).length === 3);
ok("seat math row", t.includes("$0.002"));
ok("dream customer named", t.includes("AI-agent operators") || t.includes("AI-agent operator"));
ok("catalog link", t.includes("https://sipiteno.com/x402-catalog.html"));
ok("three tool example links", (t.match(/x402-tools\/x402-agent-[a-z-]+"/g) || []).length >= 3);
ok("preview route pattern", t.includes("-preview"));
ok("value-first principle line", t.includes("Value first, protocol second"));
ok("no external scripts", !/<script[^>]+src=/.test(t));
ok("ascii-safe", !/[^\x00-\x7F\u2013\u2014\u00b7\u00a0]/.test(t.replace(/&#?[a-z0-9]+;/gi, "")));
ok("llms hint in footer", t.includes("llms.txt"));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
