// tests-x402/test-dunning-recovery-roi.mjs — offline checks for x402-dunning-recovery-roi
import { dunningRecoveryRoi, dunningVerdict, dunningRecoveryRoiTool } from "../api/_lib/x402tools/x402-dunning-recovery-roi.mjs";

const base = {
  failed_payments_count: 60,
  avg_failed_payment_usd: 85,
  dunning_recovery_rate_pct: 35,
  dunning_fee_per_attempt_usd: 0.05,
  attempts_per_failed_payment: 3,
  manual_chase_hours_monthly: 2,
  ops_hourly_usd: 35,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", dunningRecoveryRoiTool.slug === "x402-dunning-recovery-roi");
ok("path", dunningRecoveryRoiTool.path === "/api/x402/x402-dunning-recovery-roi");
ok("priceAtomic", dunningRecoveryRoiTool.priceAtomic === 2000);
ok("priceLabel", dunningRecoveryRoiTool.priceLabel === "0.002");
ok("description length <= 500", dunningRecoveryRoiTool.description.length <= 500);
ok("description has slug", dunningRecoveryRoiTool.description.includes("x402-dunning-recovery-roi"));
ok("required pair", dunningRecoveryRoiTool.required.length === 2 && dunningRecoveryRoiTool.required.includes("failed_payments_count") && dunningRecoveryRoiTool.required.includes("avg_failed_payment_usd"));
ok("exampleQuery all strings", Object.values(dunningRecoveryRoiTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all params", ["failed_payments_count", "avg_failed_payment_usd", "dunning_recovery_rate_pct", "dunning_fee_per_attempt_usd", "attempts_per_failed_payment", "manual_chase_hours_monthly", "ops_hourly_usd"].every((k) => k in dunningRecoveryRoiTool.exampleQuery));

// validate errors
ok("missing count", dunningRecoveryRoiTool.validate({}).error === "FAILED_PAYMENTS_COUNT_REQUIRED");
ok("blank count", dunningRecoveryRoiTool.validate({ failed_payments_count: " " }).error === "FAILED_PAYMENTS_COUNT_REQUIRED");
ok("count zero", dunningRecoveryRoiTool.validate({ ...base, failed_payments_count: 0 }).error === "FAILED_PAYMENTS_COUNT_INVALID (INTEGER >= 1)");
ok("count negative", dunningRecoveryRoiTool.validate({ ...base, failed_payments_count: -2 }).error === "FAILED_PAYMENTS_COUNT_INVALID (INTEGER >= 1)");
ok("count non-integer", dunningRecoveryRoiTool.validate({ ...base, failed_payments_count: 1.5 }).error === "FAILED_PAYMENTS_COUNT_INVALID (INTEGER >= 1)");
ok("missing avg", dunningRecoveryRoiTool.validate({ failed_payments_count: 60 }).error === "AVG_FAILED_PAYMENT_USD_REQUIRED");
ok("avg zero", dunningRecoveryRoiTool.validate({ ...base, avg_failed_payment_usd: 0 }).error === "AVG_FAILED_PAYMENT_USD_INVALID (POSITIVE NUMBER)");
ok("avg negative", dunningRecoveryRoiTool.validate({ ...base, avg_failed_payment_usd: -85 }).error === "AVG_FAILED_PAYMENT_USD_INVALID (POSITIVE NUMBER)");
ok("rate over 100", dunningRecoveryRoiTool.validate({ ...base, dunning_recovery_rate_pct: 101 }).error === "DUNNING_RECOVERY_RATE_PCT_INVALID (0-100 NUMBER)");
ok("rate negative", dunningRecoveryRoiTool.validate({ ...base, dunning_recovery_rate_pct: -1 }).error === "DUNNING_RECOVERY_RATE_PCT_INVALID (0-100 NUMBER)");
ok("fee negative", dunningRecoveryRoiTool.validate({ ...base, dunning_fee_per_attempt_usd: -0.05 }).error === "DUNNING_FEE_PER_ATTEMPT_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("attempts zero", dunningRecoveryRoiTool.validate({ ...base, attempts_per_failed_payment: 0 }).error === "ATTEMPTS_PER_FAILED_PAYMENT_INVALID (INTEGER >= 1)");
ok("attempts non-integer", dunningRecoveryRoiTool.validate({ ...base, attempts_per_failed_payment: 2.5 }).error === "ATTEMPTS_PER_FAILED_PAYMENT_INVALID (INTEGER >= 1)");
ok("hours negative", dunningRecoveryRoiTool.validate({ ...base, manual_chase_hours_monthly: -1 }).error === "MANUAL_CHASE_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly zero", dunningRecoveryRoiTool.validate({ ...base, ops_hourly_usd: 0 }).error === "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", dunningRecoveryRoiTool.validate(base).ok === true);
ok("strings coerced", dunningRecoveryRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.failed_payments_count === 60);

// defaults
const defaults = dunningRecoveryRoiTool.validate({ failed_payments_count: "10", avg_failed_payment_usd: "100" }).value;
ok("default rate 30", defaults.dunning_recovery_rate_pct === 30);
ok("default fee 0.05", defaults.dunning_fee_per_attempt_usd === 0.05);
ok("default attempts 3", defaults.attempts_per_failed_payment === 3);
ok("default hours 2", defaults.manual_chase_hours_monthly === 2);
ok("default hourly 35", defaults.ops_hourly_usd === 35);
ok("zero inputs honored", dunningRecoveryRoiTool.validate({ ...base, dunning_recovery_rate_pct: 0, manual_chase_hours_monthly: 0, dunning_fee_per_attempt_usd: 0 }).value.manual_chase_hours_monthly === 0);

// hand fixture: gross 60*85 = 5100; recovered 35% = 1785; fees 60*3*0.05 = 9;
// labor 2*35 = 70; net 1785-9-70 = 1706; per dollar r4(1706/5100) = 0.3345 (run_dunning)
const r = dunningRecoveryRoi(base);
ok("gross_recoverable 5100", r.gross_recoverable === 5100);
ok("recovered_usd 1785", r.recovered_usd === 1785);
ok("dunning_fee_cost 9", r.dunning_fee_cost === 9);
ok("labor_cost 70", r.labor_cost === 70);
ok("net_monthly 1706", r.net_monthly === 1706);
ok("net_per_failed_dollar 0.3345", r.net_per_failed_dollar === 0.3345);
ok("fixture verdict run_dunning", r.verdict === "run_dunning");
ok("headline mentions net 1706", r.headline.includes("1706"));
ok("headline mentions per dollar", r.headline.includes("0.3345"));
ok("headline format", r.headline.startsWith("run_dunning: 60 failed payments recover"));
ok("money_note run advice", r.money_note.includes("run the dunning sequence"));

// rounding: 37 * 41.33 = 1529.21 gross; 33% -> r2(504.6393) = 504.64;
// fees r2(37*3*0.05) = 5.55; labor 70; net 429.09; per r4(429.09/1529.21) = 0.2806
const rounding = dunningRecoveryRoi({ failed_payments_count: 37, avg_failed_payment_usd: 41.33, dunning_recovery_rate_pct: 33 });
ok("rounding gross", rounding.gross_recoverable === 1529.21);
ok("rounding recovered", rounding.recovered_usd === 504.64);
ok("rounding fee", rounding.dunning_fee_cost === 5.55);
ok("rounding net", rounding.net_monthly === 429.09);
ok("rounding per dollar r4", rounding.net_per_failed_dollar === 0.2806);

// verdict boundaries: net>0, rate 26 vs 24 straddles the 25 pct gate; 25 itself runs
ok("rate 26 run_dunning", dunningVerdict(100, 26) === "run_dunning");
ok("rate 24 tune_sequence", dunningVerdict(100, 24) === "tune_sequence");
ok("rate 25 run_dunning", dunningVerdict(100, 25) === "run_dunning");
ok("net 0 skip_dunning", dunningVerdict(0, 90) === "skip_dunning");
ok("net negative skip_dunning", dunningVerdict(-5, 90) === "skip_dunning");
const boundaryRun = dunningRecoveryRoi({ failed_payments_count: 10, avg_failed_payment_usd: 100, dunning_recovery_rate_pct: 26 });
const boundaryTune = dunningRecoveryRoi({ failed_payments_count: 10, avg_failed_payment_usd: 100, dunning_recovery_rate_pct: 24 });
ok("boundary 26 verdict", boundaryRun.verdict === "run_dunning" && boundaryRun.net_monthly === 188.5);
ok("boundary 24 verdict", boundaryTune.verdict === "tune_sequence" && boundaryTune.net_monthly === 168.5);
const netZero = dunningRecoveryRoi({ failed_payments_count: 10, avg_failed_payment_usd: 1, dunning_recovery_rate_pct: 15, manual_chase_hours_monthly: 0 });
ok("net exactly 0 skip", netZero.net_monthly === 0 && netZero.verdict === "skip_dunning");

// branch copy
ok("tune money_note mentions sequence", boundaryTune.money_note.includes("sequence"));
ok("skip money_note mentions write off", netZero.money_note.includes("writing the failed payments off"));
ok("skip headline format", netZero.headline.startsWith("skip_dunning: "));
ok("action is re-run trigger", [r.action, boundaryTune.action, netZero.action].every((a) => typeof a === "string" && a.includes("re-run")));

// zero count edge via direct compute (validate blocks it at the API edge)
const zero = dunningRecoveryRoi({ ...base, failed_payments_count: 0 });
ok("zero count no NaN gross", zero.gross_recoverable === 0);
ok("zero count no NaN per_dollar", Number.isFinite(zero.net_per_failed_dollar) && zero.net_per_failed_dollar === 0);
ok("zero count skip verdict", zero.verdict === "skip_dunning");

// outputExample matches schema + live run on exampleQuery (byte-identical)
const schemaKeys = Object.keys(dunningRecoveryRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in dunningRecoveryRoiTool.outputExample));
ok("outputExample numbers are numbers", ["gross_recoverable", "recovered_usd", "dunning_fee_cost", "labor_cost", "net_monthly", "net_per_failed_dollar"].every((k) => typeof dunningRecoveryRoiTool.outputExample[k] === "number"));
const exampleRun = await dunningRecoveryRoiTool.run(dunningRecoveryRoiTool.validate(dunningRecoveryRoiTool.exampleQuery).value);
ok("example run byte-identical to outputExample", JSON.stringify(exampleRun) === JSON.stringify(dunningRecoveryRoiTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
