// tests-x402/test-chargeback-fight-roi.mjs — offline checks for x402-chargeback-fight-roi
import { chargebackFightRoi, chargebackVerdict, chargebackFightRoiTool } from "../api/_lib/x402tools/x402-chargeback-fight-roi.mjs";

const base = {
  chargebacks_per_month: 8,
  avg_disputed_usd: 220,
  historical_win_rate_pct: 45,
  representment_fee_usd: 25,
  hours_per_case: 1.5,
  ops_hourly_usd: 35,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", chargebackFightRoiTool.slug === "x402-chargeback-fight-roi");
ok("path", chargebackFightRoiTool.path === "/api/x402/x402-chargeback-fight-roi");
ok("priceAtomic", chargebackFightRoiTool.priceAtomic === 2000);
ok("priceLabel", chargebackFightRoiTool.priceLabel === "0.002");
ok("description length <= 500", chargebackFightRoiTool.description.length <= 500);
ok("description has slug", chargebackFightRoiTool.description.includes("x402-chargeback-fight-roi"));
ok("required pair", chargebackFightRoiTool.required.length === 2 && chargebackFightRoiTool.required.includes("chargebacks_per_month") && chargebackFightRoiTool.required.includes("avg_disputed_usd"));
ok("exampleQuery all strings", Object.values(chargebackFightRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing count", chargebackFightRoiTool.validate({}).error === "CHARGEBACKS_PER_MONTH_REQUIRED");
ok("blank count", chargebackFightRoiTool.validate({ chargebacks_per_month: " " }).error === "CHARGEBACKS_PER_MONTH_REQUIRED");
ok("count zero", chargebackFightRoiTool.validate({ ...base, chargebacks_per_month: 0 }).error === "CHARGEBACKS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("count negative", chargebackFightRoiTool.validate({ ...base, chargebacks_per_month: -2 }).error === "CHARGEBACKS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("count non-integer", chargebackFightRoiTool.validate({ ...base, chargebacks_per_month: 1.5 }).error === "CHARGEBACKS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing avg disputed", chargebackFightRoiTool.validate({ chargebacks_per_month: 8 }).error === "AVG_DISPUTED_USD_REQUIRED");
ok("avg disputed zero", chargebackFightRoiTool.validate({ ...base, avg_disputed_usd: 0 }).error === "AVG_DISPUTED_USD_INVALID (POSITIVE NUMBER)");
ok("avg disputed negative", chargebackFightRoiTool.validate({ ...base, avg_disputed_usd: -220 }).error === "AVG_DISPUTED_USD_INVALID (POSITIVE NUMBER)");
ok("win rate > 100", chargebackFightRoiTool.validate({ ...base, historical_win_rate_pct: 101 }).error === "HISTORICAL_WIN_RATE_PCT_INVALID (NUMBER 0-100)");
ok("win rate negative", chargebackFightRoiTool.validate({ ...base, historical_win_rate_pct: -1 }).error === "HISTORICAL_WIN_RATE_PCT_INVALID (NUMBER 0-100)");
ok("fee negative", chargebackFightRoiTool.validate({ ...base, representment_fee_usd: -5 }).error === "REPRESENTMENT_FEE_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("hours negative", chargebackFightRoiTool.validate({ ...base, hours_per_case: -1 }).error === "HOURS_PER_CASE_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly zero", chargebackFightRoiTool.validate({ ...base, ops_hourly_usd: 0 }).error === "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", chargebackFightRoiTool.validate(base).ok === true);
ok("strings coerced", chargebackFightRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.chargebacks_per_month === 8);

// defaults
const defaults = chargebackFightRoiTool.validate({ chargebacks_per_month: "10", avg_disputed_usd: "120" }).value;
ok("default win rate 40", defaults.historical_win_rate_pct === 40);
ok("default fee 25", defaults.representment_fee_usd === 25);
ok("default hours 1.5", defaults.hours_per_case === 1.5);
ok("default hourly 35", defaults.ops_hourly_usd === 35);

// hand fixture: disputed 8*220 = 1760; recovered 1760*0.45 = 792;
// fees 8*25 = 200; labor 8*1.5*35 = 420; net 792-200-420 = 172; refund -1760 (fight_chargebacks)
const r = chargebackFightRoi(base);
ok("disputed_value 1760", r.disputed_value === 1760);
ok("expected_recovered 792", r.expected_recovered === 792);
ok("fight_cost_fees 200", r.fight_cost_fees === 200);
ok("fight_cost_labor 420", r.fight_cost_labor === 420);
ok("net_from_fighting 172", r.net_from_fighting === 172);
ok("auto_refund_net -1760", r.auto_refund_net === -1760);
ok("fixture verdict fight_chargebacks", r.verdict === "fight_chargebacks");
ok("money_note mentions write-off", r.money_note.includes("writing off"));
ok("action has re-run trigger", r.action.includes("re-run"));

// rounding: count 7, avg 41.33 -> disputed 289.31; win 33 -> recovered r2(95.4723)=95.47;
// fee 30 -> fees 210; hours 1.25, hourly 38 -> labor 332.5; net -447.03 <= refund -> auto_refund
const rounding = chargebackFightRoi({ chargebacks_per_month: 7, avg_disputed_usd: 41.33, historical_win_rate_pct: 33, representment_fee_usd: 30, hours_per_case: 1.25, ops_hourly_usd: 38 });
ok("rounding disputed_value", rounding.disputed_value === 289.31);
ok("rounding expected_recovered", rounding.expected_recovered === 95.47);
ok("rounding fight_cost_fees", rounding.fight_cost_fees === 210);
ok("rounding fight_cost_labor", rounding.fight_cost_labor === 332.5);
ok("rounding net_from_fighting", rounding.net_from_fighting === -447.03);
ok("rounding verdict auto_refund", rounding.verdict === "auto_refund");

// auto_refund branch: fees+labor eat everything even before comparing to refund
const refund = chargebackFightRoi({ chargebacks_per_month: 10, avg_disputed_usd: 10, historical_win_rate_pct: 40, representment_fee_usd: 25, hours_per_case: 1.5, ops_hourly_usd: 35 });
ok("auto_refund net negative", refund.net_from_fighting < 0);
ok("auto_refund net below refund net", refund.net_from_fighting <= refund.auto_refund_net);
ok("auto_refund verdict", refund.verdict === "auto_refund");
ok("auto_refund money_note", refund.money_note.includes("auto-refund"));

// prevent_instead branch: fighting nets positive but win rate under 30
const prevent = chargebackFightRoi({ chargebacks_per_month: 20, avg_disputed_usd: 500, historical_win_rate_pct: 25, representment_fee_usd: 25, hours_per_case: 1.5, ops_hourly_usd: 35 });
ok("prevent net positive", prevent.net_from_fighting > 0);
ok("prevent verdict", prevent.verdict === "prevent_instead");
ok("prevent money_note mentions prevention", prevent.money_note.includes("prevention"));
ok("prevent action mentions win rate 30", prevent.action.includes("30%"));

// verdict helper boundaries
ok("net below refund auto_refund", chargebackVerdict(-100, -50, 45) === "auto_refund");
ok("net equal refund auto_refund", chargebackVerdict(-50, -50, 45) === "auto_refund");
ok("win 29.99 prevent_instead", chargebackVerdict(10, -50, 29.99) === "prevent_instead");
ok("win exactly 30 fight_chargebacks", chargebackVerdict(10, -50, 30) === "fight_chargebacks");
ok("win 0 net positive prevent_instead", chargebackVerdict(1, -50, 0) === "prevent_instead");
ok("net negative but above refund fight", chargebackVerdict(-100, -1760, 45) === "fight_chargebacks");

// zero count edge via direct compute (validate blocks it at the API edge)
const zero = chargebackFightRoi({ ...base, chargebacks_per_month: 0 });
ok("zero count no NaN", Number.isFinite(zero.net_from_fighting) && Number.isFinite(zero.expected_recovered));
ok("zero count auto_refund verdict", zero.verdict === "auto_refund");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(chargebackFightRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in chargebackFightRoiTool.outputExample));
ok("outputExample numbers are numbers", ["disputed_value", "expected_recovered", "fight_cost_fees", "fight_cost_labor", "net_from_fighting", "auto_refund_net", "win_rate_pct"].every((k) => typeof chargebackFightRoiTool.outputExample[k] === "number"));
const exampleRun = await chargebackFightRoiTool.run(chargebackFightRoiTool.validate(chargebackFightRoiTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === chargebackFightRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("money_note non-trivial", typeof exampleRun.money_note === "string" && exampleRun.money_note.length > 40);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
