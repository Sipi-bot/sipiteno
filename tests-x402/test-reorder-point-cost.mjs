// tests-x402/test-reorder-point-cost.mjs — offline checks for x402-reorder-point-cost
import { reorderPointCost, reorderVerdict, reorderPointCostTool } from "../api/_lib/x402tools/x402-reorder-point-cost.mjs";

const base = {
  sku_demand_units_month: 600,
  lead_time_days: 21,
  safety_stock_days: 7,
  holding_cost_pct_monthly: 2.5,
  stockout_frequency_per_month: 0.5,
  lost_margin_per_unit: 12,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", reorderPointCostTool.slug === "x402-reorder-point-cost");
ok("path", reorderPointCostTool.path === "/api/x402/x402-reorder-point-cost");
ok("priceAtomic", reorderPointCostTool.priceAtomic === 2000);
ok("priceLabel", reorderPointCostTool.priceLabel === "0.002");
ok("description length <= 500", reorderPointCostTool.description.length <= 500);
ok("description has slug", reorderPointCostTool.description.includes("x402-reorder-point-cost"));
ok("required pair", reorderPointCostTool.required.length === 2 && reorderPointCostTool.required.includes("sku_demand_units_month") && reorderPointCostTool.required.includes("lead_time_days"));
ok("exampleQuery all strings", Object.values(reorderPointCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing demand", reorderPointCostTool.validate({}).error === "SKU_DEMAND_UNITS_MONTH_REQUIRED");
ok("blank demand", reorderPointCostTool.validate({ sku_demand_units_month: " " }).error === "SKU_DEMAND_UNITS_MONTH_REQUIRED");
ok("demand zero", reorderPointCostTool.validate({ ...base, sku_demand_units_month: 0 }).error === "SKU_DEMAND_UNITS_MONTH_INVALID (POSITIVE NUMBER)");
ok("demand negative", reorderPointCostTool.validate({ ...base, sku_demand_units_month: -600 }).error === "SKU_DEMAND_UNITS_MONTH_INVALID (POSITIVE NUMBER)");
ok("missing lead time", reorderPointCostTool.validate({ sku_demand_units_month: 600 }).error === "LEAD_TIME_DAYS_REQUIRED");
ok("lead time zero", reorderPointCostTool.validate({ ...base, lead_time_days: 0 }).error === "LEAD_TIME_DAYS_INVALID (NUMBER >= 1)");
ok("lead time negative", reorderPointCostTool.validate({ ...base, lead_time_days: -5 }).error === "LEAD_TIME_DAYS_INVALID (NUMBER >= 1)");
ok("safety negative", reorderPointCostTool.validate({ ...base, safety_stock_days: -1 }).error === "SAFETY_STOCK_DAYS_INVALID (NON-NEGATIVE NUMBER)");
ok("holding negative", reorderPointCostTool.validate({ ...base, holding_cost_pct_monthly: -2 }).error === "HOLDING_COST_PCT_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("frequency negative", reorderPointCostTool.validate({ ...base, stockout_frequency_per_month: -1 }).error === "STOCKOUT_FREQUENCY_PER_MONTH_INVALID (NON-NEGATIVE NUMBER)");
ok("margin zero", reorderPointCostTool.validate({ ...base, lost_margin_per_unit: 0 }).error === "LOST_MARGIN_PER_UNIT_INVALID (POSITIVE NUMBER)");
ok("valid passes", reorderPointCostTool.validate(base).ok === true);
ok("strings coerced", reorderPointCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.sku_demand_units_month === 600);

// defaults
const defaults = reorderPointCostTool.validate({ sku_demand_units_month: "300", lead_time_days: "5" }).value;
ok("default safety 7", defaults.safety_stock_days === 7);
ok("default holding 2.5", defaults.holding_cost_pct_monthly === 2.5);
ok("default frequency 0.5", defaults.stockout_frequency_per_month === 0.5);
ok("default margin 12", defaults.lost_margin_per_unit === 12);

// hand fixture: daily 20; rop 20*(21+7)=560; safety 140; carrying 140*12*0.025=42;
// stockout proxy 20*1.5=30 -> 0.5*12*30=180; total 222 (safety_too_thin)
const r = reorderPointCost(base);
ok("reorder_point_units 560", r.reorder_point_units === 560);
ok("safety_units 140", r.safety_units === 140);
ok("carrying_cost_usd 42", r.carrying_cost_usd === 42);
ok("expected_stockout_cost 180", r.expected_stockout_cost === 180);
ok("total_monthly_cost 222", r.total_monthly_cost === 222);
ok("fixture verdict safety_too_thin", r.verdict === "safety_too_thin");
ok("headline mentions 560", r.headline.includes("560"));
ok("money_note stockout", r.money_note.includes("stockout bill"));

// rounding: demand 550 -> daily 18.3333; rop r2(18.3333*21)=385; safety r2(146.666)=146.67;
// carrying r2(146.67*12*0.025)=44 (float path); stockout r2(0.5*12*27.5)=165; total 209
const rounding = reorderPointCost({ sku_demand_units_month: 550, lead_time_days: 13, safety_stock_days: 8 });
ok("rounding rop 385", rounding.reorder_point_units === 385);
ok("rounding safety 146.67", rounding.safety_units === 146.67);
ok("rounding carrying 44", rounding.carrying_cost_usd === 44);
ok("rounding stockout 165", rounding.expected_stockout_cost === 165);
ok("rounding total 209", rounding.total_monthly_cost === 209);

// balanced interior: demand 300 (daily 10), lead 5, safety 60 -> rop 10*65=650,
// safety_units 600, carrying 600*12*0.025=180; stockout 0.5*12*15=90; 180<=3x(270) and stockout<=carrying
const balanced = reorderPointCost({ sku_demand_units_month: 300, lead_time_days: 5, safety_stock_days: 60 });
ok("balanced rop 650", balanced.reorder_point_units === 650);
ok("balanced safety 600", balanced.safety_units === 600);
ok("balanced carrying 180", balanced.carrying_cost_usd === 180);
ok("balanced stockout 90", balanced.expected_stockout_cost === 90);
ok("balanced verdict", balanced.verdict === "balanced");
ok("balanced money_note", balanced.money_note.includes("priced fairly"));

// carrying_bloat: demand 300, safety 100 -> safety_units 1000, carrying 300 > 3x 90
const bloat = reorderPointCost({ sku_demand_units_month: 300, lead_time_days: 5, safety_stock_days: 100 });
ok("bloat carrying 300", bloat.carrying_cost_usd === 300);
ok("bloat verdict", bloat.verdict === "carrying_bloat");
ok("bloat money_note", bloat.money_note.includes("3x"));

// verdict boundaries: 1x and 3x
ok("boundary equal -> balanced", reorderVerdict(100, 100) === "balanced");
ok("boundary stockout just over -> safety_too_thin", reorderVerdict(100.01, 100) === "safety_too_thin");
ok("boundary carrying exactly 3x -> balanced", reorderVerdict(90, 270) === "balanced");
ok("boundary carrying just over 3x -> carrying_bloat", reorderVerdict(89, 270) === "carrying_bloat");
ok("thin precedence over bloat", reorderVerdict(400, 101) === "safety_too_thin");

// zero-frequency edge via direct compute (validate allows >= 0): no stockout cost
const calm = reorderPointCost({ ...base, stockout_frequency_per_month: 0 });
ok("zero frequency stockout 0", calm.expected_stockout_cost === 0);
ok("zero frequency total equals carrying", calm.total_monthly_cost === calm.carrying_cost_usd);
ok("zero frequency bloat", calm.verdict === "carrying_bloat");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(reorderPointCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in reorderPointCostTool.outputExample));
ok("outputExample numbers are numbers", ["reorder_point_units", "safety_units", "carrying_cost_usd", "expected_stockout_cost", "total_monthly_cost"].every((k) => typeof reorderPointCostTool.outputExample[k] === "number"));
const exampleRun = await reorderPointCostTool.run(reorderPointCostTool.validate(reorderPointCostTool.exampleQuery).value);
ok("example run matches outputExample", ["reorder_point_units", "safety_units", "carrying_cost_usd", "expected_stockout_cost", "total_monthly_cost", "verdict"].every((k) => exampleRun[k] === reorderPointCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("action mentions re-run", exampleRun.action.includes("re-run"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
