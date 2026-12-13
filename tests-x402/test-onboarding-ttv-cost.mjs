// tests-x402/test-onboarding-ttv-cost.mjs — offline checks for x402-onboarding-ttv-cost
import { onboardingTtvCost, onboardingPaybackVerdict, onboardingTtvCostTool } from "../api/_lib/x402tools/x402-onboarding-ttv-cost.mjs";

const base = {
  new_signups_monthly: 800,
  price_usd: 59,
  current_ttv_days: 14,
  churn_before_activation_pct: 30,
  engineer_days_usd: 25000,
  ttv_reduction_days: 7,
  churn_after_reduction_pct: 12,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", onboardingTtvCostTool.slug === "x402-onboarding-ttv-cost");
ok("path", onboardingTtvCostTool.path === "/api/x402/x402-onboarding-ttv-cost");
ok("priceAtomic", onboardingTtvCostTool.priceAtomic === 2000);
ok("priceLabel", onboardingTtvCostTool.priceLabel === "0.002");
ok("description length <= 500", onboardingTtvCostTool.description.length <= 500);
ok("description has slug", onboardingTtvCostTool.description.includes("x402-onboarding-ttv-cost"));
ok("required pair", onboardingTtvCostTool.required.length === 2 && onboardingTtvCostTool.required.includes("new_signups_monthly") && onboardingTtvCostTool.required.includes("price_usd"));
ok("exampleQuery all strings", Object.values(onboardingTtvCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all 7 params", ["new_signups_monthly", "price_usd", "current_ttv_days", "churn_before_activation_pct", "engineer_days_usd", "ttv_reduction_days", "churn_after_reduction_pct"].every((k) => k in onboardingTtvCostTool.exampleQuery));
ok("params documented for all 7", Object.keys(onboardingTtvCostTool.params).length === 7);

// validate errors
ok("missing signups", onboardingTtvCostTool.validate({}).error === "NEW_SIGNUPS_MONTHLY_REQUIRED");
ok("blank signups", onboardingTtvCostTool.validate({ new_signups_monthly: " " }).error === "NEW_SIGNUPS_MONTHLY_REQUIRED");
ok("signups zero", onboardingTtvCostTool.validate({ ...base, new_signups_monthly: 0 }).error === "NEW_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("signups negative", onboardingTtvCostTool.validate({ ...base, new_signups_monthly: -3 }).error === "NEW_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("signups non-integer", onboardingTtvCostTool.validate({ ...base, new_signups_monthly: 800.5 }).error === "NEW_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing price", onboardingTtvCostTool.validate({ new_signups_monthly: 800 }).error === "PRICE_USD_REQUIRED");
ok("price zero", onboardingTtvCostTool.validate({ ...base, price_usd: 0 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", onboardingTtvCostTool.validate({ ...base, price_usd: -59 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("ttv zero", onboardingTtvCostTool.validate({ ...base, current_ttv_days: 0 }).error === "CURRENT_TTV_DAYS_INVALID (POSITIVE NUMBER)");
ok("churn before negative", onboardingTtvCostTool.validate({ ...base, churn_before_activation_pct: -1 }).error === "CHURN_BEFORE_ACTIVATION_PCT_INVALID (NUMBER 0..100)");
ok("churn before over 100", onboardingTtvCostTool.validate({ ...base, churn_before_activation_pct: 120 }).error === "CHURN_BEFORE_ACTIVATION_PCT_INVALID (NUMBER 0..100)");
ok("engineer cost zero", onboardingTtvCostTool.validate({ ...base, engineer_days_usd: 0 }).error === "ENGINEER_DAYS_USD_INVALID (POSITIVE NUMBER)");
ok("cut negative", onboardingTtvCostTool.validate({ ...base, ttv_reduction_days: -2 }).error === "TTV_REDUCTION_DAYS_INVALID (NON-NEGATIVE NUMBER)");
ok("cut exceeds ttv", onboardingTtvCostTool.validate({ ...base, ttv_reduction_days: 20 }).error === "TTV_REDUCTION_DAYS_INVALID (CANNOT EXCEED CURRENT_TTV_DAYS)");
ok("cut equal to ttv allowed", onboardingTtvCostTool.validate({ ...base, ttv_reduction_days: 14 }).ok === true);
ok("churn after negative", onboardingTtvCostTool.validate({ ...base, churn_after_reduction_pct: -5 }).error === "CHURN_AFTER_REDUCTION_PCT_INVALID (NUMBER 0..100)");
ok("churn after over 100", onboardingTtvCostTool.validate({ ...base, churn_after_reduction_pct: 101 }).error === "CHURN_AFTER_REDUCTION_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", onboardingTtvCostTool.validate(base).ok === true);
ok("strings coerced", onboardingTtvCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.new_signups_monthly === 800);

// defaults
const defaults = onboardingTtvCostTool.validate({ new_signups_monthly: "1000", price_usd: "30" }).value;
ok("default ttv 7", defaults.current_ttv_days === 7);
ok("default churn before 20", defaults.churn_before_activation_pct === 20);
ok("default engineer cost 20000", defaults.engineer_days_usd === 20000);
ok("default cut 3", defaults.ttv_reduction_days === 3);
ok("default churn after 10", defaults.churn_after_reduction_pct === 10);

// hand fixture: 800 * 30% = 240 churning; 240*59 = 14160/mo; annual 169920;
// after: 800*12% = 96 churning, recovered 144 * 59 = 8496; ttv 14-7 = 7;
// payback r2(25000/8496) = r2(2.9427...) = 2.94 -> fund_rebuild
const r = onboardingTtvCost(base);
ok("signups_churning 240", r.signups_churning_monthly === 240);
ok("revenue_lost_monthly 14160", r.revenue_lost_monthly === 14160);
ok("revenue_lost_annual 169920", r.revenue_lost_annual === 169920);
ok("signups_recovered 144", r.signups_recovered_monthly === 144);
ok("revenue_recovered 8496", r.revenue_recovered_monthly === 8496);
ok("ttv_after 7", r.ttv_after_days === 7);
ok("payback 2.94", r.payback_months === 2.94);
ok("fixture verdict fund_rebuild", r.verdict === "fund_rebuild");
ok("headline mentions 14160.00", r.headline.includes("14160.00"));
ok("headline mentions 2.94", r.headline.includes("2.94"));
ok("money_note funded rebuild", r.money_note.includes("funded rebuild"));

// fix_concierge branch: same lift, costlier project
// 40000/8496 = 4.7080... -> 4.71 (inside 9, not inside 4)
const fix = onboardingTtvCost({ ...base, engineer_days_usd: 40000 });
ok("fix payback 4.71", fix.payback_months === 4.71);
ok("fix verdict fix_concierge", fix.verdict === "fix_concierge");
ok("fix money_note rent the fix", fix.money_note.includes("rent the fix"));
ok("fix headline inside 9", fix.headline.includes("(inside 9)"));

// leave_flow branch A: payback past the hurdle
// 80000/8496 = 9.4162... -> 9.42 > 9
const late = onboardingTtvCost({ ...base, engineer_days_usd: 80000 });
ok("late payback 9.42", late.payback_months === 9.42);
ok("late verdict leave_flow", late.verdict === "leave_flow");
ok("late money_note hurdle", late.money_note.includes("hurdle"));
ok("late headline past hurdle", late.headline.includes("past the 9-month hurdle"));

// leave_flow branch B: lift too thin - churn_after == churn_before
const thin = onboardingTtvCost({ ...base, churn_after_reduction_pct: 30 });
ok("thin recovered 0", thin.revenue_recovered_monthly === 0);
ok("thin payback 0", thin.payback_months === 0);
ok("thin verdict leave_flow", thin.verdict === "leave_flow");
ok("thin money_note zero lift", thin.money_note.includes("zero or negative"));

// leave_flow branch C: churn worsens (after > before) clamps to 0
const worse = onboardingTtvCost({ ...base, churn_after_reduction_pct: 45 });
ok("worse recovered 0", worse.revenue_recovered_monthly === 0);
ok("worse verdict leave_flow", worse.verdict === "leave_flow");
ok("worse signups_recovered 0", worse.signups_recovered_monthly === 0);

// zero pre-activation churn: nothing lost, nothing to recover
const noChurn = onboardingTtvCost({ ...base, churn_before_activation_pct: 0 });
ok("noChurn churning 0", noChurn.signups_churning_monthly === 0);
ok("noChurn lost 0", noChurn.revenue_lost_monthly === 0);
ok("noChurn annual 0", noChurn.revenue_lost_annual === 0);
ok("noChurn verdict leave_flow", noChurn.verdict === "leave_flow");

// 100% pre-activation churn: everything lost, full recovery if after < 100
const allChurn = onboardingTtvCost({ ...base, churn_before_activation_pct: 100, churn_after_reduction_pct: 25 });
ok("allChurn churning 800", allChurn.signups_churning_monthly === 800);
ok("allChurn lost 47200", allChurn.revenue_lost_monthly === 47200);
ok("allChurn recovered 600*59=35400", allChurn.revenue_recovered_monthly === 35400);
ok("allChurn payback r2(25000/35400)=0.71", allChurn.payback_months === 0.71);

// verdict helper boundaries
ok("boundary payback 4 -> fund_rebuild", onboardingPaybackVerdict(4, 100) === "fund_rebuild");
ok("boundary payback 4.01 -> fix_concierge", onboardingPaybackVerdict(4.01, 100) === "fix_concierge");
ok("boundary payback 9 -> fix_concierge", onboardingPaybackVerdict(9, 100) === "fix_concierge");
ok("boundary payback 9.01 -> leave_flow", onboardingPaybackVerdict(9.01, 100) === "leave_flow");
ok("boundary recovered 0 -> leave_flow", onboardingPaybackVerdict(1, 0) === "leave_flow");
ok("boundary recovered negative -> leave_flow", onboardingPaybackVerdict(1, -50) === "leave_flow");

// rounding with fractional inputs: 1234 signups, price 17.33, churn 12.5 -> 4.3
// churning r2(1234*12.5/100) = 154.25; lost r2(154.25*17.33) = 2673.15
// recovered r2(1234*8.2/100) = 101.19; rev r2(101.19*17.33) = 1753.62
// payback r2(9000/1753.62) = 5.13 -> fix_concierge
const rounding = onboardingTtvCost({ new_signups_monthly: 1234, price_usd: 17.33, current_ttv_days: 21, churn_before_activation_pct: 12.5, engineer_days_usd: 9000, ttv_reduction_days: 6.5, churn_after_reduction_pct: 4.3 });
ok("rounding churning 154.25", rounding.signups_churning_monthly === 154.25);
ok("rounding lost 2673.15", rounding.revenue_lost_monthly === 2673.15);
ok("rounding annual r2(32077.8)", rounding.revenue_lost_annual === 32077.8);
ok("rounding recovered signups 101.19", rounding.signups_recovered_monthly === 101.19);
ok("rounding recovered rev 1753.62", rounding.revenue_recovered_monthly === 1753.62);
ok("rounding ttv_after 14.5", rounding.ttv_after_days === 14.5);
ok("rounding payback 5.13", rounding.payback_months === 5.13);
ok("rounding verdict fix_concierge", rounding.verdict === "fix_concierge");

// cut larger than needed clamps ttv_after at 0 via validate, run clamps defensively
const fullCut = onboardingTtvCost({ ...base, ttv_reduction_days: 14 });
ok("full cut ttv_after 0", fullCut.ttv_after_days === 0);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(onboardingTtvCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in onboardingTtvCostTool.outputExample));
ok("schema keys match outputExample", Object.keys(onboardingTtvCostTool.outputExample).every((k) => schemaKeys.includes(k)));
ok("outputExample numbers are numbers", ["signups_churning_monthly", "revenue_lost_monthly", "revenue_lost_annual", "signups_recovered_monthly", "revenue_recovered_monthly", "ttv_after_days", "payback_months"].every((k) => typeof onboardingTtvCostTool.outputExample[k] === "number"));
const exampleRun = await onboardingTtvCostTool.run(onboardingTtvCostTool.validate(onboardingTtvCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", schemaKeys.every((k) => exampleRun[k] === onboardingTtvCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money_note CFO tone prefix", exampleRun.money_note.startsWith("onboarding ttv cost:"));

// determinism: same input twice, deep-equal output
const again = await onboardingTtvCostTool.run(onboardingTtvCostTool.validate(onboardingTtvCostTool.exampleQuery).value);
ok("deterministic run", JSON.stringify(exampleRun) === JSON.stringify(again));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
