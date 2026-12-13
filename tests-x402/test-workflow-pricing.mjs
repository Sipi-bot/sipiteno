// tests-x402/test-workflow-pricing.mjs — offline checks for x402-workflow-pricing
import { workflowPrice, workflowPricingTool } from "../api/_lib/x402tools/x402-workflow-pricing.mjs";

const base = { steps_count: 7, manual_minutes_saved_per_run: 12, runs_per_month: 900, human_hourly_usd: 45, platform_fee_pct: 5, target_margin_pct: 60 };
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", workflowPricingTool.slug === "x402-workflow-pricing");
ok("priceAtomic", workflowPricingTool.priceAtomic === 2000);
ok("description length", workflowPricingTool.description.length <= 500);
ok("description has slug", workflowPricingTool.description.includes("x402-workflow-pricing"));
ok("required 4", workflowPricingTool.required.length === 4);
ok("exampleQuery strings", Object.values(workflowPricingTool.exampleQuery).every((x) => typeof x === "string"));

ok("bad steps", workflowPricingTool.validate({ ...base, steps_count: 0 }).error === "STEPS_COUNT_INVALID (integer >= 1)");
ok("bad minutes", workflowPricingTool.validate({ ...base, manual_minutes_saved_per_run: -2 }).error === "MINUTES_SAVED_INVALID (positive number)");
ok("bad runs", workflowPricingTool.validate({ ...base, runs_per_month: 0 }).error === "RUNS_PER_MONTH_INVALID (integer >= 1)");
ok("bad hourly", workflowPricingTool.validate({ ...base, human_hourly_usd: 0 }).error === "HUMAN_HOURLY_INVALID (positive number)");
ok("bad fee", workflowPricingTool.validate({ ...base, platform_fee_pct: 50 }).error === "PLATFORM_FEE_INVALID (number 0-30)");
ok("bad margin", workflowPricingTool.validate({ ...base, target_margin_pct: 5 }).error === "TARGET_MARGIN_INVALID (number 10-80)");
ok("valid passes", workflowPricingTool.validate(base).ok === true);
ok("defaults applied", workflowPricingTool.validate({ steps_count: "1", manual_minutes_saved_per_run: "5", runs_per_month: "10", human_hourly_usd: "30" }).value.platform_fee_pct === 5);

// fixture: 12/60*45 = 9.00 saved; floor 9*(1-0.6)=3.60; fee .18; net 3.42; monthly 3078
const r = workflowPrice(base);
ok("saved value", r.saved_value_per_run_usd === 9);
ok("floor", r.price_floor_usd === 3.6);
ok("net per run", r.net_per_run_usd === 3.42);
ok("monthly net", r.monthly_net_usd === 3078);
ok("price_it", r.verdict === "price_it");

ok("under_priced branch", workflowPrice({ steps_count: 2, manual_minutes_saved_per_run: 1, runs_per_month: 20, human_hourly_usd: 30, platform_fee_pct: 5, target_margin_pct: 60 }).verdict === "under_priced"); // saved .5, floor .2, net .19, monthly 3.8
ok("skip branch", workflowPrice({ steps_count: 2, manual_minutes_saved_per_run: 0.001, runs_per_month: 100, human_hourly_usd: 30, platform_fee_pct: 30, target_margin_pct: 10 }).verdict === "skip"); // saved .0005, floor .00045, net .000315 < 0.002

ok("headline format", r.headline.startsWith("price_it:"));
ok("money_note present", r.money_note.length > 20);
ok("action present", r.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
