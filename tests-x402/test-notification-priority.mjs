// tests-x402/test-notification-priority.mjs — offline checks for x402-notification-priority
import { notifyGrade, buildNotificationPriority, notificationPriorityTool } from "../api/_lib/x402tools/x402-notification-priority.mjs";

const base = {
  hourly_human_usd: 85,
  interruption_minutes: 9,
  urgency_score: 7,
  events_backlog_count: 22,
  money_involved_usd: 450,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", notificationPriorityTool.slug === "x402-notification-priority");
ok("priceAtomic", notificationPriorityTool.priceAtomic === 2000);
ok("priceLabel", notificationPriorityTool.priceLabel === "0.002");
ok("description length", notificationPriorityTool.description.length <= 450);
ok("description has slug", notificationPriorityTool.description.includes("x402-notification-priority"));
ok("required present", Array.isArray(notificationPriorityTool.required) && notificationPriorityTool.required.length >= 4);
ok("exampleQuery all strings", Object.values(notificationPriorityTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors — SCREAMING_SNAKE codes
ok("missing hourly", notificationPriorityTool.validate({ ...base, hourly_human_usd: undefined }).error === "HOURLY_HUMAN_USD_REQUIRED");
ok("bad hourly zero", notificationPriorityTool.validate({ ...base, hourly_human_usd: 0 }).error === "HOURLY_HUMAN_USD_INVALID (positive number)");
ok("missing minutes", notificationPriorityTool.validate({ ...base, interruption_minutes: "" }).error === "INTERRUPTION_MINUTES_REQUIRED");
ok("bad minutes", notificationPriorityTool.validate({ ...base, interruption_minutes: -1 }).error === "INTERRUPTION_MINUTES_INVALID (positive number)");
ok("urgency below range", notificationPriorityTool.validate({ ...base, urgency_score: 0 }).error === "URGENCY_SCORE_INVALID (integer 1-10)");
ok("urgency above range", notificationPriorityTool.validate({ ...base, urgency_score: 11 }).error === "URGENCY_SCORE_INVALID (integer 1-10)");
ok("urgency non-integer", notificationPriorityTool.validate({ ...base, urgency_score: 7.5 }).error === "URGENCY_SCORE_INVALID (integer 1-10)");
ok("bad backlog negative", notificationPriorityTool.validate({ ...base, events_backlog_count: -1 }).error === "EVENTS_BACKLOG_COUNT_INVALID (non-negative integer)");
ok("bad backlog non-integer", notificationPriorityTool.validate({ ...base, events_backlog_count: 2.5 }).error === "EVENTS_BACKLOG_COUNT_INVALID (non-negative integer)");
ok("bad money", notificationPriorityTool.validate({ ...base, money_involved_usd: -5 }).error === "MONEY_INVOLVED_USD_INVALID (non-negative number)");
ok("valid passes", notificationPriorityTool.validate(base).ok === true);
ok("money defaults to 0", notificationPriorityTool.validate({ ...base, money_involved_usd: undefined }).value.money_involved_usd === 0);
ok("strings coerced", notificationPriorityTool.validate({ hourly_human_usd: "85", interruption_minutes: "9", urgency_score: "7", events_backlog_count: "22", money_involved_usd: "450" }).value.urgency_score === 7);

// grade math — hand-computed
const g = notifyGrade(base);
ok("interruption cost 85*9/60", g.interruption_cost_usd === 12.75);
ok("score 70+22+40=132", g.priority_score === 132);
ok("money forces interrupt_now", g.verdict === "interrupt_now");
ok("batch branch", notifyGrade({ hourly_human_usd: 50, interruption_minutes: 5, urgency_score: 5, events_backlog_count: 0, money_involved_usd: 0 }).verdict === "batch_hourly");
ok("drop branch", notifyGrade({ hourly_human_usd: 50, interruption_minutes: 5, urgency_score: 2, events_backlog_count: 0, money_involved_usd: 0 }).verdict === "drop_or_digest");
ok("boundary score 80 interrupts", notifyGrade({ hourly_human_usd: 95, interruption_minutes: 6, urgency_score: 8, events_backlog_count: 0, money_involved_usd: 0 }).verdict === "interrupt_now");
ok("score 79 batches", notifyGrade({ hourly_human_usd: 95, interruption_minutes: 6, urgency_score: 7, events_backlog_count: 9, money_involved_usd: 0 }).verdict === "batch_hourly");
ok("money 500 alone interrupts", notifyGrade({ hourly_human_usd: 95, interruption_minutes: 6, urgency_score: 1, events_backlog_count: 0, money_involved_usd: 500 }).verdict === "interrupt_now");
ok("money 499 does not force", notifyGrade({ hourly_human_usd: 95, interruption_minutes: 6, urgency_score: 1, events_backlog_count: 0, money_involved_usd: 499 }).verdict === "batch_hourly");
ok("backlog capped at 30", notifyGrade({ hourly_human_usd: 50, interruption_minutes: 5, urgency_score: 4, events_backlog_count: 500, money_involved_usd: 0 }).priority_score === 70);
ok("money capped at 40", notifyGrade({ hourly_human_usd: 50, interruption_minutes: 5, urgency_score: 1, events_backlog_count: 0, money_involved_usd: 999 }).priority_score === 50);
ok("cost rounds to cents", notifyGrade({ hourly_human_usd: 40, interruption_minutes: 25, urgency_score: 5, events_backlog_count: 0, money_involved_usd: 0 }).interruption_cost_usd === 16.67);

// build outputs
const r = buildNotificationPriority(base);
ok("build verdict", r.verdict === "interrupt_now");
ok("score is int", Number.isInteger(r.priority_score));
ok("outputExample matches build", notificationPriorityTool.outputExample.verdict === r.verdict && notificationPriorityTool.outputExample.priority_score === r.priority_score && notificationPriorityTool.outputExample.interruption_cost_usd === r.interruption_cost_usd);
ok("schema types match output", typeof r.verdict === "string" && typeof r.interruption_cost_usd === "number" && typeof r.priority_score === "number" && ["money_note", "headline", "action"].every((k) => typeof r[k] === "string"));
ok("no null in output", Object.values(r).every((x) => x !== null));
ok("exampleQuery validates", notificationPriorityTool.validate(notificationPriorityTool.exampleQuery).ok === true);
ok("money_note names the urgency driver (450 < 500, does not clear the bar alone)", r.money_note.includes("urgency plus backlog"));
ok("headline starts with verdict", r.headline.startsWith(r.verdict));
ok("action non-empty", r.action.length > 10);
ok("drop action is quiet", buildNotificationPriority({ ...base, urgency_score: 1, events_backlog_count: 0, money_involved_usd: 0 }).action.startsWith("write it"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
