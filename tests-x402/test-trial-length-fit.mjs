// tests-x402/test-trial-length-fit.mjs — offline checks for x402-trial-length-fit
import {
  trialLengthFit,
  trialVerdict,
  shortenSurvival,
  extensionMultiplier,
  BASELINE_TRIAL_DAYS,
  SHORTEN_TRIAL_DAYS,
  EXTENSION_LIFT_PER_DAY,
  EXTENSION_CAP_DAYS,
  trialLengthFitTool,
} from "../api/_lib/x402tools/x402-trial-length-fit.mjs";

const base = {
  trial_signups_monthly: 1000,
  trial_to_paid_pct_at_14d: 8,
  activation_day_median: 5,
  hosting_cost_per_trial_usd: 0.4,
  price_usd: 29,
  extend_days: 7,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", trialLengthFitTool.slug === "x402-trial-length-fit");
ok("path", trialLengthFitTool.path === "/api/x402/x402-trial-length-fit");
ok("priceAtomic", trialLengthFitTool.priceAtomic === 2000);
ok("priceLabel", trialLengthFitTool.priceLabel === "0.002");
ok("description length <= 500", trialLengthFitTool.description.length <= 500);
ok("description has slug", trialLengthFitTool.description.includes("x402-trial-length-fit"));
ok("required pair", trialLengthFitTool.required.length === 2 && trialLengthFitTool.required.includes("trial_signups_monthly") && trialLengthFitTool.required.includes("hosting_cost_per_trial_usd"));
ok("exampleQuery all strings", Object.values(trialLengthFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all 6 inputs", ["trial_signups_monthly", "trial_to_paid_pct_at_14d", "activation_day_median", "hosting_cost_per_trial_usd", "price_usd", "extend_days"].every((k) => k in trialLengthFitTool.exampleQuery));
ok("documented constants exported", BASELINE_TRIAL_DAYS === 14 && SHORTEN_TRIAL_DAYS === 7 && EXTENSION_LIFT_PER_DAY === 0.06 && EXTENSION_CAP_DAYS === 14);

// validate errors
ok("missing signups", trialLengthFitTool.validate({}).error === "TRIAL_SIGNUPS_MONTHLY_REQUIRED");
ok("blank signups", trialLengthFitTool.validate({ trial_signups_monthly: " " }).error === "TRIAL_SIGNUPS_MONTHLY_REQUIRED");
ok("signups zero", trialLengthFitTool.validate({ ...base, trial_signups_monthly: 0 }).error === "TRIAL_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("signups negative", trialLengthFitTool.validate({ ...base, trial_signups_monthly: -3 }).error === "TRIAL_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("signups non-integer", trialLengthFitTool.validate({ ...base, trial_signups_monthly: 2.5 }).error === "TRIAL_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing hosting", trialLengthFitTool.validate({ trial_signups_monthly: 1000 }).error === "HOSTING_COST_PER_TRIAL_USD_REQUIRED");
ok("hosting negative", trialLengthFitTool.validate({ ...base, hosting_cost_per_trial_usd: -0.4 }).error === "HOSTING_COST_PER_TRIAL_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("hosting NaN", trialLengthFitTool.validate({ ...base, hosting_cost_per_trial_usd: "abc" }).error === "HOSTING_COST_PER_TRIAL_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("pct negative", trialLengthFitTool.validate({ ...base, trial_to_paid_pct_at_14d: -1 }).error === "TRIAL_TO_PAID_PCT_AT_14D_INVALID (NUMBER 0..100)");
ok("pct over 100", trialLengthFitTool.validate({ ...base, trial_to_paid_pct_at_14d: 120 }).error === "TRIAL_TO_PAID_PCT_AT_14D_INVALID (NUMBER 0..100)");
ok("median zero", trialLengthFitTool.validate({ ...base, activation_day_median: 0 }).error === "ACTIVATION_DAY_MEDIAN_INVALID (POSITIVE NUMBER)");
ok("median negative", trialLengthFitTool.validate({ ...base, activation_day_median: -4 }).error === "ACTIVATION_DAY_MEDIAN_INVALID (POSITIVE NUMBER)");
ok("price zero", trialLengthFitTool.validate({ ...base, price_usd: 0 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", trialLengthFitTool.validate({ ...base, price_usd: -29 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("extend zero", trialLengthFitTool.validate({ ...base, extend_days: 0 }).error === "EXTEND_DAYS_INVALID (INTEGER 1..30)");
ok("extend 31", trialLengthFitTool.validate({ ...base, extend_days: 31 }).error === "EXTEND_DAYS_INVALID (INTEGER 1..30)");
ok("extend non-integer", trialLengthFitTool.validate({ ...base, extend_days: 2.5 }).error === "EXTEND_DAYS_INVALID (INTEGER 1..30)");
ok("valid passes", trialLengthFitTool.validate(base).ok === true);
ok("strings coerced", trialLengthFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.trial_signups_monthly === 1000);
ok("hosting zero allowed", trialLengthFitTool.validate({ ...base, hosting_cost_per_trial_usd: 0 }).ok === true);

// defaults
const defaults = trialLengthFitTool.validate({ trial_signups_monthly: "500", hosting_cost_per_trial_usd: "0.2" }).value;
ok("default pct 8", defaults.trial_to_paid_pct_at_14d === 8);
ok("default median 5", defaults.activation_day_median === 5);
ok("default price 29", defaults.price_usd === 29);
ok("default extend 7", defaults.extend_days === 7);
ok("default hosting kept", defaults.hosting_cost_per_trial_usd === 0.2);

// pure helpers
ok("survival 1 when median <= 7", shortenSurvival(5) === 1);
ok("survival boundary median 7", shortenSurvival(7) === 1);
ok("survival drops past 7", shortenSurvival(14) === 0.5);
ok("survival caps at min 1", shortenSurvival(3, 7) === 1);
ok("survival garbage input -> 1", shortenSurvival("abc") === 1);
ok("multiplier at 0 days", extensionMultiplier(0) === 1);
ok("multiplier at 7 days", extensionMultiplier(7) === 1.42);
ok("multiplier caps at 14 days", extensionMultiplier(30) === 1 + 0.06 * 14);
ok("multiplier garbage -> 1", extensionMultiplier("abc") === 1);

// hand fixture: signups 1000, pct 8, median 5 (survives everything), hosting 0.4,
// price 29, extend 7. keep: 80 paid, 2320 revenue, 400 hosting, net 1920.
// shorten: pct 8 (median 5 < 7), hosting 200, net 2120. extend: mult 1.42 ->
// pct 11.36, 113.6 paid, 3294.4 revenue, hosting 600, net 2694.4 -> extend_trial.
const r = trialLengthFit(base);
ok("fixture signups", r.trial_signups_monthly === 1000);
ok("fixture baseline_trial_days 14", r.baseline_trial_days === 14);
ok("fixture shorten_trial_days 7", r.shorten_trial_days === 7);
ok("fixture extend_trial_days 21", r.extend_trial_days === 21);
ok("fixture baseline_conversions 80", r.baseline_conversions === 80);
ok("fixture baseline_revenue 2320", r.baseline_revenue_usd === 2320);
ok("fixture baseline_hosting 400", r.baseline_hosting_usd === 400);
ok("fixture baseline_net 1920", r.baseline_net_usd === 1920);
ok("fixture shorten_pct 8", r.shorten_conversion_pct === 8);
ok("fixture shorten_conversions 80", r.shorten_conversions === 80);
ok("fixture shorten_net 2120", r.shorten_net_usd === 2120);
ok("fixture net_gain_shorten 200", r.net_gain_shorten_usd === 200);
ok("fixture extend_pct 11.36", r.extend_conversion_pct === 11.36);
ok("fixture extend_conversions 113.6", r.extend_conversions === 113.6);
ok("fixture extend_net 2694.4", r.extend_net_usd === 2694.4);
ok("fixture net_gain_extend 774.4", r.net_gain_extend_usd === 774.4);
ok("fixture best_net", r.best_net_usd === 2694.4);
ok("fixture verdict extend_trial", r.verdict === "extend_trial");
ok("fixture headline mentions 2694.40", r.headline.includes("2694.40"));
ok("fixture money_note curve", r.money_note.includes("extension curve"));
ok("fixture action mentions 7 days", r.action.includes("7 days"));

// shorten branch: median 10 > 7 -> survival 0.7; hosting cost dominates.
// 2000 signups, pct 10, median 10, hosting 1.2, price 20, extend 5.
// keep: 200 paid, 4000 rev, 2400 hosting, net 1600. shorten: pct 7, 140 paid,
// 2800 rev, hosting 1200, net 1600... tie with keep, so push hosting up: hosting 2.
// keep: 4000-4000=0; shorten: pct 7, 140 paid, 2800 rev, hosting 2000, net 800 -> keep wins? No:
// use hosting 3: keep rev 4000 - 6000 = -2000; shorten 2800 - 3000 = -200 tie-break: shorten > keep -> shorten_trial
const shortenCase = trialLengthFit({ trial_signups_monthly: 2000, trial_to_paid_pct_at_14d: 10, activation_day_median: 10, hosting_cost_per_trial_usd: 3, price_usd: 20, extend_days: 5 });
ok("shorten pct 7", shortenCase.shorten_conversion_pct === 7);
ok("shorten hosting 3000", shortenCase.baseline_hosting_usd === 6000);
ok("shorten net -200 vs keep -2000", shortenCase.shorten_net_usd === -200 && shortenCase.baseline_net_usd === -2000);
ok("shorten verdict", shortenCase.verdict === "shorten_trial");
ok("shorten money_note tourists", shortenCase.money_note.includes("tourists"));
ok("shorten headline has 7-day", shortenCase.headline.includes("7-day"));

// keep_length branch: extension cannot cover its hosting, shorten destroys conversion.
// 1000 signups, pct 5, median 20 (survival 7/20 = 0.35), hosting 0.5, price 8, extend 2.
// keep: 50 paid, 400 rev, 500 hosting, net -100. shorten pct r2(5*0.35)=1.75 -> 17.5 paid,
// 140 rev, hosting 250, net -110. extend mult 1.12 -> pct 5.6 -> 56 paid, 448 rev,
// hosting r2(500*16/14)=571.43, net -123.43. keep (-100) beats both.
const keepCase = trialLengthFit({ trial_signups_monthly: 1000, trial_to_paid_pct_at_14d: 5, activation_day_median: 20, hosting_cost_per_trial_usd: 0.5, price_usd: 8, extend_days: 2 });
ok("keep shorten_pct 1.75", keepCase.shorten_conversion_pct === 1.75);
ok("keep extend_pct 5.6", keepCase.extend_conversion_pct === 5.6);
ok("keep nets", keepCase.baseline_net_usd === -100 && keepCase.shorten_net_usd === -110 && keepCase.extend_net_usd === -123.43);
ok("keep verdict", keepCase.verdict === "keep_length");

// verdict helper boundaries
ok("verdict tie all -> keep", trialVerdict(100, 100, 100) === "keep_length");
ok("verdict shorten beats both", trialVerdict(100, 150, 120) === "shorten_trial");
ok("verdict shorten tie extend -> shorten", trialVerdict(100, 150, 150) === "shorten_trial");
ok("verdict extend beats both", trialVerdict(100, 90, 130) === "extend_trial");
ok("verdict extend ties keep -> keep", trialVerdict(100, 90, 100) === "keep_length");

// zero-conversion guard: pct 0 -> nobody pays, smallest hosting wins
const zero = trialLengthFit({ ...base, trial_to_paid_pct_at_14d: 0 });
ok("zero conv all zero", zero.baseline_conversions === 0 && zero.shorten_conversions === 0 && zero.extend_conversions === 0);
ok("zero verdict shorten (least hosting)", zero.verdict === "shorten_trial");
ok("zero money_note activation", zero.money_note.includes("activation"));

// extension cap: extend_days 30 uses capped multiplier 1.84
const capped = trialLengthFit({ ...base, extend_days: 30 });
ok("cap extend_pct 14.72", capped.extend_conversion_pct === 14.72);
ok("cap extend_trial_days 44", capped.extend_trial_days === 44);
ok("cap extend_net 3011.66", capped.extend_net_usd === 3011.66);

// rounding: 1234 signups, pct 7.3, median 9 (survival 7/9), hosting 0.37, price 19, extend 4
// keep: r2(1234*7.3/100)=90.08 paid; rev r2(90.08*19)=1711.52; host r2(1234*0.37)=456.58; net 1254.94
// shorten pct r2(7.3*7/9)=5.68 -> r2(1234*5.68/100)=70.09 paid; rev 1331.71; host 228.29; net 1103.42
// extend mult 1.24 -> pct 9.05 -> 111.68 paid; rev 2121.92; host r2(1234*0.37*18/14)=587.03; net 1534.89
const rounding = trialLengthFit({ trial_signups_monthly: 1234, trial_to_paid_pct_at_14d: 7.3, activation_day_median: 9, hosting_cost_per_trial_usd: 0.37, price_usd: 19, extend_days: 4 });
ok("rounding baseline_conversions", rounding.baseline_conversions === 90.08);
ok("rounding baseline_net", rounding.baseline_net_usd === 1254.94);
ok("rounding shorten_pct", rounding.shorten_conversion_pct === 5.68);
ok("rounding shorten_net", rounding.shorten_net_usd === 1103.42);
ok("rounding extend_pct", rounding.extend_conversion_pct === 9.05);
ok("rounding extend_net", rounding.extend_net_usd === 1534.89);
ok("rounding verdict extend", rounding.verdict === "extend_trial");
ok("all numeric fields r2-safe", [rounding.baseline_revenue_usd, rounding.baseline_net_usd, rounding.extend_net_usd, rounding.shorten_net_usd, rounding.net_gain_extend_usd, rounding.net_gain_shorten_usd, rounding.best_net_usd].every((x) => Number.isFinite(x) && Math.abs(x * 100 - Math.round(x * 100)) < 1e-6));

// determinism: same input, same output (pure, no Date/random)
const rAgain = trialLengthFit(base);
ok("deterministic deep-equal", JSON.stringify(r) === JSON.stringify(rAgain));

// async run passthrough
const runOut = await trialLengthFitTool.run(trialLengthFitTool.validate(base).value);
ok("run matches pure fn", JSON.stringify(runOut) === JSON.stringify(r));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(trialLengthFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in trialLengthFitTool.outputExample) && Object.keys(trialLengthFitTool.outputExample).length === schemaKeys.length);
ok("schema required matches properties", trialLengthFitTool.outputSchema.required.length === schemaKeys.length && trialLengthFitTool.outputSchema.required.every((k) => k in trialLengthFitTool.outputSchema.properties));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => trialLengthFitTool.outputSchema.properties[k].type === "number").every((k) => typeof trialLengthFitTool.outputExample[k] === "number"));
ok("outputExample strings are strings", schemaKeys.filter((k) => trialLengthFitTool.outputSchema.properties[k].type === "string").every((k) => typeof trialLengthFitTool.outputExample[k] === "string"));
const exampleRun = await trialLengthFitTool.run(trialLengthFitTool.validate(trialLengthFitTool.exampleQuery).value);
ok("example run matches outputExample EXACTLY", JSON.stringify(exampleRun) === JSON.stringify(trialLengthFitTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money_note present", typeof exampleRun.money_note === "string" && exampleRun.money_note.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
