// tests-x402/test-x402-agent-plagiarism-cost.mjs — offline checks for x402-agent-plagiarism-cost
import { plagiarismCostTool } from "../api/_lib/x402tools/x402-agent-plagiarism-cost.mjs";

const t = plagiarismCostTool;
const base = {"docs_checked_per_month": 200, "price_per_doc_usd": 2, "repeat_pct": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-plagiarism-cost");
ok("path", t.path === "/api/x402/x402-agent-plagiarism-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-plagiarism-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 400", res.total_monthly_usd === 400);
ok("repeat docs 80", res.repeat_docs === 80);
ok("waste 160", res.repeat_waste_usd === 160);
ok("unique 120", res.unique_docs === 120);
ok("per unique 3.33", res.per_unique_doc_usd === 3.33);
ok("dedupe verdict", res.verdict === "dedupe_corpus");
ok("batch verdict", t.run({...t.validate({...base, docs_checked_per_month: 600, repeat_pct: 20}).value}).verdict === "batch_licensing");
ok("healthy verdict", t.run({...t.validate({...base, repeat_pct: 10}).value}).verdict === "plagiarism_healthy");
ok("invalid rejected", !t.validate({docs_checked_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
