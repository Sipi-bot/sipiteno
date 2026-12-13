// tests-x402/test-spend-guard-roi.mjs — offline checks for x402-spend-guard-roi
import { spendGuardRoi, spendGuardVerdict, spendGuardRoiTool } from "../api/_lib/x402tools/x402-spend-guard-roi.mjs";

const base = {
  monthly_card_spend_usd: 60000,
  tx_count: 450,
  overspend_pct: 6,
  policy_breach_cost_usd: 40,
  finance_hours_saved_pct: 35,
  finance_hours_per_month: 40,
  finance_hourly_usd: 45,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", spendGuardRoiTool.slug === "x402-spend-guard-roi");
ok("priceAtomic", spendGuardRoiTool.priceAtomic === 2000);
ok("priceLabel", spendGuardRoiTool.priceLabel === "0.002");
ok("description length <= 450", spendGuardRoiTool.description.length <= 450);
ok("description has slug", spendGuardRoiTool.description.includes("x402-spend-guard-roi"));
ok("required two", spendGuardRoiTool.required.length === 2 && spendGuardRoiTool.required.includes("monthly_card_spend_usd") && spendGuardRoiTool.required.includes("tx_count"));
ok("exampleQuery all strings", Object.values(spendGuardRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing spend", spendGuardRoiTool.validate({ tx_count: "450" }).error === "MONTHLY_CARD_SPEND_USD_REQUIRED");
ok("missing tx", spendGuardRoiTool.validate({ monthly_card_spend_usd: "60000" }).error === "TX_COUNT_REQUIRED");
ok("zero spend", spendGuardRoiTool.validate({ ...base, monthly_card_spend_usd: 0 }).error === "MONTHLY_CARD_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("negative spend", spendGuardRoiTool.validate({ ...base, monthly_card_spend_usd: -100 }).error === "MONTHLY_CARD_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("zero tx", spendGuardRoiTool.validate({ ...base, tx_count: 0 }).error === "TX_COUNT_INVALID (INTEGER >= 1)");
ok("negative tx", spendGuardRoiTool.validate({ ...base, tx_count: -3 }).error === "TX_COUNT_INVALID (INTEGER >= 1)");
ok("tx non-integer", spendGuardRoiTool.validate({ ...base, tx_count: 12.5 }).error === "TX_COUNT_INVALID (INTEGER >= 1)");
ok("overspend > 100", spendGuardRoiTool.validate({ ...base, overspend_pct: 120 }).error === "OVERSPEND_PCT_INVALID (NUMBER 0-100)");
ok("overspend negative", spendGuardRoiTool.validate({ ...base, overspend_pct: -1 }).error === "OVERSPEND_PCT_INVALID (NUMBER 0-100)");
ok("breach cost negative", spendGuardRoiTool.validate({ ...base, policy_breach_cost_usd: -5 }).error === "POLICY_BREACH_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("saved pct > 100", spendGuardRoiTool.validate({ ...base, finance_hours_saved_pct: 101 }).error === "FINANCE_HOURS_SAVED_PCT_INVALID (NUMBER 0-100)");
ok("hours negative", spendGuardRoiTool.validate({ ...base, finance_hours_per_month: -2 }).error === "FINANCE_HOURS_PER_MONTH_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly negative", spendGuardRoiTool.validate({ ...base, finance_hourly_usd: -1 }).error === "FINANCE_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", spendGuardRoiTool.validate(base).ok === true);
ok("strings coerced", spendGuardRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.tx_count === 450);

// defaults
const defaults = spendGuardRoiTool.validate({ monthly_card_spend_usd: "60000", tx_count: "450" }).value;
ok("default overspend 6", defaults.overspend_pct === 6);
ok("default breach cost 40", defaults.policy_breach_cost_usd === 40);
ok("default saved pct 35", defaults.finance_hours_saved_pct === 35);
ok("default hours 40", defaults.finance_hours_per_month === 40);
ok("default hourly 45", defaults.finance_hourly_usd === 45);

// hand fixture: breaches = ceil(450*6/100) = 27; breach 1080; time 40*0.35*45 = 630;
// leakage 60000*0.015 = 900; total 2610; roi 4.35 -> r1 4.4 (pilot_guard)
const r = spendGuardRoi(base);
ok("breaches 27 (ceil)", r.breaches === 27);
ok("breach_cost 1080", r.breach_cost_usd === 1080);
ok("time_saved 630", r.time_saved_usd === 630);
ok("leakage 900", r.leakage_stopped_usd === 900);
ok("total 2610", r.total_monthly_saving_usd === 2610);
ok("roi 4.4", r.roi_pct === 4.4);
ok("fixture verdict pilot_guard", r.verdict === "pilot_guard");
ok("headline mentions 4.4%", r.headline.includes("4.4%"));
ok("money_note thin saving", r.money_note.includes("pilot"));

// ceil edge: tx 101 * 10% = 10.1 -> 11 breaches
const ceilCase = spendGuardRoi({ ...base, tx_count: 101, overspend_pct: 10 });
ok("ceil 10.1 -> 11 breaches", ceilCase.breaches === 11);

// zero overspend: zero breaches, saving = time + leakage only
const noBreach = spendGuardRoi({ ...base, overspend_pct: 0 });
ok("overspend 0 -> 0 breaches", noBreach.breaches === 0);
ok("overspend 0 -> breach cost 0", noBreach.breach_cost_usd === 0);
ok("overspend 0 total 1530", noBreach.total_monthly_saving_usd === 1530);

// verdict branches
ok("deploy branch", spendGuardVerdict(5) === "deploy_guard");
ok("deploy branch above", spendGuardVerdict(15.8) === "deploy_guard");
ok("pilot branch at 2", spendGuardVerdict(2) === "pilot_guard");
ok("not worth branch below 2", spendGuardVerdict(1.9) === "not_worth_it");

// live branch fixtures: overspend 20 -> breaches 20*40=800, total 800+630+150=1580, roi 15.8
const deploy = spendGuardRoi({ ...base, monthly_card_spend_usd: 10000, tx_count: 100, overspend_pct: 20 });
ok("deploy roi 15.8", deploy.roi_pct === 15.8);
ok("deploy verdict", deploy.verdict === "deploy_guard");

// not_worth_it: spend 200000, 1 tx, 0.5% over -> breach 40, total 3000+630+40=3670, roi 1.8
const notWorth = spendGuardRoi({ ...base, monthly_card_spend_usd: 200000, tx_count: 1, overspend_pct: 0.5 });
ok("not_worth roi 1.8", notWorth.roi_pct === 1.8);
ok("not_worth verdict", notWorth.verdict === "not_worth_it");
ok("not_worth money_note", notWorth.money_note.includes("leakage"));

// zero finance hours: time_saved collapses to 0
const noHours = spendGuardRoi({ ...base, finance_hours_per_month: 0 });
ok("zero hours -> time_saved 0", noHours.time_saved_usd === 0);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(spendGuardRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in spendGuardRoiTool.outputExample));
ok("outputExample numbers are numbers", ["breaches", "breach_cost_usd", "time_saved_usd", "leakage_stopped_usd", "total_monthly_saving_usd", "roi_pct"].every((k) => typeof spendGuardRoiTool.outputExample[k] === "number"));
const exampleRun = await spendGuardRoiTool.run(spendGuardRoiTool.validate(spendGuardRoiTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === spendGuardRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
