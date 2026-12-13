// tests-x402/test-uptime-sla-credit.mjs — offline checks for x402-uptime-sla-credit
import { uptimeSlaCredit, slaVerdict, uptimeSlaCreditTool } from "../api/_lib/x402tools/x402-uptime-sla-credit.mjs";

const base = {
  monthly_revenue_usd: 50000,
  actual_uptime_pct: 99.72,
  sla_uptime_commitment_pct: 99.9,
  credit_multiplier: 2,
  churn_from_downtime_pct: 2,
  clv_share_pct: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", uptimeSlaCreditTool.slug === "x402-uptime-sla-credit");
ok("path", uptimeSlaCreditTool.path === "/api/x402/x402-uptime-sla-credit");
ok("priceAtomic", uptimeSlaCreditTool.priceAtomic === 2000);
ok("priceLabel", uptimeSlaCreditTool.priceLabel === "0.002");
ok("description length <= 500", uptimeSlaCreditTool.description.length <= 500);
ok("description has slug", uptimeSlaCreditTool.description.includes("x402-uptime-sla-credit"));
ok("required pair", uptimeSlaCreditTool.required.length === 2 && uptimeSlaCreditTool.required.includes("monthly_revenue_usd") && uptimeSlaCreditTool.required.includes("actual_uptime_pct"));
ok("exampleQuery all strings", Object.values(uptimeSlaCreditTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing revenue", uptimeSlaCreditTool.validate({}).error === "MONTHLY_REVENUE_USD_REQUIRED");
ok("blank revenue", uptimeSlaCreditTool.validate({ monthly_revenue_usd: " " }).error === "MONTHLY_REVENUE_USD_REQUIRED");
ok("revenue zero", uptimeSlaCreditTool.validate({ ...base, monthly_revenue_usd: 0 }).error === "MONTHLY_REVENUE_USD_INVALID (POSITIVE NUMBER)");
ok("revenue negative", uptimeSlaCreditTool.validate({ ...base, monthly_revenue_usd: -50 }).error === "MONTHLY_REVENUE_USD_INVALID (POSITIVE NUMBER)");
ok("missing actual uptime", uptimeSlaCreditTool.validate({ monthly_revenue_usd: 50000 }).error === "ACTUAL_UPTIME_PCT_REQUIRED");
ok("actual uptime over 100", uptimeSlaCreditTool.validate({ ...base, actual_uptime_pct: 100.5 }).error === "ACTUAL_UPTIME_PCT_INVALID (NUMBER 0-100)");
ok("actual uptime negative", uptimeSlaCreditTool.validate({ ...base, actual_uptime_pct: -1 }).error === "ACTUAL_UPTIME_PCT_INVALID (NUMBER 0-100)");
ok("commitment over 100", uptimeSlaCreditTool.validate({ ...base, sla_uptime_commitment_pct: 101 }).error === "SLA_UPTIME_COMMITMENT_PCT_INVALID (NUMBER 0-100)");
ok("multiplier negative", uptimeSlaCreditTool.validate({ ...base, credit_multiplier: -2 }).error === "CREDIT_MULTIPLIER_INVALID (NON-NEGATIVE NUMBER)");
ok("churn over 100", uptimeSlaCreditTool.validate({ ...base, churn_from_downtime_pct: 120 }).error === "CHURN_FROM_DOWNTIME_PCT_INVALID (NUMBER 0-100)");
ok("clv negative", uptimeSlaCreditTool.validate({ ...base, clv_share_pct: -10 }).error === "CLV_SHARE_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", uptimeSlaCreditTool.validate(base).ok === true);
ok("strings coerced", uptimeSlaCreditTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_revenue_usd === 50000);

// defaults
const defaults = uptimeSlaCreditTool.validate({ monthly_revenue_usd: "10000", actual_uptime_pct: "99.99" }).value;
ok("default commitment 99.9", defaults.sla_uptime_commitment_pct === 99.9);
ok("default multiplier 2", defaults.credit_multiplier === 2);
ok("default churn 2", defaults.churn_from_downtime_pct === 2);
ok("default clv 10", defaults.clv_share_pct === 10);

// hand fixture: revenue 50k, commit 99.9, actual 99.72 -> downtime pct 0.28 =
// 120.96 min; 0.18 pts over = 77.76 min; credits 50000*2*0.28/100 = 280;
// churn 50000*2%*10 = 10000; breach
const r = uptimeSlaCredit(base);
ok("downtime_minutes 120.96", r.downtime_minutes === 120.96);
ok("minutes_over 77.76", r.minutes_over_commitment === 77.76);
ok("credit 280", r.credit_owed_usd === 280);
ok("churn risk 10000", r.churn_revenue_risk === 10000);
ok("total exposure 10280", r.total_exposure === 10280);
ok("fixture verdict sla_breach", r.verdict === "sla_breach");
ok("headline mentions 280", r.headline.includes("280"));
ok("money_note breach", r.money_note.includes("breach territory"));

// exact-commit guard: actual == commitment -> sla_fine, nothing owed
const exact = uptimeSlaCredit({ ...base, actual_uptime_pct: 99.9 });
ok("exact commit points_over 0", exact.minutes_over_commitment === 0);
ok("exact commit credit 0", exact.credit_owed_usd === 0);
ok("exact commit verdict sla_fine", exact.verdict === "sla_fine");
ok("exact commit still counts churn", exact.churn_revenue_risk > 0);
ok("exact commit exposure churn-only", exact.total_exposure === exact.churn_revenue_risk);

// better than commitment also fine
const better = uptimeSlaCredit({ ...base, actual_uptime_pct: 100 });
ok("perfect uptime credit 0", better.credit_owed_usd === 0);
ok("perfect uptime downtime 0", better.downtime_minutes === 0);
ok("perfect uptime verdict sla_fine", better.verdict === "sla_breach" ? false : better.verdict === "sla_fine");
ok("perfect uptime over 0", better.minutes_over_commitment === 0);

// pay_credits branch: over but under 0.1 pct points (0.05 over = 21.6 min)
const small = uptimeSlaCredit({ ...base, actual_uptime_pct: 99.85 });
ok("small miss verdict pay_credits", small.verdict === "pay_credits");
ok("small miss over 21.6 min", small.minutes_over_commitment === 21.6);
ok("small miss credit 150", small.credit_owed_usd === 150);
ok("small miss exposure credit+churn", small.total_exposure === 10150);
ok("small miss money_note breach line", small.money_note.includes("0.1 pct-point breach line"));

// 0.1 pct-point boundary: exactly 0.1 over -> breach, not pay_credits
const boundary = uptimeSlaCredit({ ...base, actual_uptime_pct: 99.8 });
ok("boundary 0.1 pts breach", boundary.verdict === "sla_breach");
ok("boundary over 43.2 min", boundary.minutes_over_commitment === 43.2);
ok("boundary credit 200", boundary.credit_owed_usd === 200);

// just under the boundary: 0.09 pts over -> pay_credits
const under = uptimeSlaCredit({ ...base, actual_uptime_pct: 99.81 });
ok("just under 0.1 pts pay_credits", under.verdict === "pay_credits");

// multiplier 0: credits zero out, churn unaffected
const noMult = uptimeSlaCredit({ ...base, credit_multiplier: 0 });
ok("multiplier 0 credit 0", noMult.credit_owed_usd === 0);
ok("multiplier 0 verdict still breach", noMult.verdict === "sla_breach");
ok("multiplier 0 churn kept", noMult.churn_revenue_risk === 10000);
ok("multiplier 0 exposure churn-only", noMult.total_exposure === 10000);

// churn/clv dials: zero churn or zero clv wipes the churn proxy
const noChurn = uptimeSlaCredit({ ...base, churn_from_downtime_pct: 0 });
ok("churn 0 wipes churn risk", noChurn.churn_revenue_risk === 0);
const noClv = uptimeSlaCredit({ ...base, clv_share_pct: 0 });
ok("clv 0 wipes churn risk", noClv.churn_revenue_risk === 0);
ok("clv 0 exposure credit-only", noClv.total_exposure === 280);

// rounding: revenue 12345.67, commit 99.95, actual 99.317 -> downtime pct
// 0.683 -> 295.06 min; 0.633 pts over -> 273.46 min; credit
// r2(12345.67*3*0.683/100)=252.96; churn r2(12345.67*0.04*7)=3456.79
const rounding = uptimeSlaCredit({ monthly_revenue_usd: 12345.67, sla_uptime_commitment_pct: 99.95, actual_uptime_pct: 99.317, credit_multiplier: 3, churn_from_downtime_pct: 4, clv_share_pct: 7 });
ok("rounding downtime_minutes", rounding.downtime_minutes === 295.06);
ok("rounding minutes_over", rounding.minutes_over_commitment === 273.46);
ok("rounding credit r2", rounding.credit_owed_usd === 252.96);
ok("rounding churn r2", rounding.churn_revenue_risk === 3456.79);
ok("rounding exposure r2", rounding.total_exposure === 3709.75);

// verdict helper boundaries
ok("verdict -1 sla_fine", slaVerdict(-1) === "sla_fine");
ok("verdict 0 sla_fine", slaVerdict(0) === "sla_fine");
ok("verdict 0.099 pay_credits", slaVerdict(0.099) === "pay_credits");
ok("verdict 0.1 sla_breach", slaVerdict(0.1) === "sla_breach");
ok("verdict 1 sla_breach", slaVerdict(1) === "sla_breach");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(uptimeSlaCreditTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in uptimeSlaCreditTool.outputExample));
ok("outputExample numbers are numbers", ["downtime_minutes", "minutes_over_commitment", "credit_owed_usd", "churn_revenue_risk", "total_exposure"].every((k) => typeof uptimeSlaCreditTool.outputExample[k] === "number"));
const exampleRun = await uptimeSlaCreditTool.run(uptimeSlaCreditTool.validate(uptimeSlaCreditTool.exampleQuery).value);
ok("example run matches outputExample", ["downtime_minutes", "minutes_over_commitment", "credit_owed_usd", "churn_revenue_risk", "total_exposure", "verdict"].every((k) => exampleRun[k] === uptimeSlaCreditTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
