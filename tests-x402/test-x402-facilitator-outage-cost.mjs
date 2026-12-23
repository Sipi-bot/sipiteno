// tests-x402/test-x402-facilitator-outage-cost.mjs — offline checks for x402-facilitator-outage-cost
import { outageCost, outageVerdict, outageCostTool } from "../api/_lib/x402tools/x402-facilitator-outage-cost.mjs";

const base = {
  calls_per_month: 500000,
  avg_price_usd: 0.15,
  facilitator_uptime_pct: 99.2,
  retry_success_pct: 40,
  redundant_facilitator_cost_usd: 30,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", outageCostTool.slug === "x402-facilitator-outage-cost");
ok("priceAtomic", outageCostTool.priceAtomic === 2000);
ok("priceLabel", outageCostTool.priceLabel === "0.002");
ok("description length <= 500", outageCostTool.description.length <= 500);
ok("description has slug", outageCostTool.description.includes("x402-facilitator-outage-cost"));
ok("required triple", outageCostTool.required.length === 3);
ok("exampleQuery all strings", Object.values(outageCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("tags include microsaas-analog", outageCostTool.tags.includes("microsaas-analog") && outageCostTool.tags.includes("agent-tools"));

// validate errors
ok("missing calls", outageCostTool.validate({}).error === "CALLS_PER_MONTH_REQUIRED");
ok("zero calls", outageCostTool.validate({ ...base, calls_per_month: 0 }).error === "CALLS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("negative calls", outageCostTool.validate({ ...base, calls_per_month: -5 }).error === "CALLS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("non-integer calls", outageCostTool.validate({ ...base, calls_per_month: 1.5 }).error === "CALLS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing price", outageCostTool.validate({ ...base, avg_price_usd: undefined }).error === "AVG_PRICE_USD_REQUIRED");
ok("zero price", outageCostTool.validate({ ...base, avg_price_usd: 0 }).error === "AVG_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("negative price", outageCostTool.validate({ ...base, avg_price_usd: -0.1 }).error === "AVG_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("uptime 0 invalid", outageCostTool.validate({ ...base, facilitator_uptime_pct: 0 }).error === "FACILITATOR_UPTIME_PCT_INVALID (NUMBER 0 < X < 100)");
ok("uptime 100 invalid", outageCostTool.validate({ ...base, facilitator_uptime_pct: 100 }).error === "FACILITATOR_UPTIME_PCT_INVALID (NUMBER 0 < X < 100)");
ok("uptime missing", outageCostTool.validate({ ...base, facilitator_uptime_pct: undefined }).error === "FACILITATOR_UPTIME_PCT_REQUIRED");
ok("retry over 100", outageCostTool.validate({ ...base, retry_success_pct: 101 }).error === "RETRY_SUCCESS_PCT_INVALID (NUMBER 0-100)");
ok("retry negative", outageCostTool.validate({ ...base, retry_success_pct: -1 }).error === "RETRY_SUCCESS_PCT_INVALID (NUMBER 0-100)");
ok("negative backup cost", outageCostTool.validate({ ...base, redundant_facilitator_cost_usd: -1 }).error === "REDUNDANT_FACILITATOR_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", outageCostTool.validate(base).ok === true);
ok("strings coerced", outageCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.calls_per_month === 500000);

// defaults
const defaults = outageCostTool.validate({ calls_per_month: "1000", avg_price_usd: "0.05", facilitator_uptime_pct: "99.9" }).value;
ok("default retry 40", defaults.retry_success_pct === 40);
ok("default backup cost 30", defaults.redundant_facilitator_cost_usd === 30);

// hand fixture: 500000 calls, 99.2% uptime -> 0.8% downtime = 4000 calls at risk,
// gross 4000 * 0.15 = 600; retry 40% recovers 240; net lost 360; backup 30 -> 12x payback
const r = outageCost(base);
ok("downtime_share_pct 0.8", r.downtime_share_pct === 0.8);
ok("downtime_hours 5.84", r.downtime_hours === 5.84);
ok("calls_at_risk 4000", r.calls_at_risk === 4000);
ok("gross_at_risk 600", r.gross_at_risk === 600);
ok("recovered_via_retry 240", r.recovered_via_retry === 240);
ok("net_lost 360", r.net_lost === 360);
ok("backup_payback_x 12", r.backup_payback_x === 12);
ok("fixture verdict add_backup_facilitator", r.verdict === "add_backup_facilitator");
ok("headline mentions 360.00", r.headline.includes("360.00"));
ok("headline mentions 12x", r.headline.includes("12x"));
ok("money_note revenue hole", r.money_note.includes("revenue hole"));

// boundary: net_lost exactly 3x backup -> add_backup (>=). 100000 calls, 0.5 price,
// 99.5 uptime -> 500 calls, gross 250, retry 40% -> net 150 = 5x30 -> backup verdict
const five = outageCost({ ...base, calls_per_month: 100000, avg_price_usd: 0.5, facilitator_uptime_pct: 99.5 });
ok("5x backup verdict", five.verdict === "add_backup_facilitator" && five.net_lost === 150);

// boundary: net_lost exactly 3x = add_backup; just under -> retry queue.
// 30000 calls, 0.05 price, 99.9 uptime -> 30 calls, gross 1.5, retry 40% -> net 0.9
const tiny = outageCost({ ...base, calls_per_month: 30000, avg_price_usd: 0.05, facilitator_uptime_pct: 99.9 });
ok("tiny net_lost 0.9", tiny.net_lost === 0.9);
ok("tiny verdict single_facilitator_fine", tiny.verdict === "single_facilitator_fine");

// boundary: exactly 1x backup -> retry queue (>= backup, < 3x).
// 40000 calls, 0.05 price, 99.5 uptime -> 200 calls, gross 10, retry 40% -> net 6 < 30 -> fine.
// For exactly 1x: gross 50, retry 0% -> net 50 = 1x backup. 50000 calls, 0.05, 99% uptime (730h... 1% -> 500 calls)
const oneX = outageCost({ ...base, calls_per_month: 50000, avg_price_usd: 0.05, facilitator_uptime_pct: 99.9, retry_success_pct: 0 });
// 99.9 -> 50 calls at risk, gross 2.5, retry 0 -> net 2.5 < 30 -> fine. Use bigger: 600000 calls, 0.5, 99.9 -> 600 calls, gross 300, retry 0 -> 300 -> 10x backup
const tenX = outageCost({ ...base, calls_per_month: 600000, avg_price_usd: 0.5, facilitator_uptime_pct: 99.9, retry_success_pct: 0 });
ok("10x no-retry verdict", tenX.verdict === "add_backup_facilitator" && tenX.net_lost === 300 && tenX.recovered_via_retry === 0);

// exactly 1x: 60000 calls, 0.1 price, 99.5 uptime, retry 0 -> 300 calls, gross 30, net 30 = 1x backup
const exactlyOne = outageCost({ ...base, calls_per_month: 60000, avg_price_usd: 0.1, facilitator_uptime_pct: 99.5, retry_success_pct: 0 });
ok("exactly 1x -> add_retry_queue_first", exactlyOne.verdict === "add_retry_queue_first" && exactlyOne.net_lost === 30);

// verdict helper direct
ok("verdict helper backup", outageVerdict(90, 30) === "add_backup_facilitator");
ok("verdict helper retry", outageVerdict(30, 30) === "add_retry_queue_first");
ok("verdict helper fine", outageVerdict(29.99, 30) === "single_facilitator_fine");

// rounding: 12345 calls, 0.03 price, 99.7 uptime -> 0.3% -> 37.035 -> 37 calls, gross 1.11
const odd = outageCost({ ...base, calls_per_month: 12345, avg_price_usd: 0.03, facilitator_uptime_pct: 99.7 });
ok("odd calls_at_risk 37", odd.calls_at_risk === 37);
ok("odd gross 1.11", odd.gross_at_risk === 1.11);

// high availability seller: 99.99 uptime, huge volume still matters
// 2000000 calls, 0.05, 99.99 -> 200 calls at risk, gross 10, retry 40 -> net 6 -> fine
const ha = outageCost({ ...base, calls_per_month: 2000000, avg_price_usd: 0.05, facilitator_uptime_pct: 99.99 });
ok("ha calls_at_risk 200", ha.calls_at_risk === 200);
ok("ha verdict fine", ha.verdict === "single_facilitator_fine");

// output schema keys
const keys = Object.keys(r);
for (const k of outageCostTool.outputSchema.required) ok(`output has ${k}`, keys.includes(k));

console.log(`pass ${pass} fail ${fail}`);
process.exit(fail === 0 ? 0 : 1);
