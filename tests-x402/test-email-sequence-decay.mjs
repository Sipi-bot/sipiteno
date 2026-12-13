// tests-x402/test-email-sequence-decay.mjs — offline checks for x402-email-sequence-decay
import { emailSequenceDecay, emailVerdict, emailSequenceDecayTool } from "../api/_lib/x402tools/x402-email-sequence-decay.mjs";

const base = {
  list_size: 12000,
  open_rate_now_pct: 22,
  open_rate_90d_ago_pct: 34,
  sends_per_month: 8,
  revenue_per_open_usd: 0.35,
  redesign_cost_usd: 1500,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", emailSequenceDecayTool.slug === "x402-email-sequence-decay");
ok("path", emailSequenceDecayTool.path === "/api/x402/x402-email-sequence-decay");
ok("priceAtomic", emailSequenceDecayTool.priceAtomic === 2000);
ok("priceLabel", emailSequenceDecayTool.priceLabel === "0.002");
ok("description length <= 500", emailSequenceDecayTool.description.length <= 500);
ok("description has slug", emailSequenceDecayTool.description.includes("x402-email-sequence-decay"));
ok("required trio", emailSequenceDecayTool.required.length === 3 && emailSequenceDecayTool.required.includes("list_size") && emailSequenceDecayTool.required.includes("open_rate_now_pct") && emailSequenceDecayTool.required.includes("open_rate_90d_ago_pct"));
ok("exampleQuery all strings", Object.values(emailSequenceDecayTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all six params", ["list_size", "open_rate_now_pct", "open_rate_90d_ago_pct", "sends_per_month", "revenue_per_open_usd", "redesign_cost_usd"].every((k) => k in emailSequenceDecayTool.exampleQuery));

// validate errors
ok("missing list_size", emailSequenceDecayTool.validate({}).error === "LIST_SIZE_REQUIRED");
ok("blank list_size", emailSequenceDecayTool.validate({ list_size: " " }).error === "LIST_SIZE_REQUIRED");
ok("list_size zero", emailSequenceDecayTool.validate({ ...base, list_size: 0 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("list_size negative", emailSequenceDecayTool.validate({ ...base, list_size: -3 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("list_size non-integer", emailSequenceDecayTool.validate({ ...base, list_size: 2.5 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("missing now rate", emailSequenceDecayTool.validate({ list_size: 12000 }).error === "OPEN_RATE_NOW_PCT_REQUIRED");
ok("now rate above 100", emailSequenceDecayTool.validate({ ...base, open_rate_now_pct: 101 }).error === "OPEN_RATE_NOW_PCT_INVALID (NUMBER 0-100)");
ok("now rate negative", emailSequenceDecayTool.validate({ ...base, open_rate_now_pct: -1 }).error === "OPEN_RATE_NOW_PCT_INVALID (NUMBER 0-100)");
ok("missing 90d-ago rate", emailSequenceDecayTool.validate({ list_size: 12000, open_rate_now_pct: 22 }).error === "OPEN_RATE_90D_AGO_PCT_REQUIRED");
ok("90d-ago rate above 100", emailSequenceDecayTool.validate({ ...base, open_rate_90d_ago_pct: 150 }).error === "OPEN_RATE_90D_AGO_PCT_INVALID (NUMBER 0-100)");
ok("sends zero", emailSequenceDecayTool.validate({ ...base, sends_per_month: 0 }).error === "SENDS_PER_MONTH_INVALID (POSITIVE NUMBER)");
ok("sends negative", emailSequenceDecayTool.validate({ ...base, sends_per_month: -2 }).error === "SENDS_PER_MONTH_INVALID (POSITIVE NUMBER)");
ok("revenue negative", emailSequenceDecayTool.validate({ ...base, revenue_per_open_usd: -0.5 }).error === "REVENUE_PER_OPEN_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("redesign negative", emailSequenceDecayTool.validate({ ...base, redesign_cost_usd: -100 }).error === "REDESIGN_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", emailSequenceDecayTool.validate(base).ok === true);
ok("strings coerced", emailSequenceDecayTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.list_size === 12000);

// defaults
const defaults = emailSequenceDecayTool.validate({ list_size: "1000", open_rate_now_pct: "20", open_rate_90d_ago_pct: "30" }).value;
ok("default sends 8", defaults.sends_per_month === 8);
ok("default revenue 0.35", defaults.revenue_per_open_usd === 0.35);
ok("default redesign 1500", defaults.redesign_cost_usd === 1500);

// hand fixture: decay r2(34-22)=12; pace r4(12/3)=4; opens r2(12000*8*34/100)=32640;
// lost r2(0.04*0.35*32640)=456.96; payback r2(1500/456.96)=3.28 (rotate_now); floor (22-5)/4=4.25
const r = emailSequenceDecay(base);
ok("decay 12", r.decay_pct_per_90d === 12);
ok("pace 4", r.decay_pct_per_month === 4);
ok("months_to_floor 4.25", r.months_to_floor === 4.25);
ok("lost_monthly 456.96", r.lost_monthly_usd === 456.96);
ok("payback 3.28", r.redesign_payback_months === 3.28);
ok("fixture verdict rotate_now", r.verdict === "rotate_now");
ok("headline mentions 456.96", r.headline.includes("456.96"));
ok("money_note four months", r.money_note.includes("four months"));

// rounding fixture: decay r2(41.37-30)=11.37; pace r4(11.37/3)=3.79; opens r2(3333*7*41.37/100)=9652.03;
// lost r2(0.0379*0.42*9652.03)=153.64; payback r2(900/153.64)=5.86 (plan_rotation); floor r2(25/3.79)=6.6
const rounding = emailSequenceDecay({ list_size: 3333, open_rate_now_pct: 30, open_rate_90d_ago_pct: 41.37, sends_per_month: 7, revenue_per_open_usd: 0.42, redesign_cost_usd: 900 });
ok("rounding decay", rounding.decay_pct_per_90d === 11.37);
ok("rounding pace r4", rounding.decay_pct_per_month === 3.79);
ok("rounding months_to_floor", rounding.months_to_floor === 6.6);
ok("rounding lost r2", rounding.lost_monthly_usd === 153.64);
ok("rounding payback r2", rounding.redesign_payback_months === 5.86);
ok("rounding verdict plan_rotation", rounding.verdict === "plan_rotation");

// boundary 4: payback exactly 4 -> plan_rotation (rotate_now is strictly < 4)
const atFour = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 97, open_rate_90d_ago_pct: 100, sends_per_month: 1, revenue_per_open_usd: 37.5, redesign_cost_usd: 1500 });
ok("boundary4 payback 4", atFour.redesign_payback_months === 4);
ok("boundary4 plan_rotation", atFour.verdict === "plan_rotation");

// just under 4 -> rotate_now
const underFour = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 97, open_rate_90d_ago_pct: 100, sends_per_month: 1, revenue_per_open_usd: 40, redesign_cost_usd: 1500 });
ok("under4 payback 3.75", underFour.redesign_payback_months === 3.75);
ok("under4 rotate_now", underFour.verdict === "rotate_now");

// boundary 10: payback exactly 10 -> plan_rotation; above 10 -> healthy_sequence
const atTen = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 97, open_rate_90d_ago_pct: 100, sends_per_month: 1, revenue_per_open_usd: 15, redesign_cost_usd: 1500 });
ok("boundary10 payback 10", atTen.redesign_payback_months === 10);
ok("boundary10 plan_rotation", atTen.verdict === "plan_rotation");
const overTen = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 97, open_rate_90d_ago_pct: 100, sends_per_month: 1, revenue_per_open_usd: 14, redesign_cost_usd: 1500 });
ok("over10 payback", overTen.redesign_payback_months === 10.71);
ok("over10 healthy", overTen.verdict === "healthy_sequence");

// decay < 2 guard: even a trivial payback stays healthy while decay is under 2
const guard = emailSequenceDecay({ list_size: 50000, open_rate_now_pct: 18.5, open_rate_90d_ago_pct: 20, sends_per_month: 10, revenue_per_open_usd: 50, redesign_cost_usd: 1500 });
ok("guard decay 1.5", guard.decay_pct_per_90d === 1.5);
ok("guard payback 0.06", guard.redesign_payback_months === 0.06);
ok("guard healthy_sequence", guard.verdict === "healthy_sequence");

// floor math: rate already at/below the 5% floor -> 0 months
const atFloor = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 4, open_rate_90d_ago_pct: 20 });
ok("floor reached -> 0", atFloor.months_to_floor === 0);

// no decay: pace 0 -> nulls across the board, healthy
const flat = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 25, open_rate_90d_ago_pct: 25 });
ok("flat pace 0", flat.decay_pct_per_month === 0);
ok("flat months_to_floor null", flat.months_to_floor === null);
ok("flat lost 0", flat.lost_monthly_usd === 0);
ok("flat payback null", flat.redesign_payback_months === null);
ok("flat healthy", flat.verdict === "healthy_sequence");

// improving sequence (negative decay) is healthy and never hits the floor
const improving = emailSequenceDecay({ list_size: 1000, open_rate_now_pct: 30, open_rate_90d_ago_pct: 25 });
ok("improving decay -5", improving.decay_pct_per_90d === -5);
ok("improving floor null", improving.months_to_floor === null);
ok("improving healthy", improving.verdict === "healthy_sequence");

// verdict helper boundaries
ok("verdict decay<2 healthy", emailVerdict(1.9, 0.5) === "healthy_sequence");
ok("verdict decay=2 payback<4 rotate", emailVerdict(2, 3.99) === "rotate_now");
ok("verdict payback=4 plan", emailVerdict(2, 4) === "plan_rotation");
ok("verdict payback=10 plan", emailVerdict(2, 10) === "plan_rotation");
ok("verdict payback>10 healthy", emailVerdict(2, 10.01) === "healthy_sequence");
ok("verdict null payback healthy", emailVerdict(2, null) === "healthy_sequence");

// outputExample matches schema + live run on exampleQuery (byte-identical JSON)
const schemaKeys = Object.keys(emailSequenceDecayTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in emailSequenceDecayTool.outputExample));
ok("outputExample numbers are numbers", ["decay_pct_per_90d", "decay_pct_per_month", "lost_monthly_usd"].every((k) => typeof emailSequenceDecayTool.outputExample[k] === "number"));
const exampleRun = await emailSequenceDecayTool.run(emailSequenceDecayTool.validate(emailSequenceDecayTool.exampleQuery).value);
ok("example run byte-identical to outputExample", JSON.stringify(exampleRun) === JSON.stringify(emailSequenceDecayTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
