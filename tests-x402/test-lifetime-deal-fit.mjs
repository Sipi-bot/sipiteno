// tests-x402/test-lifetime-deal-fit.mjs — offline checks
import { lifetimeDealFitTool } from "../api/_lib/x402tools/x402-lifetime-deal-fit.mjs";

const t = lifetimeDealFitTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-lifetime-deal-fit");
ok("path", t.path === "/api/x402/x402-lifetime-deal-fit");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-lifetime-deal-fit") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("gross 20700", res.gross_ltd_usd === 20700);
ok("refunds 3105", res.refunds_usd === 3105);
ok("net cash 17595", res.net_cash_usd === 17595);
ok("support 4500", res.support_first_year_usd === 4500);
ok("foregone 21600", res.recurring_foregone_usd === 21600);
ok("total cost 26100", res.total_cost_usd === 26100);
ok("cap_ltd verdict", res.verdict === "cap_ltd");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("refund_rate_pct/100"));
// avoid_ltd: high ARPU long lifetime -> total cost >= 2x net (29x14x300 = 121800 + 4500 vs net 17595)
ok("avoid_ltd verdict", t.run({ seats_sold: 300, price_ltd_usd: 69, avg_monthly_value_usd: 29, avg_lifetime_months: 14, support_cost_usd_per_seat_year: 15, refund_rate_pct: 15 }).verdict === "avoid_ltd");
// run_ltd: low ARPU short lifetime -> total 9900 < net 17595
ok("run_ltd verdict", t.run({ seats_sold: 300, price_ltd_usd: 69, avg_monthly_value_usd: 3, avg_lifetime_months: 6, support_cost_usd_per_seat_year: 15, refund_rate_pct: 15 }).verdict === "run_ltd");
// boundary: total exactly 2x net -> avoid_ltd. seats 100, ltd 100, refund 0 -> net 10000; monthly 50, life 4 -> foregone 20000... need total = 20000 exactly: support 0 -> 20000 = 2x10000 -> avoid_ltd
ok("boundary exactly 2x is avoid_ltd", t.run({ seats_sold: 100, price_ltd_usd: 100, avg_monthly_value_usd: 50, avg_lifetime_months: 4, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 }).verdict === "avoid_ltd");
// just under 2x: monthly 49.9 -> foregone 19960 < 20000 -> cap_ltd
ok("boundary just under 2x is cap_ltd", t.run({ seats_sold: 100, price_ltd_usd: 100, avg_monthly_value_usd: 49.9, avg_lifetime_months: 4, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 }).verdict === "cap_ltd");
// boundary: total exactly equal to net -> cap_ltd. net 10000, foregone 10000 (monthly 25, life 4), support 0
ok("boundary exactly 1x is cap_ltd", t.run({ seats_sold: 100, price_ltd_usd: 100, avg_monthly_value_usd: 25, avg_lifetime_months: 4, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 }).verdict === "cap_ltd");
// just under 1x: monthly 24.9 -> 9960 < 10000 -> run_ltd
ok("boundary just under 1x is run_ltd", t.run({ seats_sold: 100, price_ltd_usd: 100, avg_monthly_value_usd: 24.9, avg_lifetime_months: 4, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 }).verdict === "run_ltd");
// zero seats: all zeros, no division blowup
const zero = t.run({ seats_sold: 0, price_ltd_usd: 0, avg_monthly_value_usd: 0, avg_lifetime_months: 0, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 });
ok("zero seats cost_fine... verdict", zero.verdict === "avoid_ltd" && zero.net_cash_usd === 0); // 0 >= 2*0 -> avoid branch fires
ok("fractional lifetime months accepted", t.run({ seats_sold: 100, price_ltd_usd: 100, avg_monthly_value_usd: 10, avg_lifetime_months: 6.5, support_cost_usd_per_seat_year: 0, refund_rate_pct: 0 }).recurring_foregone_usd === 6500);
ok("bad refund 101 rejected", t.validate({ seats_sold: 1, price_ltd_usd: 10, avg_monthly_value_usd: 5, avg_lifetime_months: 6, support_cost_usd_per_seat_year: 1, refund_rate_pct: 101 }).ok === false);
ok("fractional seats rejected", t.validate({ seats_sold: 1.5, price_ltd_usd: 10, avg_monthly_value_usd: 5, avg_lifetime_months: 6, support_cost_usd_per_seat_year: 1, refund_rate_pct: 0 }).ok === false);
ok("negative price rejected", t.validate({ seats_sold: 1, price_ltd_usd: -1, avg_monthly_value_usd: 5, avg_lifetime_months: 6, support_cost_usd_per_seat_year: 1, refund_rate_pct: 0 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
