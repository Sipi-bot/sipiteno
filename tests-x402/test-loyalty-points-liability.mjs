// tests-x402/test-loyalty-points-liability.mjs — offline checks for x402-loyalty-points-liability
import { loyaltyPointsLiability, loyaltyVerdict, loyaltyPointsLiabilityTool } from "../api/_lib/x402tools/x402-loyalty-points-liability.mjs";

const base = {
  active_members: 5000,
  avg_points_per_member: 850,
  point_value_usd: 0.01,
  redemption_rate_pct: 45,
  program_cost_monthly_usd: 0,
  revenue_monthly_usd: 0,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", loyaltyPointsLiabilityTool.slug === "x402-loyalty-points-liability");
ok("path", loyaltyPointsLiabilityTool.path === "/api/x402/x402-loyalty-points-liability");
ok("priceAtomic", loyaltyPointsLiabilityTool.priceAtomic === 2000);
ok("priceLabel", loyaltyPointsLiabilityTool.priceLabel === "0.002");
ok("description length <= 500", loyaltyPointsLiabilityTool.description.length <= 500);
ok("description has slug", loyaltyPointsLiabilityTool.description.includes("x402-loyalty-points-liability"));
ok("required triple", loyaltyPointsLiabilityTool.required.length === 3 && loyaltyPointsLiabilityTool.required.includes("active_members") && loyaltyPointsLiabilityTool.required.includes("avg_points_per_member") && loyaltyPointsLiabilityTool.required.includes("point_value_usd"));
ok("exampleQuery all strings", Object.values(loyaltyPointsLiabilityTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all required", loyaltyPointsLiabilityTool.required.every((k) => k in loyaltyPointsLiabilityTool.exampleQuery));

// validate errors
ok("missing members", loyaltyPointsLiabilityTool.validate({}).error === "ACTIVE_MEMBERS_REQUIRED");
ok("blank members", loyaltyPointsLiabilityTool.validate({ active_members: " " }).error === "ACTIVE_MEMBERS_REQUIRED");
ok("members zero", loyaltyPointsLiabilityTool.validate({ ...base, active_members: 0 }).error === "ACTIVE_MEMBERS_INVALID (INTEGER >= 1)");
ok("members negative", loyaltyPointsLiabilityTool.validate({ ...base, active_members: -5 }).error === "ACTIVE_MEMBERS_INVALID (INTEGER >= 1)");
ok("members non-integer", loyaltyPointsLiabilityTool.validate({ ...base, active_members: 1.5 }).error === "ACTIVE_MEMBERS_INVALID (INTEGER >= 1)");
ok("missing points", loyaltyPointsLiabilityTool.validate({ active_members: 100 }).error === "AVG_POINTS_PER_MEMBER_REQUIRED");
ok("points zero", loyaltyPointsLiabilityTool.validate({ ...base, avg_points_per_member: 0 }).error === "AVG_POINTS_PER_MEMBER_INVALID (POSITIVE NUMBER)");
ok("points negative", loyaltyPointsLiabilityTool.validate({ ...base, avg_points_per_member: -850 }).error === "AVG_POINTS_PER_MEMBER_INVALID (POSITIVE NUMBER)");
ok("missing point value", loyaltyPointsLiabilityTool.validate({ active_members: 100, avg_points_per_member: 10 }).error === "POINT_VALUE_USD_REQUIRED");
ok("point value zero", loyaltyPointsLiabilityTool.validate({ ...base, point_value_usd: 0 }).error === "POINT_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("redemption rate 100 rejected", loyaltyPointsLiabilityTool.validate({ ...base, redemption_rate_pct: 100 }).error === "REDEMPTION_RATE_PCT_INVALID (NUMBER > 0 AND < 100)");
ok("redemption rate 0 rejected", loyaltyPointsLiabilityTool.validate({ ...base, redemption_rate_pct: 0 }).error === "REDEMPTION_RATE_PCT_INVALID (NUMBER > 0 AND < 100)");
ok("redemption rate negative rejected", loyaltyPointsLiabilityTool.validate({ ...base, redemption_rate_pct: -45 }).error === "REDEMPTION_RATE_PCT_INVALID (NUMBER > 0 AND < 100)");
ok("program cost negative rejected", loyaltyPointsLiabilityTool.validate({ ...base, program_cost_monthly_usd: -1 }).error === "PROGRAM_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("revenue negative rejected", loyaltyPointsLiabilityTool.validate({ ...base, revenue_monthly_usd: -1 }).error === "REVENUE_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", loyaltyPointsLiabilityTool.validate(base).ok === true);
ok("strings coerced", loyaltyPointsLiabilityTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.active_members === 5000);

// defaults
const defaults = loyaltyPointsLiabilityTool.validate({ active_members: "100", avg_points_per_member: "500", point_value_usd: "0.01" }).value;
ok("default redemption 45", defaults.redemption_rate_pct === 45);
ok("default program cost 0", defaults.program_cost_monthly_usd === 0);
ok("default revenue 0", defaults.revenue_monthly_usd === 0);

// hand fixture: 5000*850*0.01 = 42500; redemption 45% -> 19125; breakage 23375
const r = loyaltyPointsLiability(base);
ok("total_liability 42500", r.total_liability_usd === 42500);
ok("expected_redemption 19125", r.expected_redemption_usd === 19125);
ok("breakage 23375", r.breakage_usd === 23375);
ok("breakage_pct 55", r.breakage_pct === 55);
ok("fixture verdict healthy_breakage", r.verdict === "healthy_breakage");
ok("headline mentions 42500", r.headline.includes("42500"));
ok("headline mentions 23375", r.headline.includes("23375"));
ok("money_note healthy zone", r.money_note.includes("10-70% healthy zone"));

// zero revenue guard: liability_pct_of_revenue must be null
ok("zero revenue -> null share", r.liability_pct_of_revenue === null);

// revenue share: liability 42500 vs revenue 100000 -> 42.5%
const withRev = loyaltyPointsLiability({ ...base, revenue_monthly_usd: 100000 });
ok("share 42.5", withRev.liability_pct_of_revenue === 42.5);
ok("share < 100 guard", withRev.liability_pct_of_revenue < 100);

// verdict boundaries at 9 / 10 / 71
ok("boundary 9 dead", loyaltyVerdict(9) === "dead_program");
ok("boundary 10 healthy", loyaltyVerdict(10) === "healthy_breakage");
ok("boundary 71 creep", loyaltyVerdict(71) === "points_creep");
ok("boundary 70 healthy", loyaltyVerdict(70) === "healthy_breakage");

// dead_program branch: redemption 5%
const dead = loyaltyPointsLiability({ ...base, redemption_rate_pct: 5 });
ok("dead verdict", dead.verdict === "dead_program");
ok("dead redemption 2125", dead.expected_redemption_usd === 2125);
ok("dead breakage 40375", dead.breakage_usd === 40375);
ok("dead breakage_pct 95", dead.breakage_pct === 95);
ok("dead money_note optics", dead.money_note.includes("accounting optics"));

// points_creep branch: redemption 85%
const creep = loyaltyPointsLiability({ ...base, redemption_rate_pct: 85 });
ok("creep verdict", creep.verdict === "points_creep");
ok("creep redemption 36125", creep.expected_redemption_usd === 36125);
ok("creep breakage 6375", creep.breakage_usd === 6375);
ok("creep money_note cash-flow", creep.money_note.includes("cash-flow risk"));
ok("creep action taper", creep.action.includes("taper"));

// rounding: 1234 members x 777.7 points x 0.013 USD -> r2 = 12475.86; redemption 33.3%
const rounding = loyaltyPointsLiability({ active_members: 1234, avg_points_per_member: 777.7, point_value_usd: 0.013, redemption_rate_pct: 33.3, revenue_monthly_usd: 9999.99 });
ok("rounding total_liability", rounding.total_liability_usd === 12475.86);
ok("rounding expected_redemption", rounding.expected_redemption_usd === 4154.46);
ok("rounding breakage", rounding.breakage_usd === 8321.4);
ok("rounding breakage_pct r4", rounding.breakage_pct === 66.7);
ok("rounding share r2", rounding.liability_pct_of_revenue === 124.76);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(loyaltyPointsLiabilityTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in loyaltyPointsLiabilityTool.outputExample));
ok("outputExample numbers are numbers", ["total_liability_usd", "expected_redemption_usd", "breakage_usd", "breakage_pct"].every((k) => typeof loyaltyPointsLiabilityTool.outputExample[k] === "number"));
const exampleRun = await loyaltyPointsLiabilityTool.run(loyaltyPointsLiabilityTool.validate(loyaltyPointsLiabilityTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === loyaltyPointsLiabilityTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action is re-run trigger", typeof exampleRun.action === "string" && exampleRun.action.includes("re-run"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
