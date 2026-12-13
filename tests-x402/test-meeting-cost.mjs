// tests-x402/test-meeting-cost.mjs — offline checks for x402-meeting-cost
import { meetingCost, meetingCostTool } from "../api/_lib/x402tools/x402-meeting-cost.mjs";

const base = { attendees: 4, avg_hourly_usd: 85, minutes: 30, meeting_hourly_overhead_multiplier: 1.4, recurring_per_month: 2 };
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", meetingCostTool.slug === "x402-meeting-cost");
ok("priceAtomic", meetingCostTool.priceAtomic === 2000);
ok("description length", meetingCostTool.description.length <= 500);
ok("description has slug", meetingCostTool.description.includes("x402-meeting-cost"));
ok("required", meetingCostTool.required.length === 3);
ok("exampleQuery strings", Object.values(meetingCostTool.exampleQuery).every((x) => typeof x === "string"));

ok("missing attendees", meetingCostTool.validate({ ...base, attendees: undefined }).error === "ATTENDEES_INVALID (integer >= 2)");
ok("one attendee", meetingCostTool.validate({ ...base, attendees: 1 }).error === "ATTENDEES_INVALID (integer >= 2)");
ok("bad hourly", meetingCostTool.validate({ ...base, avg_hourly_usd: -5 }).error === "AVG_HOURLY_USD_INVALID (positive number)");
ok("bad minutes", meetingCostTool.validate({ ...base, minutes: 0 }).error === "MINUTES_INVALID (positive number)");
ok("bad multiplier", meetingCostTool.validate({ ...base, meeting_hourly_overhead_multiplier: "x" }).error === "MULTIPLIER_INVALID (positive number)");
ok("bad recurring", meetingCostTool.validate({ ...base, recurring_per_month: -1 }).error === "RECURRING_INVALID (integer >= 0)");
ok("valid passes", meetingCostTool.validate(base).ok === true);
ok("strings coerced", meetingCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.minutes === 30);

// arithmetic fixture: 4*85*0.5*1.4 = 238
const r = meetingCost(base);
ok("session cost", r.cost_per_session_usd === 238);
ok("monthly cost 3x", r.monthly_cost_usd === 714);
ok("hours 2", r.hours_consumed === 2);
ok("worth_it", r.verdict === "worth_it");

ok("trim branch", meetingCost({ attendees: 8, avg_hourly_usd: 120, minutes: 60, meeting_hourly_overhead_multiplier: 1.4, recurring_per_month: 2 }).verdict === "trim_it"); // 8*120*1*1.4=1344/session, monthly 4032
ok("kill branch", meetingCost({ attendees: 12, avg_hourly_usd: 150, minutes: 60, meeting_hourly_overhead_multiplier: 1.4, recurring_per_month: 3 }).verdict === "kill_it"); // 2520*4=10080
ok("boundary 1000 trim", meetingCost({ attendees: 2, avg_hourly_usd: 120, minutes: 60, meeting_hourly_overhead_multiplier: 1.4, recurring_per_month: 2 }).verdict === "trim_it"); // 336, monthly 1008
ok("boundary 1000 worth", meetingCost({ attendees: 2, avg_hourly_usd: 100, minutes: 60, meeting_hourly_overhead_multiplier: 1.4, recurring_per_month: 2 }).verdict === "worth_it"); // 280*3=840

ok("headline format", r.headline.startsWith("worth_it:"));
ok("money_note present", typeof r.money_note === "string" && r.money_note.length > 20);
ok("action present", r.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
