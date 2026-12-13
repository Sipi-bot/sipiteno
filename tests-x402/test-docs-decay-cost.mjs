// tests-x402/test-docs-decay-cost.mjs — offline checks for x402-docs-decay-cost
import { docsDecayCost, docsVerdict, docsDecayTool } from "../api/_lib/x402tools/x402-docs-decay-cost.mjs";

const base = {
  pages: 400,
  stale_pct: 30,
  agent_queries_per_month: 5000,
  wrong_answer_rate_pct_on_stale: 15,
  fix_cost_usd: 25,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", docsDecayTool.slug === "x402-docs-decay-cost");
ok("priceAtomic", docsDecayTool.priceAtomic === 2000);
ok("priceLabel", docsDecayTool.priceLabel === "0.002");
ok("description length <= 500", docsDecayTool.description.length <= 500);
ok("description has slug", docsDecayTool.description.includes("x402-docs-decay-cost"));
ok("required three", docsDecayTool.required.length === 3 && docsDecayTool.required.includes("pages") && docsDecayTool.required.includes("stale_pct") && docsDecayTool.required.includes("agent_queries_per_month"));
ok("exampleQuery all strings", Object.values(docsDecayTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing pages", docsDecayTool.validate({}).error === "PAGES_REQUIRED");
ok("blank pages", docsDecayTool.validate({ pages: " " }).error === "PAGES_REQUIRED");
ok("pages zero", docsDecayTool.validate({ ...base, pages: 0 }).error === "PAGES_INVALID (INTEGER >= 1)");
ok("pages non-integer", docsDecayTool.validate({ ...base, pages: 2.5 }).error === "PAGES_INVALID (INTEGER >= 1)");
ok("missing stale_pct", docsDecayTool.validate({ pages: 400 }).error === "STALE_PCT_REQUIRED");
ok("stale_pct negative", docsDecayTool.validate({ ...base, stale_pct: -1 }).error === "STALE_PCT_INVALID (NUMBER 0-100)");
ok("stale_pct over 100", docsDecayTool.validate({ ...base, stale_pct: 101 }).error === "STALE_PCT_INVALID (NUMBER 0-100)");
ok("missing queries", docsDecayTool.validate({ pages: 400, stale_pct: 30 }).error === "AGENT_QUERIES_PER_MONTH_REQUIRED");
ok("zero queries", docsDecayTool.validate({ ...base, agent_queries_per_month: 0 }).error === "AGENT_QUERIES_PER_MONTH_INVALID (INTEGER >= 1)");
ok("queries non-integer", docsDecayTool.validate({ ...base, agent_queries_per_month: 1.5 }).error === "AGENT_QUERIES_PER_MONTH_INVALID (INTEGER >= 1)");
ok("wrong rate over 100", docsDecayTool.validate({ ...base, wrong_answer_rate_pct_on_stale: 120 }).error === "WRONG_ANSWER_RATE_PCT_ON_STALE_INVALID (NUMBER 0-100)");
ok("wrong rate negative", docsDecayTool.validate({ ...base, wrong_answer_rate_pct_on_stale: -5 }).error === "WRONG_ANSWER_RATE_PCT_ON_STALE_INVALID (NUMBER 0-100)");
ok("fix_cost negative", docsDecayTool.validate({ ...base, fix_cost_usd: -1 }).error === "FIX_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", docsDecayTool.validate(base).ok === true);
ok("strings coerced", docsDecayTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.pages === 400);

// defaults
const defaults = docsDecayTool.validate({ pages: "400", stale_pct: "30", agent_queries_per_month: "5000" }).value;
ok("default rate 15", defaults.wrong_answer_rate_pct_on_stale === 15);
ok("default fix 25", defaults.fix_cost_usd === 25);

// hand fixture: ceil(400*30/100)=120 stale; 5000*120/400=1500 exposed;
// ceil(1500*15/100)=225 wrong; 225*25=5625 waste; ceil(120*0.2)=24 priority (refresh_now)
const r = docsDecayCost(base);
ok("stale_pages 120", r.stale_pages === 120);
ok("exposed_queries 1500", r.exposed_queries === 1500);
ok("wrong_answers 225", r.wrong_answers === 225);
ok("monthly_waste 5625", r.monthly_waste === 5625);
ok("refresh_priority_pages 24", r.refresh_priority_pages === 24);
ok("fixture verdict refresh_now", r.verdict === "refresh_now");
ok("headline mentions 5625.00", r.headline.includes("5625.00"));
ok("money_note agent-error tax", r.money_note.includes("agent-error tax") && r.money_note.includes("refresh"));

// ceil math: 7 pages, 50% stale -> ceil(3.5)=4; exposed r2(10*4/7)=5.71;
// wrong ceil(5.71*15/100)=1; waste 25 -> monitor; priority ceil(0.8)=1
const ceilCase = docsDecayCost({ pages: 7, stale_pct: 50, agent_queries_per_month: 10 });
ok("ceil stale 4", ceilCase.stale_pages === 4);
ok("ceil exposed 5.71", ceilCase.exposed_queries === 5.71);
ok("ceil wrong 1", ceilCase.wrong_answers === 1);
ok("ceil waste 25 monitor", ceilCase.monthly_waste === 25 && ceilCase.verdict === "monitor");
ok("ceil priority 1", ceilCase.refresh_priority_pages === 1);

// refresh_top_20 branch: 100 pages 10% stale -> 10; 1000 queries -> 100 exposed;
// 15 wrong; fix 10 -> 150 waste
const top20 = docsDecayCost({ pages: 100, stale_pct: 10, agent_queries_per_month: 1000, fix_cost_usd: 10 });
ok("top20 wrong 15", top20.wrong_answers === 15);
ok("top20 waste 150", top20.monthly_waste === 150);
ok("top20 verdict", top20.verdict === "refresh_top_20");

// all three verdicts present across runs
const verdicts = new Set([r.verdict, ceilCase.verdict, top20.verdict]);
ok("all verdicts covered", verdicts.has("refresh_now") && verdicts.has("refresh_top_20") && verdicts.has("monitor"));

// boundaries
ok("waste 99.99 monitor", docsVerdict(99.99) === "monitor");
ok("waste 100 top_20", docsVerdict(100) === "refresh_top_20");
ok("waste 999.99 top_20", docsVerdict(999.99) === "refresh_top_20");
ok("waste 1000 refresh_now", docsVerdict(1000) === "refresh_now");

// zero fix cost still computes
const free = docsDecayCost({ ...base, fix_cost_usd: 0 });
ok("zero fix waste 0", free.monthly_waste === 0);
ok("zero fix monitor", free.verdict === "monitor");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(docsDecayTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in docsDecayTool.outputExample));
ok("outputExample numbers are numbers", ["stale_pages", "exposed_queries", "wrong_answers", "monthly_waste", "refresh_priority_pages"].every((k) => typeof docsDecayTool.outputExample[k] === "number"));
const exampleRun = await docsDecayTool.run(docsDecayTool.validate(docsDecayTool.exampleQuery).value);
ok("example run matches outputExample", ["stale_pages", "exposed_queries", "wrong_answers", "monthly_waste", "refresh_priority_pages", "verdict"].every((k) => exampleRun[k] === docsDecayTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
