// tests-x402/test-webinar-roi.mjs — offline checks for x402-webinar-roi
import { webinarRoi, webinarVerdict, webinarRoiTool } from "../api/_lib/x402tools/x402-webinar-roi.mjs";

const base = {
  registrants: 500,
  attendance_rate_pct: 40,
  conversion_pct: 8,
  avg_deal_usd: 250,
  cost_total_usd: 1200,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", webinarRoiTool.slug === "x402-webinar-roi");
ok("path", webinarRoiTool.path === "/api/x402/x402-webinar-roi");
ok("priceAtomic", webinarRoiTool.priceAtomic === 2000);
ok("priceLabel", webinarRoiTool.priceLabel === "0.002");
ok("description length <= 500", webinarRoiTool.description.length <= 500);
ok("description has slug", webinarRoiTool.description.includes("x402-webinar-roi"));
ok("required trio", webinarRoiTool.required.length === 3 && webinarRoiTool.required.includes("registrants") && webinarRoiTool.required.includes("avg_deal_usd") && webinarRoiTool.required.includes("cost_total_usd"));
ok("exampleQuery all strings", Object.values(webinarRoiTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all required", webinarRoiTool.required.every((k) => k in webinarRoiTool.exampleQuery));
ok("params map covers all inputs", ["registrants", "attendance_rate_pct", "conversion_pct", "avg_deal_usd", "cost_total_usd"].every((k) => k in webinarRoiTool.params));

// validate errors
ok("missing registrants", webinarRoiTool.validate({}).error === "REGISTRANTS_REQUIRED");
ok("blank registrants", webinarRoiTool.validate({ registrants: " " }).error === "REGISTRANTS_REQUIRED");
ok("zero registrants guard", webinarRoiTool.validate({ ...base, registrants: 0 }).error === "REGISTRANTS_INVALID (INTEGER >= 1)");
ok("negative registrants", webinarRoiTool.validate({ ...base, registrants: -10 }).error === "REGISTRANTS_INVALID (INTEGER >= 1)");
ok("non-integer registrants", webinarRoiTool.validate({ ...base, registrants: 12.5 }).error === "REGISTRANTS_INVALID (INTEGER >= 1)");
ok("missing avg deal", webinarRoiTool.validate({ registrants: 500 }).error === "AVG_DEAL_USD_REQUIRED");
ok("avg deal zero", webinarRoiTool.validate({ ...base, avg_deal_usd: 0 }).error === "AVG_DEAL_USD_INVALID (POSITIVE NUMBER)");
ok("avg deal negative", webinarRoiTool.validate({ ...base, avg_deal_usd: -250 }).error === "AVG_DEAL_USD_INVALID (POSITIVE NUMBER)");
ok("missing cost", webinarRoiTool.validate({ registrants: 500, avg_deal_usd: 250 }).error === "COST_TOTAL_USD_REQUIRED");
ok("cost zero", webinarRoiTool.validate({ ...base, cost_total_usd: 0 }).error === "COST_TOTAL_USD_INVALID (POSITIVE NUMBER)");
ok("cost negative", webinarRoiTool.validate({ ...base, cost_total_usd: -5 }).error === "COST_TOTAL_USD_INVALID (POSITIVE NUMBER)");
ok("attendance over 100", webinarRoiTool.validate({ ...base, attendance_rate_pct: 101 }).error === "ATTENDANCE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("attendance negative", webinarRoiTool.validate({ ...base, attendance_rate_pct: -1 }).error === "ATTENDANCE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("conversion over 100", webinarRoiTool.validate({ ...base, conversion_pct: 100.5 }).error === "CONVERSION_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", webinarRoiTool.validate(base).ok === true);
ok("strings coerced", webinarRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.registrants === 500);

// defaults
const defaults = webinarRoiTool.validate({ registrants: "100", avg_deal_usd: "50", cost_total_usd: "200" }).value;
ok("default attendance 40", defaults.attendance_rate_pct === 40);
ok("default conversion 8", defaults.conversion_pct === 8);

// hand fixture: 500 x 40% = 200 attendees; x 8% = 16 customers; x 250 = 4000
// revenue; roi r2((4000-1200)/1200*100) = 233.33; cpl r4(1200/500)=2.4;
// cpc r4(1200/16)=75 (scale_webinar)
const r = webinarRoi(base);
ok("attendees 200", r.attendees === 200);
ok("customers 16", r.customers === 16);
ok("revenue 4000", r.revenue === 4000);
ok("roi 233.33", r.roi_pct === 233.33);
ok("cost_per_lead 2.4", r.cost_per_lead === 2.4);
ok("cost_per_customer 75", r.cost_per_customer === 75);
ok("fixture verdict scale_webinar", r.verdict === "scale_webinar");
ok("headline mentions 4000.00", r.headline.includes("4000.00"));
ok("money_note scale", r.money_note.includes("next budget dollar belongs here"));

// rounding: 333 registrants x 33% = r2(109.89) attendees; x 7% = r2(7.6923)=7.69
// customers; x 99.99 = r2(768.92) revenue; cost 500 -> roi r2((268.92/500)*100)=53.78
const rounding = webinarRoi({ registrants: 333, attendance_rate_pct: 33, conversion_pct: 7, avg_deal_usd: 99.99, cost_total_usd: 500 });
ok("rounding attendees", rounding.attendees === 109.89);
ok("rounding customers", rounding.customers === 7.69);
ok("rounding revenue", rounding.revenue === 768.92);
ok("rounding roi r2", rounding.roi_pct === 53.78);
ok("rounding cpl r4", rounding.cost_per_lead === 1.5015);
ok("rounding cpc r4", rounding.cost_per_customer === 65.0195);
ok("rounding verdict tune", rounding.verdict === "tune_webinar");

// tune_webinar branch: revenue just above cost (roi in 0-100)
const tune = webinarRoi({ registrants: 100, attendance_rate_pct: 50, conversion_pct: 10, avg_deal_usd: 60, cost_total_usd: 250 });
ok("tune revenue 300", tune.revenue === 300);
ok("tune roi 20", tune.roi_pct === 20);
ok("tune verdict", tune.verdict === "tune_webinar");
ok("tune money_note", tune.money_note.includes("underperformed the scale bar"));

// kill_webinar branch: revenue below cost (roi negative)
const kill = webinarRoi({ registrants: 100, attendance_rate_pct: 40, conversion_pct: 2, avg_deal_usd: 50, cost_total_usd: 900 });
ok("kill revenue 40", kill.revenue === 40);
ok("kill roi negative", kill.roi_pct < 0);
ok("kill verdict", kill.verdict === "kill_webinar");
ok("kill money_note", kill.money_note.includes("lost money outright"));

// zero registrants edge via direct compute (validate blocks it at the API edge)
const zero = webinarRoi({ ...base, registrants: 0 });
ok("zero registrants no NaN attendees", zero.attendees === 0);
ok("zero registrants no NaN cpl", Number.isFinite(zero.cost_per_lead));
ok("zero registrants no NaN cpc", Number.isFinite(zero.cost_per_customer));
ok("zero registrants kill verdict", zero.verdict === "kill_webinar");

// verdict boundaries: roi 0/100 and just-under
ok("roi 0 tune", webinarVerdict(0) === "tune_webinar");
ok("roi 100 scale", webinarVerdict(100) === "scale_webinar");
ok("roi 99.99 tune", webinarVerdict(99.99) === "tune_webinar");
ok("roi -0.01 kill", webinarVerdict(-0.01) === "kill_webinar");
const roi100 = webinarRoi({ registrants: 100, attendance_rate_pct: 50, conversion_pct: 10, avg_deal_usd: 100, cost_total_usd: 250 });
ok("roi exactly 100 scale_webinar", roi100.roi_pct === 100 && roi100.verdict === "scale_webinar");
const roi0 = webinarRoi({ registrants: 100, attendance_rate_pct: 50, conversion_pct: 10, avg_deal_usd: 50, cost_total_usd: 250 });
ok("roi exactly 0 tune_webinar", roi0.roi_pct === 0 && roi0.verdict === "tune_webinar");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(webinarRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in webinarRoiTool.outputExample));
ok("outputExample numbers are numbers", ["attendees", "customers", "revenue", "roi_pct", "cost_per_lead", "cost_per_customer"].every((k) => typeof webinarRoiTool.outputExample[k] === "number"));
const exampleRun = await webinarRoiTool.run(webinarRoiTool.validate(webinarRoiTool.exampleQuery).value);
ok("example run matches outputExample", ["attendees", "customers", "revenue", "roi_pct", "cost_per_lead", "cost_per_customer", "verdict"].every((k) => exampleRun[k] === webinarRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present (re-run trigger)", typeof exampleRun.action === "string" && exampleRun.action.includes("re-run"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
