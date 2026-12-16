// tests-x402/test-x402-ai-act-disclosure-fit.mjs
import { aiActDisclosureFitTool as t } from "../api/_lib/x402tools/x402-ai-act-disclosure-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-ai-act-disclosure-fit");
ok("path", t.path === "/api/x402/x402-ai-act-disclosure-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic checklist, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("in scope", r.in_scope === true);
ok("verdict b2b_marking_priority", r.verdict === "b2b_marking_priority");
ok("3 obligations", r.obligations.length === 3);
ok("cost 97.5", r.compliance_cost_usd_month === 97.5);
ok("headline", r.headline.includes("B2B") && r.headline.includes("$97.5/mo"));
ok("no eu -> out", t.run(t.validate({ ...t.exampleQuery, serves_eu_users: "no" }).value).verdict === "not_in_scope_no_eu_users");
const noai = t.run(t.validate({ ...t.exampleQuery, ai_generated_content: "no" }).value);
ok("no ai -> out", noai.verdict === "not_in_scope_no_ai_content" && noai.obligations.length === 0 && noai.compliance_cost_usd_month === 0);
const b2b50 = t.run(t.validate({ ...t.exampleQuery, human_review_pct: "50" }).value);
ok("b2b50 verdict", b2b50.verdict === "b2b_full_with_oversight");
const consumer = t.run(t.validate({ ...t.exampleQuery, direct_to_consumer: "yes" }).value);
ok("consumer 4 obligations", consumer.obligations.length === 4);
ok("consumer cost 137.5", consumer.compliance_cost_usd_month === 137.5);
ok("consumer verdict gaps", consumer.verdict === "consumer_full_gaps");
const consumer50 = t.run(t.validate({ ...t.exampleQuery, direct_to_consumer: "yes", human_review_pct: "80" }).value);
ok("consumer50 verdict", consumer50.verdict === "consumer_full_with_oversight");
ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// validate errors
ok("missing", t.validate({}).ok === false);
ok("bad yn", t.validate({ ...t.exampleQuery, serves_eu_users: "maybe" }).error === "bad_serves_eu_users");
ok("hr >100", t.validate({ ...t.exampleQuery, human_review_pct: "150" }).ok === false);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
