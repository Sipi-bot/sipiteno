// tests-x402/test-x402-agent-data-labeling-cost.mjs — offline checks for x402-agent-data-labeling-cost
import { dataLabelingCostTool } from "../api/_lib/x402tools/x402-agent-data-labeling-cost.mjs";

const t = dataLabelingCostTool;
const base = {"examples_count": 20000, "per_label_usd": 0.12, "qa_rework_pct": 10};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-data-labeling-cost");
ok("path", t.path === "/api/x402/x402-agent-data-labeling-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-data-labeling-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("labels 22000", res.labels_needed === 22000);
ok("total 2640", res.total_cost_usd === 2640);
ok("per 1k 132", res.per_1k_cost_usd === 132);
ok("sample_first", res.verdict === "sample_first");
ok("active_learning verdict", t.run({...t.validate({...base, examples_count: 100000}).value}).verdict === "active_learning");
ok("invalid rejected", !t.validate({examples_count: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
