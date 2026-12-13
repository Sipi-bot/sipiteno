// tests-x402/test-reconciliation-cost.mjs — offline checks for x402-reconciliation-cost
import { reconciliationCost, reconciliationVerdict, reconciliationCostTool } from "../api/_lib/x402tools/x402-reconciliation-cost.mjs";

const base = {
  transactions_per_month: 1200,
  minutes_per_match_manual: 2,
  accountant_hourly_usd: 45,
  match_rate_pct: 85,
  agent_setup_hours: 4,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", reconciliationCostTool.slug === "x402-reconciliation-cost");
ok("priceAtomic", reconciliationCostTool.priceAtomic === 2000);
ok("priceLabel", reconciliationCostTool.priceLabel === "0.002");
ok("description length <= 500", reconciliationCostTool.description.length <= 500);
ok("description has slug", reconciliationCostTool.description.includes("x402-reconciliation-cost"));
ok("required triple", reconciliationCostTool.required.length === 3);
ok("exampleQuery all strings", Object.values(reconciliationCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("tags include microsaas-analog", reconciliationCostTool.tags.includes("microsaas-analog") && reconciliationCostTool.tags.includes("agent-tools"));

// validate errors
ok("missing tx", reconciliationCostTool.validate({}).error === "TRANSACTIONS_PER_MONTH_REQUIRED");
ok("zero tx", reconciliationCostTool.validate({ ...base, transactions_per_month: 0 }).error === "TRANSACTIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("negative tx", reconciliationCostTool.validate({ ...base, transactions_per_month: -3 }).error === "TRANSACTIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("non-integer tx", reconciliationCostTool.validate({ ...base, transactions_per_month: 1.5 }).error === "TRANSACTIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("blank minutes", reconciliationCostTool.validate({ ...base, minutes_per_match_manual: " " }).error === "MINUTES_PER_MATCH_MANUAL_REQUIRED");
ok("minutes zero", reconciliationCostTool.validate({ ...base, minutes_per_match_manual: 0 }).error === "MINUTES_PER_MATCH_MANUAL_INVALID (POSITIVE NUMBER)");
ok("minutes negative", reconciliationCostTool.validate({ ...base, minutes_per_match_manual: -2 }).error === "MINUTES_PER_MATCH_MANUAL_INVALID (POSITIVE NUMBER)");
ok("negative hourly", reconciliationCostTool.validate({ ...base, accountant_hourly_usd: -45 }).error === "ACCOUNTANT_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("zero hourly", reconciliationCostTool.validate({ ...base, accountant_hourly_usd: 0 }).error === "ACCOUNTANT_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("match_rate over 100", reconciliationCostTool.validate({ ...base, match_rate_pct: 101 }).error === "MATCH_RATE_PCT_INVALID (NUMBER 0-100)");
ok("match_rate negative", reconciliationCostTool.validate({ ...base, match_rate_pct: -1 }).error === "MATCH_RATE_PCT_INVALID (NUMBER 0-100)");
ok("negative setup hours", reconciliationCostTool.validate({ ...base, agent_setup_hours: -1 }).error === "AGENT_SETUP_HOURS_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", reconciliationCostTool.validate(base).ok === true);
ok("strings coerced", reconciliationCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.transactions_per_month === 1200);

// defaults
const defaults = reconciliationCostTool.validate({ transactions_per_month: "1200", minutes_per_match_manual: "2", accountant_hourly_usd: "45" }).value;
ok("default match_rate 80", defaults.match_rate_pct === 80);
ok("default setup hours 4", defaults.agent_setup_hours === 4);

// hand fixture: 1200 tx * 2min = 40h -> 1800 USD; 85% match -> 1020 auto,
// residual 180 * 2 / 60 = 6h -> 270 USD; setup 4*45/12 = 15; net 1515
const r = reconciliationCost(base);
ok("manual_hours 40", r.manual_hours === 40);
ok("auto_matched 1020", r.auto_matched === 1020);
ok("manual_residual_hours 6", r.manual_residual_hours === 6);
ok("manual_cost 1800", r.manual_cost === 1800);
ok("automated_monthly 270", r.automated_monthly === 270);
ok("setup_amortized 15", r.setup_amortized === 15);
ok("net_saving 1515", r.net_saving === 1515);
ok("fixture verdict reconcile_by_agent", r.verdict === "reconcile_by_agent");
ok("headline mentions 1515", r.headline.includes("1515.00"));
ok("money_note payroll line", r.money_note.includes("payroll line"));

// rounding: 1000 tx * 1.7min / 60 = 28.333... -> 28.33
const odd = reconciliationCost({ ...base, transactions_per_month: 1000, minutes_per_match_manual: 1.7, accountant_hourly_usd: 33.33 });
ok("rounding manual_hours 28.33", odd.manual_hours === 28.33);
ok("rounding manual_cost 944.24", odd.manual_cost === 944.24);

// all verdicts
// stay_manual: setup eats the saving - 10 tx, 60 min, cheap rate, 100h setup
const stay = reconciliationCost({ transactions_per_month: 10, minutes_per_match_manual: 60, accountant_hourly_usd: 20, match_rate_pct: 80, agent_setup_hours: 100 });
ok("stay net_saving negative", stay.net_saving < 0);
ok("stay verdict", stay.verdict === "stay_manual");
// partial_automation: saving positive but match_rate below 70
const partial = reconciliationCost({ transactions_per_month: 1200, minutes_per_match_manual: 2, accountant_hourly_usd: 45, match_rate_pct: 50, agent_setup_hours: 4 });
ok("partial net_saving positive", partial.net_saving > 0);
ok("partial verdict", partial.verdict === "partial_automation");

// verdict boundaries
ok("net 0 stay_manual", reconciliationVerdict(0, 90) === "stay_manual");
ok("net negative stay_manual", reconciliationVerdict(-1, 90) === "stay_manual");
ok("net positive rate 70 agent", reconciliationVerdict(1, 70) === "reconcile_by_agent");
ok("net positive rate 69.9 partial", reconciliationVerdict(1, 69.9) === "partial_automation");

// zero savings edge: hourly so low that net is exactly 0
const zero = reconciliationCost({ transactions_per_month: 100, minutes_per_match_manual: 6, accountant_hourly_usd: 10, match_rate_pct: 100, agent_setup_hours: 120 });
ok("zero-savings edge stay_manual", zero.net_saving === 0 && zero.verdict === "stay_manual");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(reconciliationCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in reconciliationCostTool.outputExample));
ok("outputExample numbers are numbers", ["manual_hours", "auto_matched", "manual_residual_hours", "manual_cost", "automated_monthly", "setup_amortized", "net_saving"].every((k) => typeof reconciliationCostTool.outputExample[k] === "number"));
const exampleRun = await reconciliationCostTool.run(reconciliationCostTool.validate(reconciliationCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === reconciliationCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
