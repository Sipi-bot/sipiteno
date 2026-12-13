// tests-x402/test-landing-page-abandonment-cost.mjs — offline checks for x402-landing-page-abandonment-cost
import { landingPageAbandonmentCost, abandonmentVerdict, landingPageAbandonmentCostTool } from "../api/_lib/x402tools/x402-landing-page-abandonment-cost.mjs";

const base = {
  monthly_lp_visitors: 20000,
  conversion_rate_pct: 2,
  acv_usd: 6000,
  drop_off_pct: 40,
  form_fields_now: 9,
  form_fields_target: 4,
  redesign_cost_usd: 15000,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", landingPageAbandonmentCostTool.slug === "x402-landing-page-abandonment-cost");
ok("path", landingPageAbandonmentCostTool.path === "/api/x402/x402-landing-page-abandonment-cost");
ok("priceAtomic", landingPageAbandonmentCostTool.priceAtomic === 2000);
ok("priceLabel", landingPageAbandonmentCostTool.priceLabel === "0.002");
ok("description length <= 500", landingPageAbandonmentCostTool.description.length <= 500);
ok("description has slug", landingPageAbandonmentCostTool.description.includes("x402-landing-page-abandonment-cost"));
ok("required trio", landingPageAbandonmentCostTool.required.length === 3 && landingPageAbandonmentCostTool.required.includes("monthly_lp_visitors") && landingPageAbandonmentCostTool.required.includes("conversion_rate_pct") && landingPageAbandonmentCostTool.required.includes("acv_usd"));
ok("exampleQuery all strings", Object.values(landingPageAbandonmentCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing visitors", landingPageAbandonmentCostTool.validate({}).error === "MONTHLY_LP_VISITORS_REQUIRED");
ok("blank visitors", landingPageAbandonmentCostTool.validate({ monthly_lp_visitors: " " }).error === "MONTHLY_LP_VISITORS_REQUIRED");
ok("visitors zero", landingPageAbandonmentCostTool.validate({ ...base, monthly_lp_visitors: 0 }).error === "MONTHLY_LP_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors negative", landingPageAbandonmentCostTool.validate({ ...base, monthly_lp_visitors: -100 }).error === "MONTHLY_LP_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors non-integer", landingPageAbandonmentCostTool.validate({ ...base, monthly_lp_visitors: 2.5 }).error === "MONTHLY_LP_VISITORS_INVALID (INTEGER >= 1)");
ok("missing conversion", landingPageAbandonmentCostTool.validate({ monthly_lp_visitors: 20000 }).error === "CONVERSION_RATE_PCT_REQUIRED");
ok("conversion negative", landingPageAbandonmentCostTool.validate({ ...base, conversion_rate_pct: -1 }).error === "CONVERSION_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("missing acv", landingPageAbandonmentCostTool.validate({ monthly_lp_visitors: 20000, conversion_rate_pct: 2 }).error === "ACV_USD_REQUIRED");
ok("acv zero", landingPageAbandonmentCostTool.validate({ ...base, acv_usd: 0 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("acv negative", landingPageAbandonmentCostTool.validate({ ...base, acv_usd: -6000 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("drop negative", landingPageAbandonmentCostTool.validate({ ...base, drop_off_pct: -5 }).error === "DROP_OFF_PCT_INVALID (NUMBER 0..100)");
ok("drop over 100", landingPageAbandonmentCostTool.validate({ ...base, drop_off_pct: 120 }).error === "DROP_OFF_PCT_INVALID (NUMBER 0..100)");
ok("fields now zero", landingPageAbandonmentCostTool.validate({ ...base, form_fields_now: 0 }).error === "FORM_FIELDS_NOW_INVALID (INTEGER >= 1)");
ok("fields now non-integer", landingPageAbandonmentCostTool.validate({ ...base, form_fields_now: 3.5 }).error === "FORM_FIELDS_NOW_INVALID (INTEGER >= 1)");
ok("fields target zero", landingPageAbandonmentCostTool.validate({ ...base, form_fields_target: 0 }).error === "FORM_FIELDS_TARGET_INVALID (INTEGER >= 1)");
ok("redesign negative", landingPageAbandonmentCostTool.validate({ ...base, redesign_cost_usd: -1 }).error === "REDESIGN_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", landingPageAbandonmentCostTool.validate(base).ok === true);
ok("strings coerced", landingPageAbandonmentCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_lp_visitors === 20000);

// defaults
const defaults = landingPageAbandonmentCostTool.validate({ monthly_lp_visitors: "10000", conversion_rate_pct: "3", acv_usd: "9000" }).value;
ok("default drop 40", defaults.drop_off_pct === 40);
ok("default fields now 9", defaults.form_fields_now === 9);
ok("default fields target 4", defaults.form_fields_target === 4);
ok("default redesign 15000", defaults.redesign_cost_usd === 15000);

// hand fixture: 20000 visitors * 2% = 400 leads; 40% drop -> 160 lost;
// annual stake r2(160*6000) = 960000; monthly r2(960000/12) = 80000;
// field share (9-4)/9 = 5/9; cut gain r2(160*5/9*500) = 44444.44;
// payback r2(15000/80000) = 0.19; cut share >= half -> cut_fields
const r = landingPageAbandonmentCost(base);
ok("leads_now 400", r.leads_now === 400);
ok("lost_leads 160", r.lost_leads === 160);
ok("annual stake 960000", r.annual_revenue_at_stake === 960000);
ok("monthly cost 80000", r.monthly_abandonment_cost === 80000);
ok("full gain 80000", r.full_monthly_gain === 80000);
ok("cut gain 44444.44", r.cut_monthly_gain === 44444.44);
ok("payback 0.19", r.payback_months_full === 0.19);
ok("fixture verdict cut_fields", r.verdict === "cut_fields");
ok("headline mentions 80000.00", r.headline.includes("80000.00"));
ok("headline mentions 44444.44", r.headline.includes("44444.44"));
ok("money_note zero build cost", r.money_note.includes("zero build cost"));

// full_redesign branch: cut share (4-3)/4 = 0.25 < half
// 10000 visitors * 3% = 300 leads; 25% drop -> 75 lost; acv 12000 ->
// annual 900000, monthly 75000; cut gain r2(75*(1/4)*1000) = 18750 < 37500;
// redesign 10000 -> payback r2(10000/75000) = 0.13 -> full_redesign
const full = landingPageAbandonmentCost({ monthly_lp_visitors: 10000, conversion_rate_pct: 3, acv_usd: 12000, drop_off_pct: 25, form_fields_now: 4, form_fields_target: 3, redesign_cost_usd: 10000 });
ok("full cut gain 18750", full.cut_monthly_gain === 18750);
ok("full payback 0.13", full.payback_months_full === 0.13);
ok("full verdict", full.verdict === "full_redesign");
ok("full money_note field pruning", full.money_note.includes("field pruning is not enough"));

// leave_page branch: payback > 12
// 500 visitors * 1% = 5 leads; 10% drop -> 0.5 lost; acv 1200 ->
// annual 600, monthly 50; redesign 500000 -> payback 10000 > 12
const leave = landingPageAbandonmentCost({ monthly_lp_visitors: 500, conversion_rate_pct: 1, acv_usd: 1200, drop_off_pct: 10, form_fields_now: 9, form_fields_target: 4, redesign_cost_usd: 500000 });
ok("leave monthly 50", leave.monthly_abandonment_cost === 50);
ok("leave payback 10000", leave.payback_months_full === 10000);
ok("leave verdict", leave.verdict === "leave_page");
ok("leave money_note 12-month bar", leave.money_note.includes("12-month bar"));

// payback boundary: exactly 12 months is NOT leave_page
// 10000 visitors * 2% = 200 leads; 20% drop -> 40 lost; acv 3600 ->
// annual 144000, monthly 12000; redesign 144000 -> payback exactly 12;
// cut share (4-3)/4 = 0.25 < half -> full_redesign
const boundaryPayback = landingPageAbandonmentCost({ monthly_lp_visitors: 10000, conversion_rate_pct: 2, acv_usd: 3600, drop_off_pct: 20, form_fields_now: 4, form_fields_target: 3, redesign_cost_usd: 144000 });
ok("boundary payback exactly 12", boundaryPayback.payback_months_full === 12);
ok("boundary payback not leave_page", boundaryPayback.verdict === "full_redesign");
ok("verdict helper payback 12 -> not leave", abandonmentVerdict(12, 0, 100, 5) === "full_redesign");
ok("verdict helper payback 12.01 -> leave", abandonmentVerdict(12.01, 100, 100, 5) === "leave_page");

// cut share boundary: exactly half the full gain -> cut_fields
// 10000 visitors * 2% = 200 leads; 30% drop -> 60 lost; acv 6000 -> monthly 30000;
// fields 4->2 share 0.5 -> cut gain 15000 = half; redesign 15000 -> payback 0.5
const cutBoundary = landingPageAbandonmentCost({ monthly_lp_visitors: 10000, conversion_rate_pct: 2, acv_usd: 6000, drop_off_pct: 30, form_fields_now: 4, form_fields_target: 2, redesign_cost_usd: 15000 });
ok("cut boundary gain 15000", cutBoundary.cut_monthly_gain === 15000);
ok("cut boundary exactly half -> cut_fields", cutBoundary.verdict === "cut_fields");
ok("verdict helper just under half -> redesign", abandonmentVerdict(1, 14999.99, 30000, 2) === "full_redesign");
ok("verdict helper no fields cut -> redesign", abandonmentVerdict(1, 20000, 30000, 0) === "full_redesign");

// zero drop-off guard: nothing recoverable -> leave_page with unmeasurable note
const zeroDrop = landingPageAbandonmentCost({ ...base, drop_off_pct: 0 });
ok("zero drop lost 0", zeroDrop.lost_leads === 0);
ok("zero drop monthly 0", zeroDrop.monthly_abandonment_cost === 0);
ok("zero drop full gain 0", zeroDrop.full_monthly_gain === 0);
ok("zero drop cut gain 0", zeroDrop.cut_monthly_gain === 0);
ok("zero drop payback capped 999", zeroDrop.payback_months_full === 999);
ok("zero drop leave_page", zeroDrop.verdict === "leave_page");
ok("zero drop money_note nothing", zeroDrop.money_note.includes("nothing"));

// target above now: no fields to cut -> falls through to full_redesign (payback ok)
const noCut = landingPageAbandonmentCost({ ...base, form_fields_target: 12, redesign_cost_usd: 15000 });
ok("no cut gain 0", noCut.cut_monthly_gain === 0);
ok("no cut verdict full_redesign", noCut.verdict === "full_redesign");

// rounding: 3741 visitors * 3.7% -> leads r4(138.417) = 138.417;
// 37% drop -> r4(138.417*0.37) = r4(51.21429) = 51.2143;
// annual r2(51.2143*17333) = 887697.46; monthly r2(887697.46/12) = 73974.79;
// cut share (7-5)/7 = 2/7 -> cut gain r2(51.2143*2/7*17333/12) = 21135.65
const rounding = landingPageAbandonmentCost({ monthly_lp_visitors: 3741, conversion_rate_pct: 3.7, acv_usd: 17333, drop_off_pct: 37, form_fields_now: 7, form_fields_target: 5, redesign_cost_usd: 9000 });
const r2local = (x) => Math.round(x * 100) / 100;
ok("rounding leads r4", rounding.leads_now === 138.417);
ok("rounding lost r4", rounding.lost_leads === 51.2143);
ok("rounding annual r2", rounding.annual_revenue_at_stake === 887697.46);
ok("rounding monthly r2", rounding.monthly_abandonment_cost === 73974.79);
ok("rounding cut gain r2", rounding.cut_monthly_gain === 21135.65);
ok("rounding cut gain helper", rounding.cut_monthly_gain === r2local(51.2143 * (2 / 7) * (17333 / 12)));
ok("rounding monthly r2 helper", r2local(887697.46 / 12) === 73974.79);

// verdict helper edges
ok("verdict helper zero gain -> leave", abandonmentVerdict(0.5, 0, 0, 5) === "leave_page");
ok("verdict helper cut share >= half", abandonmentVerdict(1, 500, 1000, 3) === "cut_fields");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(landingPageAbandonmentCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in landingPageAbandonmentCostTool.outputExample));
ok("outputExample numbers are numbers", ["monthly_abandonment_cost", "annual_revenue_at_stake", "leads_now", "lost_leads", "cut_monthly_gain", "full_monthly_gain", "payback_months_full"].every((k) => typeof landingPageAbandonmentCostTool.outputExample[k] === "number"));
const exampleRun = await landingPageAbandonmentCostTool.run(landingPageAbandonmentCostTool.validate(landingPageAbandonmentCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === landingPageAbandonmentCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
