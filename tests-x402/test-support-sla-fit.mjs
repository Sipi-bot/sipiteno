// tests-x402/test-support-sla-fit.mjs — offline checks for x402-support-sla-fit
import { supportSlaFit, supportVerdict, supportSlaFitTool } from "../api/_lib/x402tools/x402-support-sla-fit.mjs";

const base = {
  tickets_monthly: 5000,
  avg_first_response_minutes: 6,
  sla_target_minutes: 4,
  staffing_cost_per_ticket_usd: 3.2,
  sla_price_premium_usd: 4,
  take_rate_pct: 50,
  churn_penalty_pct_optional: 25,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", supportSlaFitTool.slug === "x402-support-sla-fit");
ok("path", supportSlaFitTool.path === "/api/x402/x402-support-sla-fit");
ok("priceAtomic", supportSlaFitTool.priceAtomic === 2000);
ok("priceLabel", supportSlaFitTool.priceLabel === "0.002");
ok("description length <= 500", supportSlaFitTool.description.length <= 500);
ok("description has slug", supportSlaFitTool.description.includes("x402-support-sla-fit"));
ok("required count 6", supportSlaFitTool.required.length === 6);
ok("required has tickets", supportSlaFitTool.required.includes("tickets_monthly"));
ok("required has avg", supportSlaFitTool.required.includes("avg_first_response_minutes"));
ok("required has target", supportSlaFitTool.required.includes("sla_target_minutes"));
ok("required has cost", supportSlaFitTool.required.includes("staffing_cost_per_ticket_usd"));
ok("required has premium", supportSlaFitTool.required.includes("sla_price_premium_usd"));
ok("required has take", supportSlaFitTool.required.includes("take_rate_pct"));
ok("penalty not required", !supportSlaFitTool.required.includes("churn_penalty_pct_optional"));
ok("exampleQuery all strings", Object.values(supportSlaFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing tickets", supportSlaFitTool.validate({}).error === "TICKETS_MONTHLY_REQUIRED");
ok("blank tickets", supportSlaFitTool.validate({ tickets_monthly: " " }).error === "TICKETS_MONTHLY_REQUIRED");
ok("tickets zero", supportSlaFitTool.validate({ ...base, tickets_monthly: 0 }).error === "TICKETS_MONTHLY_INVALID (INTEGER >= 1)");
ok("tickets negative", supportSlaFitTool.validate({ ...base, tickets_monthly: -10 }).error === "TICKETS_MONTHLY_INVALID (INTEGER >= 1)");
ok("tickets non-integer", supportSlaFitTool.validate({ ...base, tickets_monthly: 5000.5 }).error === "TICKETS_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing avg", supportSlaFitTool.validate({ tickets_monthly: 5000 }).error === "AVG_FIRST_RESPONSE_MINUTES_REQUIRED");
ok("avg zero", supportSlaFitTool.validate({ ...base, avg_first_response_minutes: 0 }).error === "AVG_FIRST_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)");
ok("avg negative", supportSlaFitTool.validate({ ...base, avg_first_response_minutes: -6 }).error === "AVG_FIRST_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)");
ok("missing target", supportSlaFitTool.validate({ tickets_monthly: 5000, avg_first_response_minutes: 6 }).error === "SLA_TARGET_MINUTES_REQUIRED");
ok("target zero", supportSlaFitTool.validate({ ...base, sla_target_minutes: 0 }).error === "SLA_TARGET_MINUTES_INVALID (POSITIVE NUMBER)");
ok("missing cost", supportSlaFitTool.validate({ tickets_monthly: 5000, avg_first_response_minutes: 6, sla_target_minutes: 4 }).error === "STAFFING_COST_PER_TICKET_USD_REQUIRED");
ok("cost zero", supportSlaFitTool.validate({ ...base, staffing_cost_per_ticket_usd: 0 }).error === "STAFFING_COST_PER_TICKET_USD_INVALID (POSITIVE NUMBER)");
ok("missing premium", supportSlaFitTool.validate({ tickets_monthly: 5000, avg_first_response_minutes: 6, sla_target_minutes: 4, staffing_cost_per_ticket_usd: 3.2 }).error === "SLA_PRICE_PREMIUM_USD_REQUIRED");
ok("premium negative", supportSlaFitTool.validate({ ...base, sla_price_premium_usd: -1 }).error === "SLA_PRICE_PREMIUM_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("premium zero ok", supportSlaFitTool.validate({ ...base, sla_price_premium_usd: 0 }).ok === true);
ok("missing take", supportSlaFitTool.validate({ tickets_monthly: 5000, avg_first_response_minutes: 6, sla_target_minutes: 4, staffing_cost_per_ticket_usd: 3.2, sla_price_premium_usd: 4 }).error === "TAKE_RATE_PCT_REQUIRED");
ok("take over 100", supportSlaFitTool.validate({ ...base, take_rate_pct: 100.1 }).error === "TAKE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("take negative", supportSlaFitTool.validate({ ...base, take_rate_pct: -1 }).error === "TAKE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("penalty over 100", supportSlaFitTool.validate({ ...base, churn_penalty_pct_optional: 101 }).error === "CHURN_PENALTY_PCT_OPTIONAL_INVALID (NUMBER 0-100)");
ok("penalty negative", supportSlaFitTool.validate({ ...base, churn_penalty_pct_optional: -5 }).error === "CHURN_PENALTY_PCT_OPTIONAL_INVALID (NUMBER 0-100)");
ok("penalty empty string ok", supportSlaFitTool.validate({ ...base, churn_penalty_pct_optional: " " }).ok === true);
ok("valid passes", supportSlaFitTool.validate(base).ok === true);
ok("strings coerced", supportSlaFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.tickets_monthly === 5000);
ok("string penalty coerced", supportSlaFitTool.validate({ ...base, churn_penalty_pct_optional: "25" }).value.churn_penalty_pct_optional === 25);

// defaults
const defaults = supportSlaFitTool.validate({
  tickets_monthly: "100", avg_first_response_minutes: "6", sla_target_minutes: "4",
  staffing_cost_per_ticket_usd: "1", sla_price_premium_usd: "1", take_rate_pct: "10",
}).value;
ok("default penalty 0", defaults.churn_penalty_pct_optional === 0);

// hand fixture: 5000 tickets, avg 6 vs target 4 -> overage 50%, delta 5000*3.2*0.5 = 8000;
// take 50 -> 2500 priority tickets; premium 4 -> 10000; churn 25% -> 2500 saved;
// net 10000+2500-8000 = 4500; coverage 10000/8000 = 1.25 (sell_sla_tier)
const r = supportSlaFit(base);
ok("staffing_delta 8000", r.staffing_delta_usd === 8000);
ok("overage_pct 50", r.current_overage_pct === 50);
ok("priority_tickets 2500", r.priority_tickets === 2500);
ok("premium_revenue 10000", r.premium_revenue_usd === 10000);
ok("churn_saved 2500", r.churn_saved_usd === 2500);
ok("net 4500", r.net_sla_profit_usd === 4500);
ok("coverage 1.25", r.premium_coverage === 1.25);
ok("fixture verdict sell_sla_tier", r.verdict === "sell_sla_tier");
ok("headline mentions 8000.00", r.headline.includes("8000.00"));
ok("headline mentions net 4500.00", r.headline.includes("4500.00"));
ok("money_note margin-positive", r.money_note.includes("margin-positive"));
ok("action says re-run", r.action.includes("re-run"));

// rounding fixture: 3333 tickets, avg 8 vs target 4 -> overage 100%, delta 3333*2.37 = 7899.21;
// take 37.5 -> 1249.875 priority; premium 3.49 -> 4362.06; churn 12% -> 523.45;
// net 4362.06+523.45-7899.21 = -3013.70; coverage 0.55 (dont_promise)
const rounding = supportSlaFit({ tickets_monthly: 3333, avg_first_response_minutes: 8, sla_target_minutes: 4, staffing_cost_per_ticket_usd: 2.37, sla_price_premium_usd: 3.49, take_rate_pct: 37.5, churn_penalty_pct_optional: 12 });
ok("rounding staffing_delta 7899.21", rounding.staffing_delta_usd === 7899.21);
ok("rounding overage_pct 100", rounding.current_overage_pct === 100);
ok("rounding priority_tickets 1249.875", rounding.priority_tickets === 1249.875);
ok("rounding premium_revenue 4362.06", rounding.premium_revenue_usd === 4362.06);
ok("rounding churn_saved 523.45", rounding.churn_saved_usd === 523.45);
ok("rounding net -3013.70", rounding.net_sla_profit_usd === -3013.7);
ok("rounding coverage 0.55", rounding.premium_coverage === 0.55);
ok("rounding verdict dont_promise", rounding.verdict === "dont_promise");

// already compliant: avg under target -> zero delta, free fast lane even at take 0
const compliant = supportSlaFit({ ...base, avg_first_response_minutes: 3, sla_target_minutes: 4 });
ok("compliant delta 0", compliant.staffing_delta_usd === 0);
ok("compliant overage 0", compliant.current_overage_pct === 0);
ok("compliant coverage 0", compliant.premium_coverage === 0);
ok("compliant net = premium + churn", compliant.net_sla_profit_usd === 12500);
ok("compliant verdict free lane", compliant.verdict === "offer_free_fast_lane");
ok("compliant money_note zero staffing", compliant.money_note.includes("zero extra staffing"));
ok("compliant headline mentions 0.00", compliant.headline.includes("0.00"));

// avg exactly on target -> still zero delta
const exact = supportSlaFit({ ...base, avg_first_response_minutes: 4, sla_target_minutes: 4 });
ok("exact delta 0", exact.staffing_delta_usd === 0);
ok("exact verdict free lane", exact.verdict === "offer_free_fast_lane");

// breakeven: delta 1000, premium 500 + churn 500 -> net 0 -> free lane, not sell
const breakeven = supportSlaFit({ tickets_monthly: 1000, avg_first_response_minutes: 10, sla_target_minutes: 5, staffing_cost_per_ticket_usd: 1, sla_price_premium_usd: 2, take_rate_pct: 25, churn_penalty_pct_optional: 100 });
ok("breakeven delta 1000", breakeven.staffing_delta_usd === 1000);
ok("breakeven net 0", breakeven.net_sla_profit_usd === 0);
ok("breakeven coverage 0.5", breakeven.premium_coverage === 0.5);
ok("breakeven verdict free lane", breakeven.verdict === "offer_free_fast_lane");
ok("breakeven money_note zero margin", breakeven.money_note.includes("zero margin, zero trap"));

// churn penalty scales churn_saved with take rate; at take 75 it adds 3750 to net
const noPenalty = supportSlaFit({ ...base, churn_penalty_pct_optional: 0 });
ok("noPenalty churn_saved 0", noPenalty.churn_saved_usd === 0);
ok("noPenalty net 2000", noPenalty.net_sla_profit_usd === 2000);
ok("noPenalty still sell", noPenalty.verdict === "sell_sla_tier");
const penalty100 = supportSlaFit({ tickets_monthly: 1000, avg_first_response_minutes: 10, sla_target_minutes: 5, staffing_cost_per_ticket_usd: 1, sla_price_premium_usd: 2, take_rate_pct: 25, churn_penalty_pct_optional: 100 });
ok("penalty100 churn_saved 500", penalty100.churn_saved_usd === 500);
ok("penalty100 net 0", penalty100.net_sla_profit_usd === 0);

// take rate 0: nobody pays -> dont_promise on a real staffing delta
const take0 = supportSlaFit({ ...base, take_rate_pct: 0 });
ok("take0 priority 0", take0.priority_tickets === 0);
ok("take0 premium 0", take0.premium_revenue_usd === 0);
ok("take0 churn 0", take0.churn_saved_usd === 0);
ok("take0 net -8000", take0.net_sla_profit_usd === -8000);
ok("take0 verdict dont_promise", take0.verdict === "dont_promise");
ok("take0 money_note margin trap", take0.money_note.includes("margin trap"));

// premium 0: free promise with a staffing bill is still a trap
const freePremium = supportSlaFit({ ...base, sla_price_premium_usd: 0, churn_penalty_pct_optional: 0 });
ok("freePremium net -8000", freePremium.net_sla_profit_usd === -8000);
ok("freePremium verdict dont_promise", freePremium.verdict === "dont_promise");

// larger take rate lifts revenue monotonically; higher avg widens the delta
const take75 = supportSlaFit({ ...base, take_rate_pct: 75 });
ok("take75 priority 3750", take75.priority_tickets === 3750);
ok("take75 premium 15000", take75.premium_revenue_usd === 15000);
ok("take75 net 10750 (churn scales too)", take75.net_sla_profit_usd === 10750);
const avg9 = supportSlaFit({ ...base, avg_first_response_minutes: 9 });
ok("avg9 delta 20000 (1.25x overage)", avg9.staffing_delta_usd === 20000);
ok("avg9 overage 125", avg9.current_overage_pct === 125);
ok("avg9 harder to sell", avg9.net_sla_profit_usd < r.net_sla_profit_usd);

// verdict helper boundaries
ok("delta 0 -> free lane", supportVerdict(0, 100) === "offer_free_fast_lane");
ok("delta 0 net negative -> free lane", supportVerdict(0, -1) === "offer_free_fast_lane");
ok("delta>0 net>0 -> sell", supportVerdict(100, 1) === "sell_sla_tier");
ok("delta>0 net 0 -> free lane (breakeven)", supportVerdict(100, 0) === "offer_free_fast_lane");
ok("delta>0 net<0 -> dont_promise", supportVerdict(100, -0.01) === "dont_promise");

// determinism: same input twice, identical output
const again = supportSlaFit(base);
ok("deterministic object", JSON.stringify(again) === JSON.stringify(r));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(supportSlaFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in supportSlaFitTool.outputExample));
ok("schema keys match outputExample", schemaKeys.length === Object.keys(supportSlaFitTool.outputExample).length);
ok("outputExample numbers are numbers", ["staffing_delta_usd", "current_overage_pct", "priority_tickets", "premium_revenue_usd", "churn_saved_usd", "net_sla_profit_usd", "premium_coverage"].every((k) => typeof supportSlaFitTool.outputExample[k] === "number"));
const exampleRun = await supportSlaFitTool.run(supportSlaFitTool.validate(supportSlaFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === supportSlaFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money_note present", typeof exampleRun.money_note === "string" && exampleRun.money_note.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
