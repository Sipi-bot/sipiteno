// tests-x402/test-signature-sla.mjs — offline checks for x402-signature-sla
import { sigSla, sigSlaVerdict, sigSlaTool } from "../api/_lib/x402tools/x402-signature-sla.mjs";

const base = {
  deal_value_usd: 8000,
  days_waiting: 4,
  close_probability_pct: 35,
  daily_decay_pct: 2,
  chase_cost_usd: 25,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", sigSlaTool.slug === "x402-signature-sla");
ok("priceAtomic", sigSlaTool.priceAtomic === 2000);
ok("priceLabel", sigSlaTool.priceLabel === "0.002");
ok("description length", sigSlaTool.description.length <= 450);
ok("description has slug", sigSlaTool.description.includes("x402-signature-sla"));
ok("required present", Array.isArray(sigSlaTool.required) && sigSlaTool.required.length === 2);
ok("exampleQuery all strings", Object.values(sigSlaTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors (SCREAMING_SNAKE)
ok("missing deal_value", sigSlaTool.validate({ ...base, deal_value_usd: undefined }).error === "DEAL_VALUE_REQUIRED");
ok("zero deal_value", sigSlaTool.validate({ ...base, deal_value_usd: 0 }).error === "DEAL_VALUE_INVALID (want: positive number)");
ok("negative deal_value", sigSlaTool.validate({ ...base, deal_value_usd: -100 }).error.startsWith("DEAL_VALUE_INVALID"));
ok("missing days_waiting", sigSlaTool.validate({ ...base, days_waiting: undefined }).error === "DAYS_WAITING_REQUIRED");
ok("fractional days_waiting", sigSlaTool.validate({ ...base, days_waiting: 2.5 }).error === "DAYS_WAITING_INVALID (want: integer >= 0)");
ok("negative days_waiting", sigSlaTool.validate({ ...base, days_waiting: -1 }).error.startsWith("DAYS_WAITING_INVALID"));
ok("low close_probability", sigSlaTool.validate({ ...base, close_probability_pct: 4 }).error === "CLOSE_PROBABILITY_INVALID (want: number 5-95)");
ok("high close_probability", sigSlaTool.validate({ ...base, close_probability_pct: 96 }).error.startsWith("CLOSE_PROBABILITY_INVALID"));
ok("negative daily_decay", sigSlaTool.validate({ ...base, daily_decay_pct: -0.1 }).error === "DAILY_DECAY_INVALID (want: number 0-10)");
ok("high daily_decay", sigSlaTool.validate({ ...base, daily_decay_pct: 11 }).error.startsWith("DAILY_DECAY_INVALID"));
ok("negative chase_cost", sigSlaTool.validate({ ...base, chase_cost_usd: -5 }).error === "CHASE_COST_INVALID (want: non-negative number)");
ok("valid passes", sigSlaTool.validate(base).ok === true);
ok("value coerced", sigSlaTool.validate({ deal_value_usd: "8000", days_waiting: "4" }).value.close_probability_pct === 30);

// verdict branches
ok("escalate by days", sigSlaVerdict({ days_waiting: 7, value_loss_usd: 1 }) === "escalate_today");
ok("escalate by loss", sigSlaVerdict({ days_waiting: 1, value_loss_usd: 500 }) === "escalate_today");
ok("nudge day 3", sigSlaVerdict({ days_waiting: 3, value_loss_usd: 10 }) === "nudge_day_3");
ok("nudge day 6", sigSlaVerdict({ days_waiting: 6, value_loss_usd: 100 }) === "nudge_day_3");
ok("window day 0", sigSlaVerdict({ days_waiting: 0, value_loss_usd: 0 }) === "still_in_window");
ok("window day 2", sigSlaVerdict({ days_waiting: 2, value_loss_usd: 499 }) === "still_in_window");

// hand-computed fixture: 8000*0.35 = 2800; 2800*0.98^4 = 2582.63; loss 217.37; total 242.37
const r = sigSla(base);
ok("fixture decayed", r.decayed_value_usd === 2582.63);
ok("fixture loss", r.value_loss_usd === 217.37);
ok("fixture total", r.total_delay_cost_usd === 242.37);
ok("fixture verdict nudge", r.verdict === "nudge_day_3");
ok("fixture headline cites loss", r.headline.includes("217.37"));

// zero-day and rounding behavior
ok("day 0 no decay", sigSla({ ...base, days_waiting: 0 }).value_loss_usd === 0);
ok("day 0 total is chase", sigSla({ ...base, days_waiting: 0 }).total_delay_cost_usd === 25);
ok("day 0 verdict window", sigSla({ ...base, days_waiting: 0 }).verdict === "still_in_window");
ok("0% decay keeps value", sigSla({ ...base, daily_decay_pct: 0 }).decayed_value_usd === 2800);
ok("rounds to 2dp", sigSla({ deal_value_usd: 1000, days_waiting: 1, close_probability_pct: 33, daily_decay_pct: 3, chase_cost_usd: 0 }).decayed_value_usd === 320.1);

// outputExample matches schema and a real run
const schema = sigSlaTool.outputSchema;
const ex = sigSlaTool.outputExample;
ok("example keys match schema", Object.keys(ex).length === Object.keys(schema.properties).length && Object.keys(ex).every((k) => k in schema.properties));
ok("example types match schema", Object.entries(ex).every(([k, v]) => schema.properties[k].type === (typeof v === "number" ? "number" : "string")));
ok("example required covered", schema.required.every((k) => k in ex));
const live = await sigSlaTool.run(sigSlaTool.exampleQuery);
ok("example matches live run", JSON.stringify(live) === JSON.stringify(ex));
ok("run rejects bad input", (await sigSlaTool.run({ ...base, deal_value_usd: -1 })).error === "DEAL_VALUE_INVALID (want: positive number)");
ok("copy is rich", [r.money_note, r.headline, r.action].every((s) => typeof s === "string" && s.length > 30));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
