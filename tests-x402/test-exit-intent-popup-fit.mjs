// tests-x402/test-exit-intent-popup-fit.mjs — offline checks for x402-exit-intent-popup-fit
import { exitIntentVerdict, exitIntentPopupFit, exitIntentPopupFitTool } from "../api/_lib/x402tools/x402-exit-intent-popup-fit.mjs";

const base = {
  monthly_visitors: 40000,
  bounce_rate_pct: 55,
  popup_capture_pct_of_bouncers: 3,
  email_value_usd: 12,
  popup_tool_cost_usd: 99,
  annoyance_churn_pct: 1.5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", exitIntentPopupFitTool.slug === "x402-exit-intent-popup-fit");
ok("path", exitIntentPopupFitTool.path === "/api/x402/x402-exit-intent-popup-fit");
ok("method", exitIntentPopupFitTool.method === "GET");
ok("priceAtomic", exitIntentPopupFitTool.priceAtomic === 2000);
ok("priceLabel", exitIntentPopupFitTool.priceLabel === "0.002");
ok("serviceName", exitIntentPopupFitTool.serviceName === "Sipiteno Exit-Intent Popup Fit");
ok("tags", exitIntentPopupFitTool.tags.includes("agent-tools") && exitIntentPopupFitTool.tags.includes("microsaas-analog"));
ok("description length <= 500", exitIntentPopupFitTool.description.length <= 500);
ok("description has slug", exitIntentPopupFitTool.description.includes("x402-exit-intent-popup-fit"));
ok("required five", exitIntentPopupFitTool.required.length === 5
  && ["monthly_visitors", "bounce_rate_pct", "popup_capture_pct_of_bouncers", "email_value_usd", "popup_tool_cost_usd"].every((k) => exitIntentPopupFitTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(exitIntentPopupFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("params cover required", exitIntentPopupFitTool.required.every((k) => k in exitIntentPopupFitTool.params));
ok("params cover optional churn", "annoyance_churn_pct" in exitIntentPopupFitTool.params);
ok("export default is tool", (await import("../api/_lib/x402tools/x402-exit-intent-popup-fit.mjs")).default === exitIntentPopupFitTool);

// validate errors
ok("missing visitors", exitIntentPopupFitTool.validate({}).error === "MONTHLY_VISITORS_REQUIRED");
ok("blank visitors", exitIntentPopupFitTool.validate({ ...base, monthly_visitors: " " }).error === "MONTHLY_VISITORS_REQUIRED");
ok("visitors zero", exitIntentPopupFitTool.validate({ ...base, monthly_visitors: 0 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors non-integer", exitIntentPopupFitTool.validate({ ...base, monthly_visitors: 100.5 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("bounce missing", exitIntentPopupFitTool.validate({ ...base, bounce_rate_pct: undefined }).error === "BOUNCE_RATE_PCT_REQUIRED");
ok("bounce negative", exitIntentPopupFitTool.validate({ ...base, bounce_rate_pct: -1 }).error === "BOUNCE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("bounce > 100", exitIntentPopupFitTool.validate({ ...base, bounce_rate_pct: 101 }).error === "BOUNCE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("capture missing", exitIntentPopupFitTool.validate({ ...base, popup_capture_pct_of_bouncers: undefined }).error === "POPUP_CAPTURE_PCT_OF_BOUNCERS_REQUIRED");
ok("capture negative", exitIntentPopupFitTool.validate({ ...base, popup_capture_pct_of_bouncers: -0.5 }).error === "POPUP_CAPTURE_PCT_OF_BOUNCERS_INVALID (NUMBER 0..100)");
ok("capture > 100", exitIntentPopupFitTool.validate({ ...base, popup_capture_pct_of_bouncers: 100.1 }).error === "POPUP_CAPTURE_PCT_OF_BOUNCERS_INVALID (NUMBER 0..100)");
ok("email value missing", exitIntentPopupFitTool.validate({ ...base, email_value_usd: undefined }).error === "EMAIL_VALUE_USD_REQUIRED");
ok("email value zero", exitIntentPopupFitTool.validate({ ...base, email_value_usd: 0 }).error === "EMAIL_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("email value negative", exitIntentPopupFitTool.validate({ ...base, email_value_usd: -3 }).error === "EMAIL_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("tool cost missing", exitIntentPopupFitTool.validate({ ...base, popup_tool_cost_usd: undefined }).error === "POPUP_TOOL_COST_USD_REQUIRED");
ok("tool cost negative", exitIntentPopupFitTool.validate({ ...base, popup_tool_cost_usd: -1 }).error === "POPUP_TOOL_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("churn negative", exitIntentPopupFitTool.validate({ ...base, annoyance_churn_pct: -2 }).error === "ANNOYANCE_CHURN_PCT_INVALID (NUMBER 0..100)");
ok("churn > 100", exitIntentPopupFitTool.validate({ ...base, annoyance_churn_pct: 150 }).error === "ANNOYANCE_CHURN_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", exitIntentPopupFitTool.validate(base).ok === true);
ok("strings coerced", exitIntentPopupFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_visitors === 40000);

// defaults
const defaults = exitIntentPopupFitTool.validate({
  monthly_visitors: "40000", bounce_rate_pct: "55", popup_capture_pct_of_bouncers: "3", email_value_usd: "12", popup_tool_cost_usd: "99",
}).value;
ok("default churn 1", defaults.annoyance_churn_pct === 1);
ok("blank churn -> default 1", exitIntentPopupFitTool.validate({ ...base, annoyance_churn_pct: "  " }).value.annoyance_churn_pct === 1);

// verdict helper boundaries
ok("2x exact -> add_popup", exitIntentVerdict(200, 100) === "add_popup");
ok("just under 2x -> test_offer_first", exitIntentVerdict(199.99, 100) === "test_offer_first");
ok("just over 1x -> test_offer_first", exitIntentVerdict(100.01, 100) === "test_offer_first");
ok("exactly 1x -> skip_popup", exitIntentVerdict(100, 100) === "skip_popup");
ok("under 1x -> skip_popup", exitIntentVerdict(50, 100) === "skip_popup");
ok("0 value vs 0 cost -> add_popup", exitIntentVerdict(0, 0) === "add_popup");

// hand fixture = exampleQuery: 40000 visitors, 55% bounce ->
// bouncers 22000; capture 3% -> 660 emails worth 660*12 = 7920
// returning 18000, churn 1.5% -> 270 annoyed away = 3240 tax
// total cost 3339, net 4581, coverage 2.37x -> add_popup
const r = exitIntentPopupFit(base);
ok("bouncers 22000", r.bouncers === 22000);
ok("emails_captured 660", r.emails_captured === 660);
ok("email_value 7920", r.email_value_usd === 7920);
ok("tool_cost 99", r.tool_cost_usd === 99);
ok("annoyance_cost 3240", r.annoyance_cost_usd === 3240);
ok("total_cost 3339", r.total_cost_usd === 3339);
ok("net 4581", r.net_usd === 4581);
ok("fixture verdict add_popup", r.verdict === "add_popup");
ok("headline mentions 2.37x", r.headline.includes("2.37x"));
ok("headline mentions 22,000 bouncers", r.headline.includes("22,000 bouncers"));
ok("money_note popup pays", r.money_note.includes("pays for itself"));

// test_offer_first: 10000 visitors, 50% bounce -> 5000 bouncers, 2% -> 100 emails
// worth 1200; churn 1% of 5000 -> 50 annoyed = 600 tax; total 699, net 501
const thin = exitIntentPopupFit({ monthly_visitors: 10000, bounce_rate_pct: 50, popup_capture_pct_of_bouncers: 2, email_value_usd: 12, popup_tool_cost_usd: 99, annoyance_churn_pct: 1 });
ok("thin emails 100", thin.emails_captured === 100);
ok("thin value 1200", thin.email_value_usd === 1200);
ok("thin annoyance 600", thin.annoyance_cost_usd === 600);
ok("thin total 699", thin.total_cost_usd === 699);
ok("thin net 501", thin.net_usd === 501);
ok("thin verdict test_offer_first", thin.verdict === "test_offer_first");
ok("thin headline says only", thin.headline.includes("only 1.72x"));
ok("thin money_note too thin", thin.money_note.includes("too thin to commit"));

// skip_popup: same traffic, capture 1% -> 50 emails worth 600 < 699 total
const skip = exitIntentPopupFit({ monthly_visitors: 10000, bounce_rate_pct: 50, popup_capture_pct_of_bouncers: 1, email_value_usd: 12, popup_tool_cost_usd: 99, annoyance_churn_pct: 1 });
ok("skip value 600", skip.email_value_usd === 600);
ok("skip net -99", skip.net_usd === -99);
ok("skip verdict skip_popup", skip.verdict === "skip_popup");
ok("skip money_note net loss", skip.money_note.includes("net monthly loss"));

// zero capture: 0 emails forces skip regardless of costs
const nocap = exitIntentPopupFit({ monthly_visitors: 10000, bounce_rate_pct: 50, popup_capture_pct_of_bouncers: 0, email_value_usd: 12, popup_tool_cost_usd: 29, annoyance_churn_pct: 2 });
ok("zero capture emails 0", nocap.emails_captured === 0);
ok("zero capture value 0", nocap.email_value_usd === 0);
ok("zero capture verdict skip_popup", nocap.verdict === "skip_popup");
ok("zero capture money_note zero emails", nocap.money_note.includes("zero emails"));
ok("zero capture headline has 0 emails", nocap.headline.includes("yield 0 emails"));

// zero tool cost + zero churn: no cost side -> value stands, add_popup
const freetool = exitIntentPopupFit({ monthly_visitors: 1000, bounce_rate_pct: 80, popup_capture_pct_of_bouncers: 50, email_value_usd: 10, popup_tool_cost_usd: 0, annoyance_churn_pct: 0 });
ok("free tool emails 400", freetool.emails_captured === 400);
ok("free tool total 0", freetool.total_cost_usd === 0);
ok("free tool net equals value", freetool.net_usd === freetool.email_value_usd);
ok("free tool verdict add_popup", freetool.verdict === "add_popup");

// 100% bounce: no returning visitors -> annoyance tax collapses to 0
const allBounce = exitIntentPopupFit({ monthly_visitors: 20000, bounce_rate_pct: 100, popup_capture_pct_of_bouncers: 2, email_value_usd: 20, popup_tool_cost_usd: 50, annoyance_churn_pct: 10 });
ok("all bounce bouncers 20000", allBounce.bouncers === 20000);
ok("all bounce annoyance 0", allBounce.annoyance_cost_usd === 0);
ok("all bounce total = tool", allBounce.total_cost_usd === 50);
ok("all bounce verdict add_popup", allBounce.verdict === "add_popup");

// rounding: fractional emails and cents round to 2 decimals
const frac = exitIntentPopupFit({ monthly_visitors: 333, bounce_rate_pct: 33.3, popup_capture_pct_of_bouncers: 7.7, email_value_usd: 1.23, popup_tool_cost_usd: 19.99, annoyance_churn_pct: 2.5 });
ok("frac bouncers 110.89", frac.bouncers === 110.89);
ok("frac emails 8.54", frac.emails_captured === 8.54);
ok("frac value 10.5", frac.email_value_usd === 10.5);
ok("frac annoyance 6.83", frac.annoyance_cost_usd === 6.83);
ok("frac total 26.82", frac.total_cost_usd === 26.82);
ok("frac net -16.32", frac.net_usd === -16.32);

// pure deterministic
const again = exitIntentPopupFit(base);
ok("deterministic output", JSON.stringify(again) === JSON.stringify(r));
ok("run is async and pure", (await exitIntentPopupFitTool.run(base)) !== undefined);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(exitIntentPopupFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in exitIntentPopupFitTool.outputExample));
ok("schema keys match outputExample", Object.keys(exitIntentPopupFitTool.outputExample).length === schemaKeys.length);
ok("outputExample numbers are numbers", ["bouncers", "emails_captured", "email_value_usd", "tool_cost_usd", "annoyance_cost_usd", "total_cost_usd", "net_usd"].every((k) => typeof exitIntentPopupFitTool.outputExample[k] === "number"));
ok("outputExample verdict string", typeof exitIntentPopupFitTool.outputExample.verdict === "string");
const exampleRun = await exitIntentPopupFitTool.run(exitIntentPopupFitTool.validate(exitIntentPopupFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === exitIntentPopupFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("all three verdicts reachable", new Set([r.verdict, thin.verdict, skip.verdict, nocap.verdict, freetool.verdict, allBounce.verdict]).size === 3);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
