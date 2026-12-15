// tests-x402/test-x402-agent-newsletter-cost.mjs — offline checks for x402-agent-newsletter-cost
import { newsletterCostTool } from "../api/_lib/x402tools/x402-agent-newsletter-cost.mjs";

const t = newsletterCostTool;
const base = { subscribers: 25000, open_rate_pct: 22 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-newsletter-cost");
ok("path", t.path === "/api/x402/x402-agent-newsletter-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-newsletter-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("platform 375", res.platform_cost_usd === 375);
ok("ghost 234", res.ghost_cost_usd === 234);
ok("prune verdict", res.verdict === "prune_ghosts");
ok("tier verdict", t.run({ ...t.validate({ ...base, subscribers: 60000, open_rate_pct: 40 }).value }).verdict === "move_tier");
ok("healthy verdict", t.run({ ...t.validate({ ...base, subscribers: 20000, open_rate_pct: 45 }).value }).verdict === "newsletter_healthy");
ok("invalid rejected", "!t.validate({ subscribers: 1, open_rate_pct: 150 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
