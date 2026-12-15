// tests-x402/test-x402-agent-llm-spend-cost.mjs — offline checks for x402-agent-llm-spend-cost
import { llmSpendCostTool } from "../api/_lib/x402tools/x402-agent-llm-spend-cost.mjs";

const t = llmSpendCostTool;
const base = { input_tokens_monthly: 80000000, output_tokens_monthly: 6000000 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-llm-spend-cost");
ok("path", t.path === "/api/x402/x402-agent-llm-spend-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-llm-spend-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("base 330", res.base_cost_usd === 330);
ok("retry 26.4", res.retry_cost_usd === 26.4);
ok("total 356.4", res.total_monthly_usd === 356.4);
ok("cache 108", res.cache_savings_usd === 108);
ok("cache verdict", res.verdict === "enable_caching");
ok("retry verdict", t.run({ ...t.validate({ ...base, retry_pct: 30 }).value }).verdict === "fix_retries");
ok("healthy verdict", t.run({ ...t.validate({ ...base, input_tokens_monthly: 1000000, output_tokens_monthly: 100000, retry_pct: 5 }).value }).verdict === "llm_healthy");
ok("invalid rejected", "!t.validate({ input_tokens_monthly: 0, output_tokens_monthly: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
