// tests-x402/test-x402-agent-legal-cost.mjs — offline checks for x402-agent-legal-cost
import { legalCostTool } from "../api/_lib/x402tools/x402-agent-legal-cost.mjs";

const t = legalCostTool;
const base = {"docs_per_month": 3, "price_per_doc_usd": 150, "retainer_monthly_usd": 1000, "retainer_hours_used": 2, "retainer_hourly_usd": 200};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-legal-cost");
ok("path", t.path === "/api/x402/x402-agent-legal-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-legal-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("docs 450", res.doc_cost_usd === 450);
ok("retainer 1000", res.retainer_cost_usd === 1000);
ok("unused pct 60", res.unused_retainer_pct === 60);
ok("unused 600", res.unused_retainer_usd === 600);
ok("per doc 483.33", res.per_doc_allin_usd === 483.33);
ok("total 1450", res.total_monthly_usd === 1450);
ok("kill verdict", res.verdict === "kill_retainer");
ok("template verdict", t.run({...t.validate({...base, docs_per_month: 2, price_per_doc_usd: 700, retainer_monthly_usd: 0}).value}).verdict === "template_pack");
ok("healthy verdict", t.run({...t.validate({...base, retainer_hours_used: 4}).value}).verdict === "legal_healthy");
ok("invalid rejected", !t.validate({docs_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
