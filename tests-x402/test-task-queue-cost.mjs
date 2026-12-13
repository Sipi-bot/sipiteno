// tests-x402/test-task-queue-cost.mjs — offline checks for x402-task-queue-cost
import { queueCost, taskQueueCostTool } from "../api/_lib/x402tools/x402-task-queue-cost.mjs";

const base = { open_tasks: 120, stale_tasks: 40, avg_task_hours: 6, dev_hourly_usd: 70, completion_rate_per_month: 35 };
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", taskQueueCostTool.slug === "x402-task-queue-cost");
ok("priceAtomic", taskQueueCostTool.priceAtomic === 2000);
ok("description length", taskQueueCostTool.description.length <= 500);
ok("description has slug", taskQueueCostTool.description.includes("x402-task-queue-cost"));
ok("required 4", taskQueueCostTool.required.length === 4);
ok("exampleQuery strings", Object.values(taskQueueCostTool.exampleQuery).every((x) => typeof x === "string"));

ok("bad open", taskQueueCostTool.validate({ ...base, open_tasks: 0 }).error === "OPEN_TASKS_INVALID (integer >= 1)");
ok("negative stale", taskQueueCostTool.validate({ ...base, stale_tasks: -1 }).error === "STALE_TASKS_INVALID (integer >= 0)");
ok("stale > open", taskQueueCostTool.validate({ ...base, stale_tasks: 300 }).error === "STALE_TASKS_INVALID (cannot exceed open_tasks)");
ok("bad hours", taskQueueCostTool.validate({ ...base, avg_task_hours: 0 }).error === "AVG_TASK_HOURS_INVALID (positive number)");
ok("bad hourly", taskQueueCostTool.validate({ ...base, dev_hourly_usd: -3 }).error === "DEV_HOURLY_INVALID (positive number)");
ok("bad completion", taskQueueCostTool.validate({ ...base, completion_rate_per_month: 1.5 }).error === "COMPLETION_RATE_INVALID (integer >= 0)");
ok("valid passes", taskQueueCostTool.validate(base).ok === true);
ok("strings coerced", taskQueueCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.open_tasks === 120);

// fixture: 120*6*70 = 50400; stale_share 1/3; carry 50400*.03*(1/3) = 504; months 120/35 = 3.43
const r = queueCost(base);
ok("backlog value", r.backlog_value_usd === 50400);
ok("carry 504", r.monthly_carry_usd === 504);
ok("stale pct", r.stale_share_pct === 33.3);
ok("months 3.43", r.months_to_clear === 3.43);
ok("burn_stale_first", r.verdict === "burn_stale_first");

ok("freeze branch", queueCost({ ...base, stale_tasks: 61 }).verdict === "freeze_intake"); // 50.8% > 50
ok("healthy branch", queueCost({ ...base, stale_tasks: 30 }).verdict === "healthy"); // 25% not > 25
ok("boundary 50%", queueCost({ ...base, stale_tasks: 60 }).verdict === "burn_stale_first"); // exactly 50 not > 50
ok("unbounded -1", queueCost({ ...base, completion_rate_per_month: 0 }).months_to_clear === -1);
ok("zero stale zero carry", queueCost({ ...base, stale_tasks: 0 }).monthly_carry_usd === 0);

ok("headline format", r.headline.startsWith("burn_stale_first:"));
ok("money_note present", r.money_note.length > 20);
ok("action present", r.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
