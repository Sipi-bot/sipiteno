// tests-x402/test-incident-oncall-cost.mjs — offline checks for x402-incident-oncall-cost
import { oncallCost, oncallVerdict, oncallCostTool } from "../api/_lib/x402tools/x402-incident-oncall-cost.mjs";

const base = {
  incidents_per_month: 12,
  mean_minutes_to_resolve: 45,
  responder_hourly_usd: 70,
  responders_per_incident: 2,
  after_hours_pct: 50,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", oncallCostTool.slug === "x402-incident-oncall-cost");
ok("priceAtomic", oncallCostTool.priceAtomic === 2000);
ok("priceLabel", oncallCostTool.priceLabel === "0.002");
ok("description length <= 500", oncallCostTool.description.length <= 500);
ok("description has slug", oncallCostTool.description.includes("x402-incident-oncall-cost"));
ok("required three", oncallCostTool.required.length === 3 && oncallCostTool.required.includes("incidents_per_month") && oncallCostTool.required.includes("mean_minutes_to_resolve") && oncallCostTool.required.includes("responder_hourly_usd"));
ok("exampleQuery all strings", Object.values(oncallCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing incidents", oncallCostTool.validate({}).error === "INCIDENTS_PER_MONTH_REQUIRED");
ok("blank incidents", oncallCostTool.validate({ incidents_per_month: " " }).error === "INCIDENTS_PER_MONTH_REQUIRED");
ok("incidents zero", oncallCostTool.validate({ ...base, incidents_per_month: 0 }).error === "INCIDENTS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("incidents non-integer", oncallCostTool.validate({ ...base, incidents_per_month: 1.5 }).error === "INCIDENTS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("zero minutes", oncallCostTool.validate({ ...base, mean_minutes_to_resolve: 0 }).error === "MEAN_MINUTES_TO_RESOLVE_INVALID (NUMBER > 0)");
ok("negative minutes", oncallCostTool.validate({ ...base, mean_minutes_to_resolve: -10 }).error === "MEAN_MINUTES_TO_RESOLVE_INVALID (NUMBER > 0)");
ok("missing minutes", oncallCostTool.validate({ incidents_per_month: "12" }).error === "MEAN_MINUTES_TO_RESOLVE_REQUIRED");
ok("zero hourly", oncallCostTool.validate({ ...base, responder_hourly_usd: 0 }).error === "RESPONDER_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("missing hourly", oncallCostTool.validate({ incidents_per_month: "12", mean_minutes_to_resolve: "45" }).error === "RESPONDER_HOURLY_USD_REQUIRED");
ok("responders < 1", oncallCostTool.validate({ ...base, responders_per_incident: 0 }).error === "RESPONDERS_PER_INCIDENT_INVALID (INTEGER >= 1)");
ok("responders non-integer", oncallCostTool.validate({ ...base, responders_per_incident: 1.5 }).error === "RESPONDERS_PER_INCIDENT_INVALID (INTEGER >= 1)");
ok("after_hours below 0", oncallCostTool.validate({ ...base, after_hours_pct: -1 }).error === "AFTER_HOURS_PCT_INVALID (NUMBER 0-100)");
ok("after_hours above 100", oncallCostTool.validate({ ...base, after_hours_pct: 101 }).error === "AFTER_HOURS_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", oncallCostTool.validate(base).ok === true);
ok("strings coerced", oncallCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.incidents_per_month === 12);

// defaults
const defaults = oncallCostTool.validate({ incidents_per_month: "12", mean_minutes_to_resolve: "45", responder_hourly_usd: "70" }).value;
ok("default responders 2", defaults.responders_per_incident === 2);
ok("default after_hours 50", defaults.after_hours_pct === 50);

// hand fixture: 12*45/60*2 = 18 base hours; after_hours_h = 9;
// total = 18*0.5*70 + 9*70*1.5 = 630 + 945 = 1575; per incident 131.25 -> watch_burn
const r = oncallCost(base);
ok("base_hours 18", r.base_hours === 18);
ok("after_hours_h 9", r.after_hours_h === 9);
ok("total_cost 1575", r.total_cost === 1575);
ok("cost_per_incident 131.25", r.cost_per_incident === 131.25);
ok("automation_win 551.25", r.automation_win_usd === 551.25);
ok("fixture verdict watch_burn", r.verdict === "watch_burn");
ok("headline mentions 131.25", r.headline.includes("131.25"));
ok("money_note pager burn", r.money_note.includes("pager") && r.money_note.includes("hourly rate"));

// 1.5x math: after_hours_pct 0 -> total = 18*70 = 1260, no premium
const noAh = oncallCost({ ...base, after_hours_pct: 0 });
ok("after_hours 0 total 1260", noAh.total_cost === 1260);
ok("after_hours 0 hours 0", noAh.after_hours_h === 0);
// after_hours_pct 100 -> total = 0*70 + 18*70*1.5 = 1890
const allAh = oncallCost({ ...base, after_hours_pct: 100 });
ok("after_hours 100 total 1890", allAh.total_cost === 1890);
ok("after_hours 100 hours 18", allAh.after_hours_h === 18);
// premium proof: 50% share costs strictly more than 0% share
ok("1.5x premium raises cost", allAh.total_cost > noAh.total_cost);

// automate_now branch: cost_per_incident >= 150
const heavy = oncallCost({ ...base, mean_minutes_to_resolve: 120, responder_hourly_usd: 90 });
// base hours = 12*120/60*2 = 48; after 24; total = 24*90 + 24*90*1.5 = 2160 + 3240 = 5400; per incident 450
ok("heavy total 5400", heavy.total_cost === 5400);
ok("heavy cost_per_incident 450", heavy.cost_per_incident === 450);
ok("heavy verdict automate_now", heavy.verdict === "automate_now");
ok("heavy money_note", heavy.money_note.includes("pager"));

// healthy branch: cost_per_incident < 40
const healthy = oncallCost({ incidents_per_month: 4, mean_minutes_to_resolve: 30, responder_hourly_usd: 50, responders_per_incident: 1, after_hours_pct: 0 });
// base hours = 4*30/60 = 2; total = 100; per incident 25
ok("healthy total 100", healthy.total_cost === 100);
ok("healthy cost_per_incident 25", healthy.cost_per_incident === 25);
ok("healthy verdict", healthy.verdict === "healthy");

// boundaries
ok("per_incident 150 automate_now", oncallVerdict(150) === "automate_now");
ok("per_incident 40 watch_burn", oncallVerdict(40) === "watch_burn");
ok("per_incident 39.99 healthy", oncallVerdict(39.99) === "healthy");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(oncallCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in oncallCostTool.outputExample));
ok("outputExample numbers are numbers", ["base_hours", "after_hours_h", "total_cost", "cost_per_incident", "automation_win_usd"].every((k) => typeof oncallCostTool.outputExample[k] === "number"));
const exampleRun = await oncallCostTool.run(oncallCostTool.validate(oncallCostTool.exampleQuery).value);
ok("example run matches outputExample", ["base_hours", "after_hours_h", "total_cost", "cost_per_incident", "automation_win_usd", "verdict"].every((k) => exampleRun[k] === oncallCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
