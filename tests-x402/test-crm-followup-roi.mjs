// tests-x402/test-crm-followup-roi.mjs — offline checks for x402-crm-followup-roi
import { followupRoi, followupCopy, buildFollowupRoi, crmFollowupRoiTool } from "../api/_lib/x402tools/x402-crm-followup-roi.mjs";

const base = { deal_value_usd: 12000, touches_done: 1, uplift_pct_per_touch: 0.8, touch_cost_usd: 4, touches_max: 8 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", crmFollowupRoiTool.slug === "x402-crm-followup-roi");
ok("priceAtomic", crmFollowupRoiTool.priceAtomic === 2000);
ok("priceLabel", crmFollowupRoiTool.priceLabel === "0.002");
ok("description length", crmFollowupRoiTool.description.length <= 450);
ok("description has slug", crmFollowupRoiTool.description.includes("x402-crm-followup-roi"));
ok("required present", Array.isArray(crmFollowupRoiTool.required) && crmFollowupRoiTool.required.includes("deal_value_usd") && crmFollowupRoiTool.required.includes("touches_done"));
ok("exampleQuery all strings", Object.values(crmFollowupRoiTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema required matches output", crmFollowupRoiTool.outputSchema.required.every((k) => k in crmFollowupRoiTool.outputExample));

// validate errors (SCREAMING_SNAKE)
ok("missing deal_value", crmFollowupRoiTool.validate({ ...base, deal_value_usd: undefined }).error === "DEAL_VALUE_USD_REQUIRED");
ok("zero deal_value", crmFollowupRoiTool.validate({ ...base, deal_value_usd: 0 }).error === "DEAL_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("negative deal_value", crmFollowupRoiTool.validate({ ...base, deal_value_usd: "-5" }).error === "DEAL_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("missing touches_done", crmFollowupRoiTool.validate({ ...base, touches_done: undefined }).error === "TOUCHES_DONE_REQUIRED");
ok("negative touches_done", crmFollowupRoiTool.validate({ ...base, touches_done: -1 }).error === "TOUCHES_DONE_INVALID (NON-NEGATIVE INTEGER)");
ok("fractional touches_done", crmFollowupRoiTool.validate({ ...base, touches_done: "1.5" }).error === "TOUCHES_DONE_INVALID (NON-NEGATIVE INTEGER)");
ok("uplift above range", crmFollowupRoiTool.validate({ ...base, uplift_pct_per_touch: "6" }).error === "UPLIFT_PCT_PER_TOUCH_INVALID (WANT 0.1-5)");
ok("uplift below range", crmFollowupRoiTool.validate({ ...base, uplift_pct_per_touch: 0.05 }).error === "UPLIFT_PCT_PER_TOUCH_INVALID (WANT 0.1-5)");
ok("zero touch_cost", crmFollowupRoiTool.validate({ ...base, touch_cost_usd: "0" }).error === "TOUCH_COST_USD_INVALID (POSITIVE NUMBER)");
ok("touches_max above range", crmFollowupRoiTool.validate({ ...base, touches_max: 13 }).error === "TOUCHES_MAX_INVALID (INTEGER 1-12)");
ok("touches_max below range", crmFollowupRoiTool.validate({ ...base, touches_max: 0 }).error === "TOUCHES_MAX_INVALID (INTEGER 1-12)");
const val = crmFollowupRoiTool.validate({ deal_value_usd: "12000", touches_done: "1" });
ok("valid passes", val.ok === true);
ok("defaults coerced", val.value.uplift_pct_per_touch === 0.8 && val.value.touch_cost_usd === 4 && val.value.touches_max === 8);
ok("query strings coerce", crmFollowupRoiTool.validate(crmFollowupRoiTool.exampleQuery).ok === true);

// verdict branches + hand-computed fixture (gain 96 vs bar 12 -> all 7 more)
const r = followupRoi(base);
ok("fixture optimal", r.optimal_touches === 8);
ok("fixture additional", r.additional_touches === 7);
ok("fixture expected extra", r.expected_extra_value_usd === 644);
ok("fixture verdict keep_going", r.verdict === "keep_going");
ok("boundary equal stops", followupRoi({ ...base, deal_value_usd: 1500, touches_done: 0 }).additional_touches === 0 && followupRoi({ ...base, deal_value_usd: 1500, touches_done: 0 }).verdict === "stop_touching");
ok("just above bar keeps", followupRoi({ ...base, deal_value_usd: 1501, touches_done: 0 }).optimal_touches === 8);
ok("one more verdict", followupRoi({ ...base, touches_done: 6 }).verdict === "one_more_then_stop" && followupRoi({ ...base, touches_done: 6 }).additional_touches === 2);
ok("exactly one more", followupRoi({ ...base, touches_done: 7 }).additional_touches === 1 && followupRoi({ ...base, touches_done: 7 }).verdict === "one_more_then_stop");
ok("done past max", followupRoi({ ...base, touches_done: 9 }).additional_touches === 0 && followupRoi({ ...base, touches_done: 9 }).verdict === "stop_touching");

// build outputs
const b = buildFollowupRoi(crmFollowupRoiTool.exampleQuery);
ok("build verdict", b.verdict === "keep_going");
ok("build headline starts with verdict", b.headline.startsWith(b.verdict));
ok("money_note cites numbers", b.money_note.includes("96.00") && b.money_note.includes("644.00"));
ok("action non-empty", typeof b.action === "string" && b.action.length > 10);
ok("outputExample numeric match", b.optimal_touches === crmFollowupRoiTool.outputExample.optimal_touches && b.additional_touches === crmFollowupRoiTool.outputExample.additional_touches && b.expected_extra_value_usd === crmFollowupRoiTool.outputExample.expected_extra_value_usd);
ok("outputExample schema shape", Object.keys(crmFollowupRoiTool.outputExample).every((k) => crmFollowupRoiTool.outputSchema.properties[k]));
ok("copy keys for all verdicts", ["keep_going", "one_more_then_stop", "stop_touching"].every((v) => { const c = followupCopy(base, v, r); return c && c.money_note && c.headline && c.action; }));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
