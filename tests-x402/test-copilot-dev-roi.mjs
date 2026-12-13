// tests-x402/test-copilot-dev-roi.mjs — offline checks for x402-copilot-dev-roi
import { copilotDevRoi, roiVerdict, copilotDevRoiTool } from "../api/_lib/x402tools/x402-copilot-dev-roi.mjs";

const base = {
  developers: 6,
  seat_cost_per_month_usd: 19,
  hours_saved_per_dev_month: 12,
  engineer_hourly_usd: 75,
  rework_pct: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", copilotDevRoiTool.slug === "x402-copilot-dev-roi");
ok("path", copilotDevRoiTool.path === "/api/x402/x402-copilot-dev-roi");
ok("priceAtomic", copilotDevRoiTool.priceAtomic === 2000);
ok("priceLabel", copilotDevRoiTool.priceLabel === "0.002");
ok("serviceName", copilotDevRoiTool.serviceName === "Sipiteno Copilot Dev ROI");
ok("tags", JSON.stringify(copilotDevRoiTool.tags) === JSON.stringify(["agent-tools", "microsaas-analog"]));
ok("description length <= 500", copilotDevRoiTool.description.length <= 500);
ok("description has slug", copilotDevRoiTool.description.includes("x402-copilot-dev-roi"));
ok("required four", copilotDevRoiTool.required.length === 4 && copilotDevRoiTool.required.includes("developers"));
ok("exampleQuery all strings", Object.values(copilotDevRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing developers", copilotDevRoiTool.validate({ seat_cost_per_month_usd: "19", hours_saved_per_dev_month: "12", engineer_hourly_usd: "75" }).error === "DEVELOPERS_REQUIRED");
ok("zero devs", copilotDevRoiTool.validate({ ...base, developers: 0 }).error === "DEVELOPERS_INVALID (INTEGER >= 1)");
ok("negative devs", copilotDevRoiTool.validate({ ...base, developers: -2 }).error === "DEVELOPERS_INVALID (INTEGER >= 1)");
ok("non-integer devs", copilotDevRoiTool.validate({ ...base, developers: 2.5 }).error === "DEVELOPERS_INVALID (INTEGER >= 1)");
ok("missing seat cost", copilotDevRoiTool.validate({ developers: "6", hours_saved_per_dev_month: "12", engineer_hourly_usd: "75" }).error === "SEAT_COST_PER_MONTH_USD_REQUIRED");
ok("seat cost negative", copilotDevRoiTool.validate({ ...base, seat_cost_per_month_usd: -1 }).error === "SEAT_COST_PER_MONTH_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("hours negative", copilotDevRoiTool.validate({ ...base, hours_saved_per_dev_month: -1 }).error === "HOURS_SAVED_PER_DEV_MONTH_INVALID (NON-NEGATIVE NUMBER)");
ok("missing hourly", copilotDevRoiTool.validate({ developers: "6", seat_cost_per_month_usd: "19", hours_saved_per_dev_month: "12" }).error === "ENGINEER_HOURLY_USD_REQUIRED");
ok("hourly zero", copilotDevRoiTool.validate({ ...base, engineer_hourly_usd: 0 }).error === "ENGINEER_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("rework negative", copilotDevRoiTool.validate({ ...base, rework_pct: -5 }).error === "REWORK_PCT_INVALID (NUMBER 0-100)");
ok("rework above 100", copilotDevRoiTool.validate({ ...base, rework_pct: 101 }).error === "REWORK_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", copilotDevRoiTool.validate(base).ok === true);
ok("strings coerced", copilotDevRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.developers === 6);

// defaults
const defaults = copilotDevRoiTool.validate({ developers: "6", seat_cost_per_month_usd: "19", hours_saved_per_dev_month: "12", engineer_hourly_usd: "75" }).value;
ok("default rework 10", defaults.rework_pct === 10);

// hand fixture: 6*19 = 114 license; 6*12*75*0.9 = 4860 saved; net 4746; roi 4163.2% (buy_seats)
const r = copilotDevRoi(base);
ok("license_cost 114", r.license_cost === 114);
ok("saved_usd 4860", r.saved_usd === 4860);
ok("net 4746", r.net === 4746);
ok("roi_pct 4163.2", r.roi_pct === 4163.2);
ok("fixture verdict buy_seats", r.verdict === "buy_seats");
ok("headline mentions 4163.2%", r.headline.includes("4163.2%"));

// rework math: same inputs, rework 0 -> saved 5400; rework 100 -> saved 0
const noRework = copilotDevRoi({ ...base, rework_pct: 0 });
ok("rework 0 saved 5400", noRework.saved_usd === 5400);
ok("rework 0 net 5286", noRework.net === 5286);
const allRework = copilotDevRoi({ ...base, rework_pct: 100 });
ok("rework 100 saved 0", allRework.saved_usd === 0);
ok("rework 100 net -114", allRework.net === -114);
ok("rework 100 roi negative", allRework.roi_pct === -100);

// all three verdicts end to end
// pilot: 1 dev, 10 seat, 5 hours, 50 hourly, rework 10 -> license 10, saved 225, net 215, roi 2150 -> buy
// tune pilot: 1 dev, 40 seat, 4 hours, 50 hourly, rework 50 -> license 40, saved 100, net 60, roi 150 -> buy
// pilot case: 1 dev, 100 seat, 2 hours, 50 hourly, rework 20 -> license 100, saved 80, net -20 -> skip
// pilot case: 1 dev, 100 seat, 2.6 hours, 50 hourly, rework 20 -> license 100, saved 104, net 4, roi 4 -> skip
// pilot case: 1 dev, 100 seat, 3 hours, 50 hourly, rework 20 -> license 100, saved 120, net 20, roi 20 -> skip
// pilot case: 1 dev, 100 seat, 3.3 hours, 50 hourly, rework 20 -> license 100, saved 132, net 32, roi 32 -> pilot
// buy case: 1 dev, 50 seat, 3.4 hours, 50 hourly, rework 20 -> license 50, saved 136, net 86, roi 172 -> buy
const pilot = copilotDevRoi({ developers: 1, seat_cost_per_month_usd: 100, hours_saved_per_dev_month: 3.3, engineer_hourly_usd: 50, rework_pct: 20 });
ok("pilot roi 32", pilot.roi_pct === 32);
ok("pilot verdict", pilot.verdict === "pilot_one_team");
const skip = copilotDevRoi({ developers: 1, seat_cost_per_month_usd: 100, hours_saved_per_dev_month: 3, engineer_hourly_usd: 50, rework_pct: 20 });
ok("skip roi 20", skip.roi_pct === 20);
ok("skip verdict", skip.verdict === "skip_licenses");
const buy = copilotDevRoi({ developers: 1, seat_cost_per_month_usd: 50, hours_saved_per_dev_month: 3.4, engineer_hourly_usd: 50, rework_pct: 20 });
ok("buy roi 172", buy.roi_pct === 172);
ok("buy verdict", buy.verdict === "buy_seats");

// verdict boundaries
ok("roi 25 pilot", roiVerdict(25) === "pilot_one_team");
ok("roi 100 buy", roiVerdict(100) === "buy_seats");
ok("roi 99.9 pilot", roiVerdict(99.9) === "pilot_one_team");
ok("roi 24.9 skip", roiVerdict(24.9) === "skip_licenses");

// zero license cost -> -1 sentinel
const freeSeats = copilotDevRoi({ ...base, seat_cost_per_month_usd: 0 });
ok("license 0", freeSeats.license_cost === 0);
ok("roi -1 sentinel", freeSeats.roi_pct === -1);
ok("zero license verdict skip_licenses (roi -1 sentinel is 'otherwise')", freeSeats.verdict === "skip_licenses");
ok("zero license headline label", freeSeats.headline.includes("no license spend"));

// hours > 80 sanity: 1 dev saving > 2 work-weeks/month still computes plausibly
const bigHours = copilotDevRoi({ developers: 1, seat_cost_per_month_usd: 40, hours_saved_per_dev_month: 90, engineer_hourly_usd: 60, rework_pct: 10 });
ok("hours 80+ license 40", bigHours.license_cost === 40);
ok("hours 80+ saved 4860", bigHours.saved_usd === 4860);
ok("hours 80+ net 4820", bigHours.net === 4820);
ok("hours 80+ roi 12050", bigHours.roi_pct === 12050);
ok("hours 80+ verdict buy_seats", bigHours.verdict === "buy_seats");
ok("hours 80+ headline has 4860.00", bigHours.headline.includes("4860.00"));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(copilotDevRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in copilotDevRoiTool.outputExample));
ok("outputExample numbers are numbers", ["license_cost", "saved_usd", "net", "roi_pct"].every((k) => typeof copilotDevRoiTool.outputExample[k] === "number"));
const exampleRun = await copilotDevRoiTool.run(copilotDevRoiTool.validate(copilotDevRoiTool.exampleQuery).value);
ok("example run matches outputExample", ["license_cost", "saved_usd", "net", "roi_pct", "verdict"].every((k) => exampleRun[k] === copilotDevRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
