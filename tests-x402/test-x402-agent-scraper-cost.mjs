// tests-x402/test-x402-agent-scraper-cost.mjs — offline checks for x402-agent-scraper-cost
import { scraperCostTool } from "../api/_lib/x402tools/x402-agent-scraper-cost.mjs";

const t = scraperCostTool;
const base = {"requests_per_month": 100000, "price_per_request_usd": 0.001, "proxy_multiplier": 2, "block_pct": 25, "platform_monthly_usd": 99};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-scraper-cost");
ok("path", t.path === "/api/x402/x402-agent-scraper-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-scraper-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("billed 200", res.billed_cost_usd === 200);
ok("wasted 50", res.wasted_usd === 50);
ok("total 299", res.total_monthly_usd === 299);
ok("per success 0.004", res.per_success_usd === 0.004);
ok("healthy", res.verdict === "scraper_healthy");
ok("rotate verdict", t.run({...t.validate({...base, block_pct: 40}).value}).verdict === "rotate_residential");
ok("drop verdict", t.run({...t.validate({...base, requests_per_month: 500000}).value}).verdict === "drop_proxy");
ok("invalid rejected", !t.validate({block_pct: 100}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
