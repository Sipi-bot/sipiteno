// tests-x402/test-agent-unit-economics.mjs — offline checks for x402-agent-unit-economics
import { unitEcon, unitEconVerdict, unitEconCopy, agentUnitEconomicsTool } from "../api/_lib/x402tools/x402-agent-unit-economics.mjs";

const base = {
  revenue_per_task_usd: "0.50",
  model_cost_usd: "0.04",
  tool_costs_usd: "0.01",
  failure_rate_pct: "0.5",
  human_fix_minutes_per_failure: "10",
  human_hourly_usd: "35",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", agentUnitEconomicsTool.slug === "x402-agent-unit-economics");
ok("priceAtomic", agentUnitEconomicsTool.priceAtomic === 2000);
ok("priceLabel", agentUnitEconomicsTool.priceLabel === "0.002");
ok("description length", agentUnitEconomicsTool.description.length <= 450);
ok("description has slug", agentUnitEconomicsTool.description.includes("x402-agent-unit-economics"));
ok("required present", Array.isArray(agentUnitEconomicsTool.required) && agentUnitEconomicsTool.required.length === 4);
ok("exampleQuery all strings", Object.values(agentUnitEconomicsTool.exampleQuery).every((x) => typeof x === "string"));

// outputExample matches schema shape
const schemaKeys = Object.keys(agentUnitEconomicsTool.outputSchema.properties).sort();
ok("outputExample keys match schema", JSON.stringify(Object.keys(agentUnitEconomicsTool.outputExample).sort()) === JSON.stringify(schemaKeys));
ok("outputExample types match schema", schemaKeys.every((k) => typeof agentUnitEconomicsTool.outputExample[k] === agentUnitEconomicsTool.outputSchema.properties[k].type));
ok("schema required covers all keys", agentUnitEconomicsTool.outputSchema.required.length === schemaKeys.length);

// validate errors (SCREAMING_SNAKE)
ok("missing revenue", agentUnitEconomicsTool.validate({ ...base, revenue_per_task_usd: undefined }).error === "revenue_per_task_usd_required");
ok("bad revenue", agentUnitEconomicsTool.validate({ ...base, revenue_per_task_usd: "0" }).error === "revenue_per_task_usd_invalid (positive number)");
ok("negative revenue", agentUnitEconomicsTool.validate({ ...base, revenue_per_task_usd: "-1" }).error === "revenue_per_task_usd_invalid (positive number)");
ok("bad model cost", agentUnitEconomicsTool.validate({ ...base, model_cost_usd: "-0.01" }).error === "model_cost_usd_invalid (non-negative number)");
ok("non-numeric tools", agentUnitEconomicsTool.validate({ ...base, tool_costs_usd: "x" }).error === "tool_costs_usd_invalid (non-negative number)");
ok("missing failure rate", agentUnitEconomicsTool.validate({ ...base, failure_rate_pct: undefined }).error === "failure_rate_pct_required");
ok("failure above range", agentUnitEconomicsTool.validate({ ...base, failure_rate_pct: "95.1" }).error === "failure_rate_pct_invalid (want number 0-95)");
ok("failure below range", agentUnitEconomicsTool.validate({ ...base, failure_rate_pct: "-1" }).error === "failure_rate_pct_invalid (want number 0-95)");
ok("failure non-numeric", agentUnitEconomicsTool.validate({ ...base, failure_rate_pct: "five" }).error === "failure_rate_pct_invalid (want number 0-95)");
ok("failure edge 95 passes", agentUnitEconomicsTool.validate({ ...base, failure_rate_pct: "95" }).ok === true);
ok("bad fix minutes", agentUnitEconomicsTool.validate({ ...base, human_fix_minutes_per_failure: "0" }).error === "human_fix_minutes_per_failure_invalid (positive number)");
ok("bad hourly", agentUnitEconomicsTool.validate({ ...base, human_hourly_usd: "-40" }).error === "human_hourly_usd_invalid (positive number)");
ok("valid passes", agentUnitEconomicsTool.validate(base).ok === true);
ok("defaults applied", agentUnitEconomicsTool.validate({ revenue_per_task_usd: "1", model_cost_usd: "0", tool_costs_usd: "0", failure_rate_pct: "0" }).value.human_fix_minutes_per_failure === 15);
ok("strings coerced", agentUnitEconomicsTool.validate(base).value.failure_rate_pct === 0.5);

// verdict branches incl boundaries 40/10
ok("boundary 40 profitable", unitEconVerdict({ margin_pct: 40 }) === "profitable");
ok("boundary 39.9 thin", unitEconVerdict({ margin_pct: 39.9 }) === "thin");
ok("boundary 10 thin", unitEconVerdict({ margin_pct: 10 }) === "thin");
ok("boundary 9.9 underwater", unitEconVerdict({ margin_pct: 9.9 }) === "underwater");
ok("three verdicts", ["profitable", "thin", "underwater"].every((v) => unitEconVerdict({ margin_pct: v === "profitable" ? 50 : v === "thin" ? 20 : 0 }) === v));

// hand-computed fixture: cost .04+.01+0.005*(10/60*35)=.04+.01+.02917=.07917 -> margin .42083 -> 84.2%
const fx = unitEcon(base);
ok("fixture cost 4dp", fx.cost_per_task_usd === 0.0792);
ok("fixture margin 4dp", fx.margin_usd === 0.4208);
ok("fixture margin_pct 1dp", fx.margin_pct === 84.2);
ok("fixture verdict profitable", fx.verdict === "profitable");
ok("fixture matches outputExample", fx.verdict === agentUnitEconomicsTool.outputExample.verdict && fx.cost_per_task_usd === agentUnitEconomicsTool.outputExample.cost_per_task_usd && fx.margin_usd === agentUnitEconomicsTool.outputExample.margin_usd && fx.margin_pct === agentUnitEconomicsTool.outputExample.margin_pct);

// exact boundaries through the math
ok("exactly 40 pct profitable", unitEcon({ revenue_per_task_usd: 1, model_cost_usd: 0.6, tool_costs_usd: 0, failure_rate_pct: 0 }).verdict === "profitable");
ok("exactly 10 pct thin", unitEcon({ revenue_per_task_usd: 1, model_cost_usd: 0.9, tool_costs_usd: 0, failure_rate_pct: 0 }).verdict === "thin");
ok("9 pct underwater", unitEcon({ revenue_per_task_usd: 1, model_cost_usd: 0.91, tool_costs_usd: 0, failure_rate_pct: 0 }).verdict === "underwater");

// failure bill drives thin: 5% failures at 10min/$35 -> bill .29167 -> cost .34167 -> 31.7% thin
const risky = unitEcon({ ...base, failure_rate_pct: "5" });
ok("risky thin", risky.verdict === "thin");
ok("risky pct", risky.margin_pct === 31.7);

// defaults: 10% failures at default 15min/$40 -> bill 1.0 -> cost 1.2 -> -20% underwater
const def = unitEcon({ revenue_per_task_usd: 1, model_cost_usd: 0.1, tool_costs_usd: 0.1, failure_rate_pct: 10 });
ok("defaults applied in math", def.cost_per_task_usd === 1.2);
ok("defaults underwater", def.verdict === "underwater");

// copy completeness for every verdict
ok("copy richest for all verdicts", ["profitable", "thin", "underwater"].every((v) => {
  const c = unitEconCopy(v);
  return c && c.money_note.length > 40 && c.headline.startsWith(v) && c.action.length > 40;
}));
ok("output fields complete", ["verdict", "cost_per_task_usd", "margin_usd", "margin_pct", "money_note", "headline", "action"].every((k) => k in fx));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
