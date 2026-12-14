// tests-x402/test-async-video-cost.mjs — offline checks for x402-async-video-cost
import { asyncVideoCost, asyncVideoCostTool } from "../api/_lib/x402tools/x402-async-video-cost.mjs";

const base = {
  meetings_per_month: 60,
  avg_meeting_hours: 0.75,
  attendees: 6,
  hourly_rate_usd: 55,
  async_overhead_pct: 30,
  tool_cost_usd: 15,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", asyncVideoCostTool.slug === "x402-async-video-cost");
ok("path", asyncVideoCostTool.path === "/api/x402/x402-async-video-cost");
ok("method", asyncVideoCostTool.method === "GET");
ok("priceAtomic", asyncVideoCostTool.priceAtomic === 2000);
ok("priceLabel", asyncVideoCostTool.priceLabel === "0.002");
ok("serviceName set", typeof asyncVideoCostTool.serviceName === "string" && asyncVideoCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(asyncVideoCostTool.tags) && asyncVideoCostTool.tags.includes("agent-tools") && asyncVideoCostTool.tags.includes("team-ops") && asyncVideoCostTool.tags.includes("cost"));
ok("description length <= 500", asyncVideoCostTool.description.length <= 500);
ok("description has slug", asyncVideoCostTool.description.includes("x402-async-video-cost"));
ok("description has verdicts", asyncVideoCostTool.description.includes("go_async") && asyncVideoCostTool.description.includes("hybrid_async") && asyncVideoCostTool.description.includes("keep_meetings"));
ok("description has price", asyncVideoCostTool.description.includes("$0.002 on Base."));
ok("required four", asyncVideoCostTool.required.length === 4 && asyncVideoCostTool.required.includes("meetings_per_month") && asyncVideoCostTool.required.includes("avg_meeting_hours") && asyncVideoCostTool.required.includes("attendees") && asyncVideoCostTool.required.includes("hourly_rate_usd"));
ok("exampleQuery all strings", Object.values(asyncVideoCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", asyncVideoCostTool.required.every((k) => k in asyncVideoCostTool.exampleQuery));

// validate errors
ok("missing meetings", asyncVideoCostTool.validate({}).error === "MEETINGS_PER_MONTH_REQUIRED");
ok("blank meetings", asyncVideoCostTool.validate({ meetings_per_month: " " }).error === "MEETINGS_PER_MONTH_REQUIRED");
ok("meetings zero", asyncVideoCostTool.validate({ ...base, meetings_per_month: 0 }).error === "MEETINGS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("meetings negative", asyncVideoCostTool.validate({ ...base, meetings_per_month: -2 }).error === "MEETINGS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("meetings non-integer", asyncVideoCostTool.validate({ ...base, meetings_per_month: 2.5 }).error === "MEETINGS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing hours", asyncVideoCostTool.validate({ meetings_per_month: 60 }).error === "AVG_MEETING_HOURS_REQUIRED");
ok("hours zero", asyncVideoCostTool.validate({ ...base, avg_meeting_hours: 0 }).error === "AVG_MEETING_HOURS_INVALID (POSITIVE NUMBER)");
ok("hours negative", asyncVideoCostTool.validate({ ...base, avg_meeting_hours: -1 }).error === "AVG_MEETING_HOURS_INVALID (POSITIVE NUMBER)");
ok("missing attendees", asyncVideoCostTool.validate({ meetings_per_month: 60, avg_meeting_hours: 0.75 }).error === "ATTENDEES_REQUIRED");
ok("attendees one", asyncVideoCostTool.validate({ ...base, attendees: 1 }).error === "ATTENDEES_INVALID (INTEGER >= 2)");
ok("attendees non-integer", asyncVideoCostTool.validate({ ...base, attendees: 3.5 }).error === "ATTENDEES_INVALID (INTEGER >= 2)");
ok("missing rate", asyncVideoCostTool.validate({ meetings_per_month: 60, avg_meeting_hours: 0.75, attendees: 6 }).error === "HOURLY_RATE_USD_REQUIRED");
ok("rate zero", asyncVideoCostTool.validate({ ...base, hourly_rate_usd: 0 }).error === "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)");
ok("rate negative", asyncVideoCostTool.validate({ ...base, hourly_rate_usd: -10 }).error === "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)");
ok("overhead negative", asyncVideoCostTool.validate({ ...base, async_overhead_pct: -1 }).error === "ASYNC_OVERHEAD_PCT_INVALID (NUMBER 0..100)");
ok("overhead over 100", asyncVideoCostTool.validate({ ...base, async_overhead_pct: 101 }).error === "ASYNC_OVERHEAD_PCT_INVALID (NUMBER 0..100)");
ok("tool negative", asyncVideoCostTool.validate({ ...base, tool_cost_usd: -5 }).error === "TOOL_COST_USD_INVALID (NUMBER >= 0)");
ok("valid passes", asyncVideoCostTool.validate(base).ok === true);
ok("strings coerced", asyncVideoCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.meetings_per_month === 60);

// defaults
const defaults = asyncVideoCostTool.validate({ meetings_per_month: "60", avg_meeting_hours: "0.75", attendees: "6", hourly_rate_usd: "55" }).value;
ok("default overhead 25", defaults.async_overhead_pct === 25);
ok("default tool 15", defaults.tool_cost_usd === 15);

// example fixture: 60 * 0.75 * 6 * 55 = 14850 meeting cost;
// async 30% -> 4455 + 15 tool = 4470; saved 10380; pct 10380/14850 = 69.9
const r = asyncVideoCost(base);
ok("meeting_cost_usd 14850", r.meeting_cost_usd === 14850);
ok("async_base 4455", r.async_cost_usd === 4470);
ok("saved_usd 10380", r.saved_usd === 10380);
ok("saved_pct 69.9", r.saved_pct === 69.9);
ok("fixture verdict go_async", r.verdict === "go_async");
ok("headline mentions 10380.00", r.headline.includes("10380.00"));
ok("money_note payroll", r.money_note.includes("payroll"));

// verdict boundaries: meeting_cost 300 (6 * 1 * 2 * 25)
// overhead 45 -> async 135+15=150, saved 150, pct exactly 50 -> go_async
const at50 = asyncVideoCost({ meetings_per_month: 6, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 45, tool_cost_usd: 15 });
ok("boundary pct 50", at50.saved_pct === 50);
ok("boundary 50 -> go_async", at50.verdict === "go_async");
// overhead 46 -> async 153, saved 147, pct 49 -> hybrid_async
const justUnder50 = asyncVideoCost({ meetings_per_month: 6, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 46, tool_cost_usd: 15 });
ok("boundary pct 49", justUnder50.saved_pct === 49);
ok("boundary 49 -> hybrid_async", justUnder50.verdict === "hybrid_async");
// overhead 75 -> async 225+15=240, saved 60, pct exactly 20 -> hybrid_async
const at20 = asyncVideoCost({ meetings_per_month: 6, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 75, tool_cost_usd: 15 });
ok("boundary pct 20", at20.saved_pct === 20);
ok("boundary 20 -> hybrid_async", at20.verdict === "hybrid_async");
// overhead 76 -> async 243, saved 57, pct 19 -> keep_meetings
const justUnder20 = asyncVideoCost({ meetings_per_month: 6, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 76, tool_cost_usd: 15 });
ok("boundary pct 19", justUnder20.saved_pct === 19);
ok("boundary 19 -> keep_meetings", justUnder20.verdict === "keep_meetings");
// overhead 99 + tool 30 -> async 297+30=327, saved -27, pct -9 -> keep_meetings, never crashes
const inverted = asyncVideoCost({ meetings_per_month: 6, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 99, tool_cost_usd: 30 });
ok("negative saved", inverted.saved_usd === -27);
ok("negative pct -> keep_meetings", inverted.verdict === "keep_meetings");
ok("zero overhead -> go_async", asyncVideoCost({ ...base, async_overhead_pct: 0 }).verdict === "go_async");

// hybrid branch fixture: 10 * 1 * 3 * 50 = 1500; overhead 70 -> 1050+15=1065;
// saved 435; pct 29 -> hybrid_async
const hybrid = asyncVideoCost({ meetings_per_month: 10, avg_meeting_hours: 1, attendees: 3, hourly_rate_usd: 50, async_overhead_pct: 70, tool_cost_usd: 15 });
ok("hybrid meeting_cost 1500", hybrid.meeting_cost_usd === 1500);
ok("hybrid async 1065", hybrid.async_cost_usd === 1065);
ok("hybrid saved 435", hybrid.saved_usd === 435);
ok("hybrid pct 29", hybrid.saved_pct === 29);
ok("hybrid verdict hybrid_async", hybrid.verdict === "hybrid_async");
ok("hybrid money_note", hybrid.money_note.includes("async"));

// tool cost included on the async side: overhead 0 -> async cost is the tool alone
const toolOnly = asyncVideoCost({ meetings_per_month: 2, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 0, tool_cost_usd: 30 });
ok("meeting cost 100", toolOnly.meeting_cost_usd === 100);
ok("async cost equals tool 30", toolOnly.async_cost_usd === 30);
ok("saved 70 excludes tool from meeting side", toolOnly.saved_usd === 70);
ok("default tool 15 applied when omitted", asyncVideoCost({ meetings_per_month: 2, avg_meeting_hours: 1, attendees: 2, hourly_rate_usd: 25, async_overhead_pct: 0 }).async_cost_usd === 15);

// rounding: 7 * 1.25 * 5 * 43.33 = 1895.6875 -> 1895.69;
// overhead 33 -> 625.5777 -> 625.58; async 640.58; saved 1255.11;
// pct 1255.11/1895.69 = 66.2081... -> 66.21
const rounding = asyncVideoCost({ meetings_per_month: 7, avg_meeting_hours: 1.25, attendees: 5, hourly_rate_usd: 43.33, async_overhead_pct: 33, tool_cost_usd: 15 });
ok("rounding meeting 1895.69", rounding.meeting_cost_usd === 1895.69);
ok("rounding async 640.58", rounding.async_cost_usd === 640.58);
ok("rounding saved 1255.11", rounding.saved_usd === 1255.11);
ok("rounding pct 66.21", rounding.saved_pct === 66.21);
ok("rounding verdict go_async", rounding.verdict === "go_async");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await asyncVideoCostTool.run(asyncVideoCostTool.validate(base).value);
const runB = await asyncVideoCostTool.run(asyncVideoCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["meeting_cost_usd", "async_cost_usd", "saved_usd", "saved_pct"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.meeting_cost_usd, runA.async_cost_usd, runA.saved_usd].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(asyncVideoCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in asyncVideoCostTool.outputExample));
ok("schema required all present in outputExample", asyncVideoCostTool.outputSchema.required.every((k) => k in asyncVideoCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof asyncVideoCostTool.outputExample[k] === "number"));
const exampleRun = await asyncVideoCostTool.run(asyncVideoCostTool.validate(asyncVideoCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(asyncVideoCostTool.outputExample));
ok("example run verdict go_async", exampleRun.verdict === "go_async");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
