// tests-x402/test-sales-call-no-show-cost.mjs — offline checks for x402-sales-call-no-show-cost
import { salesCallNoShowCost, noShowVerdict, salesCallNoShowCostTool } from "../api/_lib/x402tools/x402-sales-call-no-show-cost.mjs";

const base = {
  booked_demos_per_month: 80,
  close_rate_pct: 25,
  acv_usd: 4800,
  no_show_rate_pct: 15,
  reminder_stack_cost_usd: 99,
  reminder_recovery_pct: 50,
  reschedule_rate_pct: 30,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", salesCallNoShowCostTool.slug === "x402-sales-call-no-show-cost");
ok("path", salesCallNoShowCostTool.path === "/api/x402/x402-sales-call-no-show-cost");
ok("priceAtomic", salesCallNoShowCostTool.priceAtomic === 2000);
ok("priceLabel", salesCallNoShowCostTool.priceLabel === "0.002");
ok("serviceName", salesCallNoShowCostTool.serviceName === "Sipiteno Sales Call No-Show Cost");
ok("tags", salesCallNoShowCostTool.tags.includes("agent-tools") && salesCallNoShowCostTool.tags.includes("microsaas-analog"));
ok("description length <= 500", salesCallNoShowCostTool.description.length <= 500);
ok("description has slug", salesCallNoShowCostTool.description.includes("x402-sales-call-no-show-cost"));
ok("required triple", salesCallNoShowCostTool.required.length === 3 && salesCallNoShowCostTool.required.includes("booked_demos_per_month") && salesCallNoShowCostTool.required.includes("close_rate_pct") && salesCallNoShowCostTool.required.includes("acv_usd"));
ok("exampleQuery all strings", Object.values(salesCallNoShowCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors — required
ok("missing demos", salesCallNoShowCostTool.validate({}).error === "BOOKED_DEMOS_PER_MONTH_REQUIRED");
ok("blank demos", salesCallNoShowCostTool.validate({ booked_demos_per_month: " " }).error === "BOOKED_DEMOS_PER_MONTH_REQUIRED");
ok("demos zero", salesCallNoShowCostTool.validate({ ...base, booked_demos_per_month: 0 }).error === "BOOKED_DEMOS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("demos non-integer", salesCallNoShowCostTool.validate({ ...base, booked_demos_per_month: 80.5 }).error === "BOOKED_DEMOS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("close missing", salesCallNoShowCostTool.validate({ ...base, close_rate_pct: undefined }).error === "CLOSE_RATE_PCT_REQUIRED");
ok("close zero", salesCallNoShowCostTool.validate({ ...base, close_rate_pct: 0 }).error === "CLOSE_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("close > 100", salesCallNoShowCostTool.validate({ ...base, close_rate_pct: 100.5 }).error === "CLOSE_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("acv missing", salesCallNoShowCostTool.validate({ ...base, acv_usd: undefined }).error === "ACV_USD_REQUIRED");
ok("acv zero", salesCallNoShowCostTool.validate({ ...base, acv_usd: 0 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("acv negative", salesCallNoShowCostTool.validate({ ...base, acv_usd: -100 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");

// validate errors — optional ranges
ok("no_show negative", salesCallNoShowCostTool.validate({ ...base, no_show_rate_pct: -1 }).error === "NO_SHOW_RATE_PCT_INVALID (NUMBER 0..100)");
ok("no_show > 100", salesCallNoShowCostTool.validate({ ...base, no_show_rate_pct: 101 }).error === "NO_SHOW_RATE_PCT_INVALID (NUMBER 0..100)");
ok("stack zero", salesCallNoShowCostTool.validate({ ...base, reminder_stack_cost_usd: 0 }).error === "REMINDER_STACK_COST_USD_INVALID (POSITIVE NUMBER)");
ok("stack negative", salesCallNoShowCostTool.validate({ ...base, reminder_stack_cost_usd: -5 }).error === "REMINDER_STACK_COST_USD_INVALID (POSITIVE NUMBER)");
ok("recovery negative", salesCallNoShowCostTool.validate({ ...base, reminder_recovery_pct: -1 }).error === "REMINDER_RECOVERY_PCT_INVALID (NUMBER 0..100)");
ok("recovery > 100", salesCallNoShowCostTool.validate({ ...base, reminder_recovery_pct: 100.1 }).error === "REMINDER_RECOVERY_PCT_INVALID (NUMBER 0..100)");
ok("reschedule negative", salesCallNoShowCostTool.validate({ ...base, reschedule_rate_pct: -0.5 }).error === "RESCHEDULE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("reschedule > 100", salesCallNoShowCostTool.validate({ ...base, reschedule_rate_pct: 150 }).error === "RESCHEDULE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", salesCallNoShowCostTool.validate(base).ok === true);
ok("strings coerced", salesCallNoShowCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.acv_usd === 4800);

// defaults
const defaults = salesCallNoShowCostTool.validate({ booked_demos_per_month: "40", close_rate_pct: "20", acv_usd: "6000" }).value;
ok("default no_show 12", defaults.no_show_rate_pct === 12);
ok("default stack 99", defaults.reminder_stack_cost_usd === 99);
ok("default recovery 40", defaults.reminder_recovery_pct === 40);
ok("default reschedule 30", defaults.reschedule_rate_pct === 30);

// hand fixture = exampleQuery: 80 demos, 15% no-show -> 12 no-shows;
// 30% self-reschedule -> 3.6, residual 8.4; 50% recovery -> 4.2;
// rpv = 4800*0.25 = 1200; loss 10080; saved 5040; net 4941; ratio 50.91 (buy_stack)
const r = salesCallNoShowCost(base);
ok("no_shows 12", r.no_shows === 12);
ok("self_rescheduled 3.6", r.self_rescheduled === 3.6);
ok("residual 8.4", r.residual_no_shows === 8.4);
ok("recovered 4.2", r.stack_recovered === 4.2);
ok("revenue_per_demo 1200", r.revenue_per_demo_usd === 1200);
ok("loss 10080", r.monthly_no_show_loss_usd === 10080);
ok("recovered_revenue 5040", r.recovered_revenue_usd === 5040);
ok("net_gain 4941", r.net_gain_usd === 4941);
ok("payback_ratio 50.91", r.payback_ratio === 50.91);
ok("fixture verdict buy_stack", r.verdict === "buy_stack");
ok("headline mentions 10080.00", r.headline.includes("10080.00"));
ok("headline mentions 50.91x", r.headline.includes("50.91x"));
ok("money_note 3x language", r.money_note.includes("3x"));

// math spot check: 40 demos, 10% no-show -> 4; resched 25% -> 1, residual 3;
// recovery 25% -> 0.75; rpv = 9600*0.125 = 1200; loss 3600; saved 900; net 801; ratio 900/99 = 9.09
const spot = salesCallNoShowCost({ booked_demos_per_month: 40, close_rate_pct: 12.5, acv_usd: 9600, no_show_rate_pct: 10, reschedule_rate_pct: 25, reminder_recovery_pct: 25, reminder_stack_cost_usd: 99 });
ok("spot no_shows 4", spot.no_shows === 4);
ok("spot residual 3", spot.residual_no_shows === 3);
ok("spot recovered 0.75", spot.stack_recovered === 0.75);
ok("spot loss 3600", spot.monthly_no_show_loss_usd === 3600);
ok("spot saved 900", spot.recovered_revenue_usd === 900);
ok("spot net 801", spot.net_gain_usd === 801);
ok("spot ratio 9.09", spot.payback_ratio === 9.09);
ok("spot verdict buy_stack", spot.verdict === "buy_stack");

// rounding: 33 demos, 10% -> 3.3 no-shows; resched 0 -> residual 3.3; rpv = 1500*30% = 450;
// loss 1485; recovery 10% -> 0.33; saved 148.5; ratio 148.5/50 = 2.97 -> cheap_fixes_first
const rnd = salesCallNoShowCost({ booked_demos_per_month: 33, close_rate_pct: 30, acv_usd: 1500, no_show_rate_pct: 10, reschedule_rate_pct: 0, reminder_recovery_pct: 10, reminder_stack_cost_usd: 50 });
ok("round no_shows 3.3", rnd.no_shows === 3.3);
ok("round loss 1485", rnd.monthly_no_show_loss_usd === 1485);
ok("round saved 148.5", rnd.recovered_revenue_usd === 148.5);
ok("round ratio 2.97", rnd.payback_ratio === 2.97);
ok("round verdict cheap_fixes_first", rnd.verdict === "cheap_fixes_first");

// cheap_fixes_first full run: 60 demos, 10% -> 6; resched 40% -> 2.4, residual 3.6;
// recovery 12% -> 0.432; rpv = 3000*20% = 600; loss 2160; saved 259.2; ratio 2.62
const cheap = salesCallNoShowCost({ booked_demos_per_month: 60, close_rate_pct: 20, acv_usd: 3000, no_show_rate_pct: 10, reschedule_rate_pct: 40, reminder_recovery_pct: 12, reminder_stack_cost_usd: 99 });
ok("cheap residual 3.6", cheap.residual_no_shows === 3.6);
ok("cheap recovered 0.432", cheap.stack_recovered === 0.432);
ok("cheap saved 259.2", cheap.recovered_revenue_usd === 259.2);
ok("cheap net 160.2", cheap.net_gain_usd === 160.2);
ok("cheap ratio 2.62", cheap.payback_ratio === 2.62);
ok("cheap verdict cheap_fixes_first", cheap.verdict === "cheap_fixes_first");
ok("cheap headline says only", cheap.headline.includes("only"));

// eat_the_loss: 40 demos, 5% -> 2; resched 50% -> 1, residual 1; recovery 20% -> 0.2;
// rpv = 1200*10% = 120; loss 120; saved 24; net -75; ratio 0.24
const eat = salesCallNoShowCost({ booked_demos_per_month: 40, close_rate_pct: 10, acv_usd: 1200, no_show_rate_pct: 5, reschedule_rate_pct: 50, reminder_recovery_pct: 20, reminder_stack_cost_usd: 99 });
ok("eat saved 24", eat.recovered_revenue_usd === 24);
ok("eat net -75", eat.net_gain_usd === -75);
ok("eat ratio 0.24", eat.payback_ratio === 0.24);
ok("eat verdict eat_the_loss", eat.verdict === "eat_the_loss");
ok("eat headline mentions loss", eat.headline.includes("120.00"));

// zero recovery: nothing saved, ratio 0, still eat_the_loss
const zeroRec = salesCallNoShowCost({ ...base, reminder_recovery_pct: 0 });
ok("zero recovery saved 0", zeroRec.recovered_revenue_usd === 0);
ok("zero recovery ratio 0", zeroRec.payback_ratio === 0);
ok("zero recovery verdict", zeroRec.verdict === "eat_the_loss");

// zero no-show rate: no loss, nothing to recover
const zeroNS = salesCallNoShowCost({ ...base, no_show_rate_pct: 0 });
ok("zero no-shows", zeroNS.no_shows === 0);
ok("zero no-show loss 0", zeroNS.monthly_no_show_loss_usd === 0);
ok("zero no-show verdict", zeroNS.verdict === "eat_the_loss");

// verdict helper boundaries
ok("ratio 3 buy", noShowVerdict(3) === "buy_stack");
ok("ratio 2.99 cheap", noShowVerdict(2.99) === "cheap_fixes_first");
ok("ratio 1 cheap", noShowVerdict(1) === "cheap_fixes_first");
ok("ratio 0.99 eat", noShowVerdict(0.99) === "eat_the_loss");
ok("ratio 0 eat", noShowVerdict(0) === "eat_the_loss");
ok("ratio 100 buy", noShowVerdict(100) === "buy_stack");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(salesCallNoShowCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in salesCallNoShowCostTool.outputExample));
ok("outputExample numbers are numbers", ["no_shows", "self_rescheduled", "residual_no_shows", "stack_recovered", "revenue_per_demo_usd", "monthly_no_show_loss_usd", "recovered_revenue_usd", "net_gain_usd", "payback_ratio"].every((k) => typeof salesCallNoShowCostTool.outputExample[k] === "number"));
const exampleRun = await salesCallNoShowCostTool.run(salesCallNoShowCostTool.validate(salesCallNoShowCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === salesCallNoShowCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("money rounded to 2 decimals", ["revenue_per_demo_usd", "monthly_no_show_loss_usd", "recovered_revenue_usd", "net_gain_usd"].every((k) => Math.round(exampleRun[k] * 100) === exampleRun[k] * 100));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
