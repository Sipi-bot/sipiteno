// tests-x402/test-cancel-flow-save-rate.mjs — offline checks for x402-cancel-flow-save-rate
import { cancelFlowSaveRate, cancelFlowVerdict, cancelFlowSaveRateTool } from "../api/_lib/x402tools/x402-cancel-flow-save-rate.mjs";

const base = {
  monthly_cancel_attempts: 25,
  avg_mrr_usd: 58,
  current_save_rate_pct: 8,
  offer_discount_pct: 30,
  offer_save_lift_pct: 12,
  offer_margin_cost_pct: 40,
  flow_build_cost_usd: 2000,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", cancelFlowSaveRateTool.slug === "x402-cancel-flow-save-rate");
ok("path", cancelFlowSaveRateTool.path === "/api/x402/x402-cancel-flow-save-rate");
ok("priceAtomic", cancelFlowSaveRateTool.priceAtomic === 2000);
ok("priceLabel", cancelFlowSaveRateTool.priceLabel === "0.002");
ok("description length <= 500", cancelFlowSaveRateTool.description.length <= 500);
ok("description has slug", cancelFlowSaveRateTool.description.includes("x402-cancel-flow-save-rate"));
ok("required pair", cancelFlowSaveRateTool.required.length === 2 && cancelFlowSaveRateTool.required.includes("monthly_cancel_attempts") && cancelFlowSaveRateTool.required.includes("avg_mrr_usd"));
ok("exampleQuery all strings", Object.values(cancelFlowSaveRateTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing attempts", cancelFlowSaveRateTool.validate({}).error === "MONTHLY_CANCEL_ATTEMPTS_REQUIRED");
ok("blank attempts", cancelFlowSaveRateTool.validate({ monthly_cancel_attempts: " " }).error === "MONTHLY_CANCEL_ATTEMPTS_REQUIRED");
ok("attempts zero", cancelFlowSaveRateTool.validate({ ...base, monthly_cancel_attempts: 0 }).error === "MONTHLY_CANCEL_ATTEMPTS_INVALID (INTEGER >= 1)");
ok("attempts negative", cancelFlowSaveRateTool.validate({ ...base, monthly_cancel_attempts: -4 }).error === "MONTHLY_CANCEL_ATTEMPTS_INVALID (INTEGER >= 1)");
ok("attempts non-integer", cancelFlowSaveRateTool.validate({ ...base, monthly_cancel_attempts: 3.5 }).error === "MONTHLY_CANCEL_ATTEMPTS_INVALID (INTEGER >= 1)");
ok("missing mrr", cancelFlowSaveRateTool.validate({ monthly_cancel_attempts: 25 }).error === "AVG_MRR_USD_REQUIRED");
ok("mrr zero", cancelFlowSaveRateTool.validate({ ...base, avg_mrr_usd: 0 }).error === "AVG_MRR_USD_INVALID (POSITIVE NUMBER)");
ok("mrr negative", cancelFlowSaveRateTool.validate({ ...base, avg_mrr_usd: -58 }).error === "AVG_MRR_USD_INVALID (POSITIVE NUMBER)");
ok("current rate negative", cancelFlowSaveRateTool.validate({ ...base, current_save_rate_pct: -1 }).error === "CURRENT_SAVE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("current rate over 100", cancelFlowSaveRateTool.validate({ ...base, current_save_rate_pct: 101 }).error === "CURRENT_SAVE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("discount over 100", cancelFlowSaveRateTool.validate({ ...base, offer_discount_pct: 120 }).error === "OFFER_DISCOUNT_PCT_INVALID (NUMBER 0-100)");
ok("lift negative", cancelFlowSaveRateTool.validate({ ...base, offer_save_lift_pct: -5 }).error === "OFFER_SAVE_LIFT_PCT_INVALID (NUMBER 0-100)");
ok("margin negative", cancelFlowSaveRateTool.validate({ ...base, offer_margin_cost_pct: -1 }).error === "OFFER_MARGIN_COST_PCT_INVALID (NUMBER 0-100)");
ok("build negative", cancelFlowSaveRateTool.validate({ ...base, flow_build_cost_usd: -1 }).error === "FLOW_BUILD_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("discount+margin over 100", cancelFlowSaveRateTool.validate({ ...base, offer_discount_pct: 70, offer_margin_cost_pct: 40 }).error === "OFFER_COST_PCTS_INVALID (DISCOUNT + MARGIN MUST BE <= 100)");
ok("discount+margin exactly 100 ok", cancelFlowSaveRateTool.validate({ ...base, offer_discount_pct: 60, offer_margin_cost_pct: 40 }).ok === true);
ok("valid passes", cancelFlowSaveRateTool.validate(base).ok === true);
ok("strings coerced", cancelFlowSaveRateTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_cancel_attempts === 25);

// defaults
const defaults = cancelFlowSaveRateTool.validate({ monthly_cancel_attempts: "12", avg_mrr_usd: "40" }).value;
ok("default current rate 8", defaults.current_save_rate_pct === 8);
ok("default discount 30", defaults.offer_discount_pct === 30);
ok("default lift 12", defaults.offer_save_lift_pct === 12);
ok("default margin 40", defaults.offer_margin_cost_pct === 40);
ok("default build 2000", defaults.flow_build_cost_usd === 2000);

// hand fixture (the example): 25 x $58, 8->20% save, discount+margin 70% on new saves only
// saved_now r2(25*58*0.08)=116; saved_with r2(25*58*0.20)=290; new_saves r2(25*0.12*58)=174;
// offer_cost r2(174*0.70)=121.8; net r2(290-116-121.8)=52.2; payback r2(2000/52.2)=38.31 -> skip_flow
const r = cancelFlowSaveRate(base);
ok("saved_now 116", r.saved_now_mrr === 116);
ok("offer rate 20", r.offer_save_rate_pct === 20);
ok("saved_with_offer 290", r.saved_with_offer_mrr === 290);
ok("new_saves 174", r.new_saves_mrr === 174);
ok("offer_cost 121.8 (new saves only)", r.offer_cost_mrr === 121.8);
ok("net_lift 52.2", r.net_lift_mrr === 52.2);
ok("payback 38.31", r.payback_months === 38.31);
ok("fixture verdict skip_flow", r.verdict === "skip_flow");
ok("skip payback money_note", r.money_note.includes("past 9 months"));
ok("headline mentions 52.20", r.headline.includes("52.20"));

// margin math variant: discount 30 + margin 40 vs discount 20 + margin 50, same sum
const marginSwap = cancelFlowSaveRate({ ...base, offer_discount_pct: 20, offer_margin_cost_pct: 50 });
ok("margin swap offer_cost unchanged", marginSwap.offer_cost_mrr === 121.8);
ok("margin swap net unchanged", marginSwap.net_lift_mrr === 52.2);

// build fixture: 400 x $50 -> saved_now 1600, saved_with 4000, new_saves 2400,
// offer_cost 1680, net 720, payback r2(2000/720)=2.78 -> build_flow
const build = cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 400, avg_mrr_usd: 50 });
ok("build saved_now 1600", build.saved_now_mrr === 1600);
ok("build net 720", build.net_lift_mrr === 720);
ok("build payback 2.78", build.payback_months === 2.78);
ok("build verdict", build.verdict === "build_flow");
ok("build money_note", build.money_note.includes("under 4 months"));

// test_offer fixture: base net 52.2 with build sized to payback 5.5
const testOffer = cancelFlowSaveRate({ ...base, flow_build_cost_usd: 287.1 });
ok("test payback 5.5", testOffer.payback_months === 5.5);
ok("test verdict", testOffer.verdict === "test_offer");
ok("test money_note", testOffer.money_note.includes("4-9 month band"));

// payback boundary at 4 (net 52.2): 208.8/52.2 = 4 exactly -> test_offer
ok("payback exactly 4 test_offer", cancelFlowSaveRate({ ...base, flow_build_cost_usd: 208.8 }).verdict === "test_offer");
// just under 4 after rounding: 208.7/52.2 = 3.998 -> r2 = 4 -> still test_offer
ok("payback 3.998 rounds to 4 test_offer", cancelFlowSaveRate({ ...base, flow_build_cost_usd: 208.7 }).verdict === "test_offer");
// net 720 branch: 2870/720 = 3.99 -> build_flow, 2879/720 = 3.9986 -> r2 4 -> test_offer
ok("payback 3.99 build_flow", cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 400, avg_mrr_usd: 50, flow_build_cost_usd: 2870 }).verdict === "build_flow");
ok("payback 3.9986 rounds to 4 test_offer", cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 400, avg_mrr_usd: 50, flow_build_cost_usd: 2879 }).verdict === "test_offer");
ok("payback 2880/720=4 test_offer", cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 400, avg_mrr_usd: 50, flow_build_cost_usd: 2880 }).verdict === "test_offer");

// payback boundary at 9 (net 52.2): 469.8/52.2 = 9 exactly -> test_offer, 480/52.2 = 9.2 -> skip
ok("payback exactly 9 test_offer", cancelFlowSaveRate({ ...base, flow_build_cost_usd: 469.8 }).verdict === "test_offer");
ok("payback 9.2 skip_flow", cancelFlowSaveRate({ ...base, flow_build_cost_usd: 480 }).verdict === "skip_flow");

// attempts guard: high payback rate but under 10 attempts -> skip_flow anyway
const guard = cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 9, avg_mrr_usd: 10000 });
ok("guard net large", guard.net_lift_mrr === 3240);
ok("guard payback under 4", guard.payback_months === 0.62);
ok("guard verdict skip_flow despite payback", guard.verdict === "skip_flow");
ok("guard money_note low volume", guard.money_note.includes("under 10 cancel attempts"));
// exactly 10 attempts passes the guard
ok("attempts 10 passes guard", cancelFlowSaveRate({ ...base, monthly_cancel_attempts: 10, avg_mrr_usd: 5000 }).verdict === "build_flow");

// zero-net edge: discount 60 + margin 40 = 100 -> net_lift 0, payback null, skip
const zeroNet = cancelFlowSaveRate({ ...base, offer_discount_pct: 60, offer_margin_cost_pct: 40 });
ok("zero net offer_cost 174", zeroNet.offer_cost_mrr === 174);
ok("zero net_lift 0", zeroNet.net_lift_mrr === 0);
ok("zero net payback null", zeroNet.payback_months === null);
ok("zero net verdict skip_flow", zeroNet.verdict === "skip_flow");
ok("zero net headline says never", zeroNet.headline.includes("never"));

// rounding fixture: 13 x 37.33, 7->18%, disc 27 + margin 43 = 70, build 1250
// saved_now 33.97; saved_with 87.35; new_saves 53.38; offer_cost 37.37; net 16.01;
// payback r2(1250/16.01)=78.08 -> skip
const rounding = cancelFlowSaveRate({ monthly_cancel_attempts: 13, avg_mrr_usd: 37.33, current_save_rate_pct: 7, offer_discount_pct: 27, offer_save_lift_pct: 11, offer_margin_cost_pct: 43, flow_build_cost_usd: 1250 });
ok("rounding saved_now 33.97", rounding.saved_now_mrr === 33.97);
ok("rounding saved_with 87.35", rounding.saved_with_offer_mrr === 87.35);
ok("rounding new_saves 53.38", rounding.new_saves_mrr === 53.38);
ok("rounding offer_cost 37.37", rounding.offer_cost_mrr === 37.37);
ok("rounding net 16.01", rounding.net_lift_mrr === 16.01);
ok("rounding payback 78.08", rounding.payback_months === 78.08);

// verdict helper boundaries
ok("verdict attempts 9 skip", cancelFlowVerdict(1, 9) === "skip_flow");
ok("verdict null payback skip", cancelFlowVerdict(null, 100) === "skip_flow");
ok("verdict just under 4 build", cancelFlowVerdict(3.99, 100) === "build_flow");
ok("verdict exactly 4 test", cancelFlowVerdict(4, 100) === "test_offer");
ok("verdict exactly 9 test", cancelFlowVerdict(9, 100) === "test_offer");
ok("verdict just over 9 skip", cancelFlowVerdict(9.01, 100) === "skip_flow");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(cancelFlowSaveRateTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in cancelFlowSaveRateTool.outputExample));
ok("outputExample numbers are numbers", ["saved_now_mrr", "saved_with_offer_mrr", "offer_cost_mrr", "net_lift_mrr"].every((k) => typeof cancelFlowSaveRateTool.outputExample[k] === "number"));
const exampleRun = await cancelFlowSaveRateTool.run(cancelFlowSaveRateTool.validate(cancelFlowSaveRateTool.exampleQuery).value);
ok("example run matches outputExample", ["saved_now_mrr", "offer_save_rate_pct", "saved_with_offer_mrr", "new_saves_mrr", "offer_cost_mrr", "net_lift_mrr", "payback_months", "verdict"].every((k) => exampleRun[k] === cancelFlowSaveRateTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
