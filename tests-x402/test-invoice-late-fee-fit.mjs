// tests-x402/test-invoice-late-fee-fit.mjs — offline checks for x402-invoice-late-fee-fit
import { invoiceLateFeeFit, lateFeeVerdict, invoiceLateFeeFitTool } from "../api/_lib/x402tools/x402-invoice-late-fee-fit.mjs";
import defaultExport from "../api/_lib/x402tools/x402-invoice-late-fee-fit.mjs";

const base = {
  invoices_monthly: 200,
  avg_invoice_usd: 450,
  late_rate_pct: 30,
  avg_days_late: 14,
  dunning_emails_sent: 2,
  payment_success_uplift_pct: 35,
  fee_pct: 2,
  relationship_risk_pct: 1.5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", invoiceLateFeeFitTool.slug === "x402-invoice-late-fee-fit");
ok("path", invoiceLateFeeFitTool.path === "/api/x402/x402-invoice-late-fee-fit");
ok("priceAtomic", invoiceLateFeeFitTool.priceAtomic === 2000);
ok("priceLabel", invoiceLateFeeFitTool.priceLabel === "0.002");
ok("description length <= 500", invoiceLateFeeFitTool.description.length <= 500);
ok("description has slug", invoiceLateFeeFitTool.description.includes("x402-invoice-late-fee-fit"));
ok("required pair", invoiceLateFeeFitTool.required.length === 2 && invoiceLateFeeFitTool.required.includes("invoices_monthly") && invoiceLateFeeFitTool.required.includes("avg_invoice_usd"));
ok("exampleQuery all strings", Object.values(invoiceLateFeeFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("params cover all 8 inputs", ["invoices_monthly","avg_invoice_usd","late_rate_pct","avg_days_late","dunning_emails_sent","payment_success_uplift_pct","fee_pct","relationship_risk_pct"].every((k) => k in invoiceLateFeeFitTool.params));
ok("outputSchema 14 fields", invoiceLateFeeFitTool.outputSchema.required.length === 14);
ok("default export is tool", defaultExport === invoiceLateFeeFitTool);

// validate errors
ok("missing invoices", invoiceLateFeeFitTool.validate({}).error === "INVOICES_MONTHLY_REQUIRED");
ok("blank invoices", invoiceLateFeeFitTool.validate({ invoices_monthly: " " }).error === "INVOICES_MONTHLY_REQUIRED");
ok("invoices zero", invoiceLateFeeFitTool.validate({ ...base, invoices_monthly: 0 }).error === "INVOICES_MONTHLY_INVALID (INTEGER >= 1)");
ok("invoices negative", invoiceLateFeeFitTool.validate({ ...base, invoices_monthly: -3 }).error === "INVOICES_MONTHLY_INVALID (INTEGER >= 1)");
ok("invoices non-integer", invoiceLateFeeFitTool.validate({ ...base, invoices_monthly: 2.5 }).error === "INVOICES_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing avg_invoice", invoiceLateFeeFitTool.validate({ invoices_monthly: 200 }).error === "AVG_INVOICE_USD_REQUIRED");
ok("avg_invoice zero", invoiceLateFeeFitTool.validate({ ...base, avg_invoice_usd: 0 }).error === "AVG_INVOICE_USD_INVALID (POSITIVE NUMBER)");
ok("avg_invoice negative", invoiceLateFeeFitTool.validate({ ...base, avg_invoice_usd: -450 }).error === "AVG_INVOICE_USD_INVALID (POSITIVE NUMBER)");
ok("late_rate negative", invoiceLateFeeFitTool.validate({ ...base, late_rate_pct: -1 }).error === "LATE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("late_rate over 100", invoiceLateFeeFitTool.validate({ ...base, late_rate_pct: 101 }).error === "LATE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("avg_days negative", invoiceLateFeeFitTool.validate({ ...base, avg_days_late: -5 }).error === "AVG_DAYS_LATE_INVALID (NON-NEGATIVE NUMBER)");
ok("emails negative", invoiceLateFeeFitTool.validate({ ...base, dunning_emails_sent: -1 }).error === "DUNNING_EMAILS_SENT_INVALID (INTEGER >= 0)");
ok("emails non-integer", invoiceLateFeeFitTool.validate({ ...base, dunning_emails_sent: 1.5 }).error === "DUNNING_EMAILS_SENT_INVALID (INTEGER >= 0)");
ok("uplift negative", invoiceLateFeeFitTool.validate({ ...base, payment_success_uplift_pct: -2 }).error === "PAYMENT_SUCCESS_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("uplift over 100", invoiceLateFeeFitTool.validate({ ...base, payment_success_uplift_pct: 120 }).error === "PAYMENT_SUCCESS_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("fee negative", invoiceLateFeeFitTool.validate({ ...base, fee_pct: -0.5 }).error === "FEE_PCT_INVALID (NUMBER 0..100)");
ok("fee over 100", invoiceLateFeeFitTool.validate({ ...base, fee_pct: 150 }).error === "FEE_PCT_INVALID (NUMBER 0..100)");
ok("risk negative", invoiceLateFeeFitTool.validate({ ...base, relationship_risk_pct: -1 }).error === "RELATIONSHIP_RISK_PCT_INVALID (NUMBER 0..100)");
ok("risk over 100", invoiceLateFeeFitTool.validate({ ...base, relationship_risk_pct: 200 }).error === "RELATIONSHIP_RISK_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", invoiceLateFeeFitTool.validate(base).ok === true);
ok("strings coerced", invoiceLateFeeFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.invoices_monthly === 200);
ok("blank optional kept default", invoiceLateFeeFitTool.validate({ ...base, late_rate_pct: "" }).value.late_rate_pct === 25);

// defaults
const defaults = invoiceLateFeeFitTool.validate({ invoices_monthly: "80", avg_invoice_usd: "600" }).value;
ok("default late_rate 25", defaults.late_rate_pct === 25);
ok("default avg_days 12", defaults.avg_days_late === 12);
ok("default emails 0", defaults.dunning_emails_sent === 0);
ok("default uplift 30", defaults.payment_success_uplift_pct === 30);
ok("default fee 1.5", defaults.fee_pct === 1.5);
ok("default risk 10", defaults.relationship_risk_pct === 10);

// verdict helper boundaries
ok("verdict low late -> net_terms_ok", lateFeeVerdict(5, 0, 0) === "net_terms_ok");
ok("verdict boundary 10 -> net_terms_ok", lateFeeVerdict(10, 0, 0) === "net_terms_ok");
ok("verdict 10.5 fee<risk -> reminders_only", lateFeeVerdict(10.5, 0, 1) === "reminders_only");
ok("verdict 10.5 fee==risk -> automate", lateFeeVerdict(10.5, 0, 0) === "automate_dunning");
ok("verdict fee==risk -> automate", lateFeeVerdict(30, 100, 100) === "automate_dunning");
ok("verdict fee<risk -> reminders", lateFeeVerdict(30, 99.99, 100) === "reminders_only");
ok("verdict fee>0 risk 0 -> automate", lateFeeVerdict(30, 1, 0) === "automate_dunning");

// hand fixture: 200*30% = 60 late; 60*450 = 27000 locked; 27000*(14/30)*1.5% = 189 float;
// uplift 35% -> 21 recovered = 9450; remaining 39 -> 17550 locked; float_after 122.85, saved 66.15;
// fee 2% -> 351; risk 1.5% -> 263.25; net 9450+351+66.15-263.25 = 9603.9 (automate_dunning)
const r = invoiceLateFeeFit(base);
ok("late_invoices 60", r.late_invoices === 60);
ok("cash_locked 27000", r.cash_locked_usd === 27000);
ok("float_cost 189", r.float_cost_usd === 189);
ok("recovered 21", r.recovered_invoices === 21);
ok("revenue_recovered 9450", r.revenue_recovered_usd === 9450);
ok("float_saved 66.15", r.float_saved_usd === 66.15);
ok("fee_income 351", r.fee_income_usd === 351);
ok("risk_cost 263.25", r.relationship_risk_cost_usd === 263.25);
ok("net_gain 9603.9", r.net_gain_usd === 9603.9);
ok("manual_emails passthrough", r.manual_emails === 2);
ok("fixture verdict automate_dunning", r.verdict === "automate_dunning");
ok("headline mentions 27000.00", r.headline.includes("27000.00"));
ok("headline mentions net gain", r.headline.includes("9603.90"));
ok("money_note automate", r.money_note.includes("pays for itself"));

// net_terms_ok branch: late rate at/below 10 short-circuits fee math
const netOk = invoiceLateFeeFit({ ...base, late_rate_pct: 8 });
ok("net_terms late_invoices 16", netOk.late_invoices === 16);
ok("net_terms cash_locked 7200", netOk.cash_locked_usd === 7200);
ok("net_terms float 50.4", netOk.float_cost_usd === 50.4);
ok("net_terms verdict", netOk.verdict === "net_terms_ok");
ok("net_terms money_note", netOk.money_note.includes("resolves itself"));

// reminders_only branch: fees collect less than the goodwill they risk
// same late book as base but fee 1.5% vs risk 10%: 263.25 fee vs 1755 risk
const reminders = invoiceLateFeeFit({ ...base, fee_pct: 1.5, relationship_risk_pct: 10 });
ok("reminders fee 263.25", reminders.fee_income_usd === 263.25);
ok("reminders risk 1755", reminders.relationship_risk_cost_usd === 1755);
ok("reminders verdict", reminders.verdict === "reminders_only");
ok("reminders net still positive", reminders.net_gain_usd === 8024.4);
ok("reminders money_note", reminders.money_note.includes("without fees"));

// full uplift: everything recovered, nothing left to fee, automate on float + recovery alone
const full = invoiceLateFeeFit({ ...base, payment_success_uplift_pct: 100 });
ok("full uplift recovered 60", full.recovered_invoices === 60);
ok("full uplift float_saved 189", full.float_saved_usd === 189);
ok("full uplift fee 0", full.fee_income_usd === 0);
ok("full uplift risk 0", full.relationship_risk_cost_usd === 0);
ok("full uplift net 27189", full.net_gain_usd === 27189);
ok("full uplift verdict automate", full.verdict === "automate_dunning");

// zero late rate: nothing locked, nothing recovered, terms fine
const noneLate = invoiceLateFeeFit({ ...base, late_rate_pct: 0 });
ok("zero late cash 0", noneLate.cash_locked_usd === 0);
ok("zero late float 0", noneLate.float_cost_usd === 0);
ok("zero late net 0", noneLate.net_gain_usd === 0);
ok("zero late verdict net_terms_ok", noneLate.verdict === "net_terms_ok");

// rounding: 137 invoices * 22% = 30.14 late; * 333.33 -> 10046.57 locked; float 11d -> 55.26
// uplift 40% -> 12.06 recovered = 4019.96; remaining 18.08 -> 6026.61; float_after 33.15, saved 22.11;
// fee 2.5% -> 150.67; risk 5% -> 301.33; net 3891.41 (reminders_only)
const rounding = invoiceLateFeeFit({ invoices_monthly: 137, avg_invoice_usd: 333.33, late_rate_pct: 22, avg_days_late: 11, dunning_emails_sent: 5, payment_success_uplift_pct: 40, fee_pct: 2.5, relationship_risk_pct: 5 });
ok("rounding late_invoices 30.14", rounding.late_invoices === 30.14);
ok("rounding cash_locked 10046.57", rounding.cash_locked_usd === 10046.57);
ok("rounding float 55.26", rounding.float_cost_usd === 55.26);
ok("rounding recovered 12.06", rounding.recovered_invoices === 12.06);
ok("rounding revenue 4019.96", rounding.revenue_recovered_usd === 4019.96);
ok("rounding float_saved 22.11", rounding.float_saved_usd === 22.11);
ok("rounding fee 150.67", rounding.fee_income_usd === 150.67);
ok("rounding risk 301.33", rounding.relationship_risk_cost_usd === 301.33);
ok("rounding net 3891.41", rounding.net_gain_usd === 3891.41);
ok("rounding verdict reminders_only", rounding.verdict === "reminders_only");
ok("rounding manual_emails 5", rounding.manual_emails === 5);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(invoiceLateFeeFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in invoiceLateFeeFitTool.outputExample));
ok("outputSchema keys match example", schemaKeys.every((k) => k in invoiceLateFeeFitTool.outputSchema.properties) && schemaKeys.length === Object.keys(invoiceLateFeeFitTool.outputExample).length);
ok("outputExample numbers are numbers", ["late_invoices","cash_locked_usd","float_cost_usd","recovered_invoices","revenue_recovered_usd","float_saved_usd","fee_income_usd","relationship_risk_cost_usd","net_gain_usd","manual_emails"].every((k) => typeof invoiceLateFeeFitTool.outputExample[k] === "number"));
const exampleRun = await invoiceLateFeeFitTool.run(invoiceLateFeeFitTool.validate(invoiceLateFeeFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === invoiceLateFeeFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money 2-decimal safe", ["late_invoices","cash_locked_usd","float_cost_usd","recovered_invoices","revenue_recovered_usd","float_saved_usd","fee_income_usd","relationship_risk_cost_usd","net_gain_usd"].every((k) => Math.abs(exampleRun[k] * 100 - Math.round(exampleRun[k] * 100)) < 1e-9));
const rerun = await invoiceLateFeeFitTool.run(invoiceLateFeeFitTool.validate(invoiceLateFeeFitTool.exampleQuery).value);
ok("run deterministic", JSON.stringify(rerun) === JSON.stringify(exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
