// tests-x402/test-marginal-value.mjs — offline checks for x402-marginal-value
import { marginalCall, buildMarginalValue, marginalValueTool } from "../api/_lib/x402tools/x402-marginal-value.mjs";

const base = {
  task_value_usd: 50,
  price_usd: 0.002,
  budget_remaining_usd: 5,
  expected_success_pct: 95,
  calls_planned: 1,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", marginalValueTool.slug === "x402-marginal-value");
ok("priceAtomic", marginalValueTool.priceAtomic === 2000);
ok("priceLabel", marginalValueTool.priceLabel === "0.002");
ok("description length", marginalValueTool.description.length <= 450);
ok("description has slug", marginalValueTool.description.includes("x402-marginal-value"));
ok("required present", Array.isArray(marginalValueTool.required) && marginalValueTool.required.length >= 3);
ok("exampleQuery all strings", Object.values(marginalValueTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", marginalValueTool.required.every((k) => marginalValueTool.exampleQuery[k] !== undefined && String(marginalValueTool.exampleQuery[k]).trim() !== ""));
ok("exampleQuery lands call", marginalValueTool.validate(marginalValueTool.exampleQuery).ok && marginalCall(marginalValueTool.validate(marginalValueTool.exampleQuery).value).verdict === "call");

// validate errors (SCREAMING_SNAKE)
ok("missing task_value_usd", marginalValueTool.validate({ ...base, task_value_usd: undefined }).error === "TASK_VALUE_USD_REQUIRED");
ok("bad task_value_usd", marginalValueTool.validate({ ...base, task_value_usd: -1 }).error === "TASK_VALUE_USD_INVALID (positive number)");
ok("missing price_usd", marginalValueTool.validate({ ...base, price_usd: "" }).error === "PRICE_USD_REQUIRED");
ok("bad price_usd", marginalValueTool.validate({ ...base, price_usd: "x" }).error === "PRICE_USD_INVALID (positive number)");
ok("bad budget", marginalValueTool.validate({ ...base, budget_remaining_usd: -0.01 }).error === "BUDGET_REMAINING_USD_INVALID (non-negative number)");
ok("missing budget", marginalValueTool.validate({ ...base, budget_remaining_usd: undefined }).error === "BUDGET_REMAINING_USD_REQUIRED");
ok("bad pct high", marginalValueTool.validate({ ...base, expected_success_pct: 150 }).error === "EXPECTED_SUCCESS_PCT_INVALID (number 1-100)");
ok("bad pct low", marginalValueTool.validate({ ...base, expected_success_pct: "0" }).error === "EXPECTED_SUCCESS_PCT_INVALID (number 1-100)");
ok("bad calls zero", marginalValueTool.validate({ ...base, calls_planned: 0 }).error === "CALLS_PLANNED_INVALID (integer >= 1)");
ok("bad calls float", marginalValueTool.validate({ ...base, calls_planned: "1.5" }).error === "CALLS_PLANNED_INVALID (integer >= 1)");
ok("valid passes", marginalValueTool.validate(base).ok === true);
ok("string coercion", (() => { const v = marginalValueTool.validate({ task_value_usd: "50", price_usd: "0.002", budget_remaining_usd: "5", expected_success_pct: "95", calls_planned: "1" }).value; return v.task_value_usd === 50 && v.price_usd === 0.002 && v.budget_remaining_usd === 5 && v.expected_success_pct === 95 && v.calls_planned === 1; })());
ok("defaults applied", (() => { const v = marginalValueTool.validate({ task_value_usd: "10", price_usd: "0.1", budget_remaining_usd: "1" }).value; return v.expected_success_pct === 90 && v.calls_planned === 1; })());

// verdict branches
ok("verdict call", marginalCall(base).verdict === "call");
ok("verdict thin", marginalCall({ task_value_usd: 2, price_usd: 1, budget_remaining_usd: 5, expected_success_pct: 50, calls_planned: 1 }).verdict === "thin");
ok("verdict skip_price on price", marginalCall({ ...base, price_usd: 60, budget_remaining_usd: 100 }).verdict === "skip_price");
ok("verdict skip_price on ev", marginalCall({ task_value_usd: 1, price_usd: 0.5, budget_remaining_usd: 5, expected_success_pct: 10, calls_planned: 1 }).verdict === "skip_price");
ok("verdict over_budget", marginalCall({ task_value_usd: 100, price_usd: 10, budget_remaining_usd: 1, expected_success_pct: 100, calls_planned: 1 }).verdict === "over_budget");
ok("over_budget beats call", marginalCall({ ...base, budget_remaining_usd: 0 }).verdict === "over_budget");
ok("multi-call cost", marginalCall({ ...base, calls_planned: 2500 }).total_cost_usd === 5);

// EV / margin arithmetic on a hand-computed fixture
// task 25, price 0.005, budget 2, pct 80, calls 2 -> cost 0.01, ev 20, margin 2000 -> call
const fx = marginalCall({ task_value_usd: 25, price_usd: 0.005, budget_remaining_usd: 2, expected_success_pct: 80, calls_planned: 2 });
ok("fixture ev", fx.expected_value_usd === 20);
ok("fixture cost", fx.total_cost_usd === 0.01);
ok("fixture margin", fx.margin_ratio === 2000);
ok("fixture verdict", fx.verdict === "call");

// boundary: ev exactly 10x -> call (>=), just under -> thin
ok("exactly 10x is call", marginalCall({ task_value_usd: 10, price_usd: 1, budget_remaining_usd: 5, expected_success_pct: 100, calls_planned: 1 }).verdict === "call");
ok("just under 10x is thin", marginalCall({ task_value_usd: 9.9, price_usd: 1, budget_remaining_usd: 5, expected_success_pct: 100, calls_planned: 1 }).verdict === "thin");

// build output + outputExample vs outputSchema
const r = buildMarginalValue(base);
ok("build verdict", r.verdict === "call");
ok("build headline", r.headline.startsWith("call"));
ok("build money_note", typeof r.money_note === "string" && r.money_note.length > 0);
ok("build proof lines", Array.isArray(r.proof_lines) && r.proof_lines.length === 8);
const schema = marginalValueTool.outputSchema;
ok("outputExample matches schema", (() => {
  const ex = marginalValueTool.outputExample;
  return schema.required.every((k) => ex[k] !== undefined)
    && schema.required.every((k) => (schema.properties[k].type === "integer" ? Number.isInteger(ex[k]) : schema.properties[k].type === "array" ? Array.isArray(ex[k]) : typeof ex[k] === schema.properties[k].type))
    && Object.keys(schema.properties).every((k) => ex[k] === undefined || (schema.properties[k].type === "integer" ? Number.isInteger(ex[k]) : schema.properties[k].type === "array" ? Array.isArray(ex[k]) : typeof ex[k] === schema.properties[k].type));
})());
ok("outputExample equals compute(exampleQuery)", (() => {
  const v = marginalValueTool.validate(marginalValueTool.exampleQuery).value;
  const r = buildMarginalValue(v);
  const ex = marginalValueTool.outputExample;
  return r.verdict === ex.verdict && r.expected_value_usd === ex.expected_value_usd && r.total_cost_usd === ex.total_cost_usd && r.margin_ratio === ex.margin_ratio && r.headline === ex.headline && r.money_note === ex.money_note && r.action === ex.action;
})());
ok("outputExample is richest call", marginalValueTool.outputExample.verdict === "call" && marginalValueTool.outputExample.expected_value_usd === 102 && marginalValueTool.outputExample.margin_ratio === 6800);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
