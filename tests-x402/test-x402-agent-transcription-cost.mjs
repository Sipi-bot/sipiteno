// tests-x402/test-x402-agent-transcription-cost.mjs — offline checks for x402-agent-transcription-cost
import { transcriptionCostTool } from "../api/_lib/x402tools/x402-agent-transcription-cost.mjs";

const t = transcriptionCostTool;
const base = {"audio_minutes": 9000, "price_per_minute_usd": 0.0043, "redundancy_pct": 15, "human_review_minutes_pct": 10, "hourly_rate_usd": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-transcription-cost");
ok("path", t.path === "/api/x402/x402-agent-transcription-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-transcription-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("api 38.7", res.api_cost_usd === 38.7);
ok("wasted 5.81", res.wasted_usd === 5.81);
ok("review hours 15", res.review_hours === 15);
ok("review 600", res.review_cost_usd === 600);
ok("total 644.51", res.total_monthly_usd === 644.51);
ok("review verdict", res.verdict === "review_broader");
ok("cache verdict", t.run({...t.validate({...base, redundancy_pct: 30, human_review_minutes_pct: 5}).value}).verdict === "cache_transcripts");
ok("invalid rejected", !t.validate({audio_minutes: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
