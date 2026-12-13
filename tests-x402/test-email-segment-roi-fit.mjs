// tests-x402/test-email-segment-roi-fit.mjs — offline checks for x402-email-segment-roi-fit
import { emailSegmentRoi, segmentVerdict, emailSegmentRoiFitTool } from "../api/_lib/x402tools/x402-email-segment-roi-fit.mjs";

const base = {
  subscribers: 20000,
  emails_per_month: 4,
  open_rate_pct: 25,
  blast_revenue_per_email_usd: 0.05,
  segment_lift_pct: 30,
  segmentation_hours_monthly: 10,
  hourly_wage_usd: 25,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", emailSegmentRoiFitTool.slug === "x402-email-segment-roi-fit");
ok("path", emailSegmentRoiFitTool.path === "/api/x402/x402-email-segment-roi-fit");
ok("method GET", emailSegmentRoiFitTool.method === "GET");
ok("priceAtomic", emailSegmentRoiFitTool.priceAtomic === 2000);
ok("priceLabel", emailSegmentRoiFitTool.priceLabel === "0.002");
ok("serviceName", typeof emailSegmentRoiFitTool.serviceName === "string" && emailSegmentRoiFitTool.serviceName.length > 3);
ok("tags array", Array.isArray(emailSegmentRoiFitTool.tags) && emailSegmentRoiFitTool.tags.length >= 2);
ok("description length <= 500", emailSegmentRoiFitTool.description.length <= 500);
ok("description has slug", emailSegmentRoiFitTool.description.includes("x402-email-segment-roi-fit"));
ok("description has verdicts", emailSegmentRoiFitTool.description.includes("segment_blasts") && emailSegmentRoiFitTool.description.includes("blast_fine"));
ok("required triple", emailSegmentRoiFitTool.required.length === 3 && emailSegmentRoiFitTool.required.includes("subscribers") && emailSegmentRoiFitTool.required.includes("emails_per_month") && emailSegmentRoiFitTool.required.includes("blast_revenue_per_email_usd"));
ok("exampleQuery all strings", Object.values(emailSegmentRoiFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has 7 params", Object.keys(emailSegmentRoiFitTool.exampleQuery).length === 7);

// validate errors: required
ok("missing subscribers", emailSegmentRoiFitTool.validate({}).error === "SUBSCRIBERS_REQUIRED");
ok("blank subscribers", emailSegmentRoiFitTool.validate({ subscribers: " " }).error === "SUBSCRIBERS_REQUIRED");
ok("subscribers zero", emailSegmentRoiFitTool.validate({ ...base, subscribers: 0 }).error === "SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subscribers negative", emailSegmentRoiFitTool.validate({ ...base, subscribers: -10 }).error === "SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subscribers non-integer", emailSegmentRoiFitTool.validate({ ...base, subscribers: 12.5 }).error === "SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("missing emails_per_month", emailSegmentRoiFitTool.validate({ subscribers: 100 }).error === "EMAILS_PER_MONTH_REQUIRED");
ok("emails zero", emailSegmentRoiFitTool.validate({ ...base, emails_per_month: 0 }).error === "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("emails non-integer", emailSegmentRoiFitTool.validate({ ...base, emails_per_month: 2.5 }).error === "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing blast revenue", emailSegmentRoiFitTool.validate({ subscribers: 100, emails_per_month: 4 }).error === "BLAST_REVENUE_PER_EMAIL_USD_REQUIRED");
ok("blast revenue zero", emailSegmentRoiFitTool.validate({ ...base, blast_revenue_per_email_usd: 0 }).error === "BLAST_REVENUE_PER_EMAIL_USD_INVALID (POSITIVE NUMBER)");
ok("blast revenue negative", emailSegmentRoiFitTool.validate({ ...base, blast_revenue_per_email_usd: -0.05 }).error === "BLAST_REVENUE_PER_EMAIL_USD_INVALID (POSITIVE NUMBER)");

// validate errors: optionals
ok("open rate zero", emailSegmentRoiFitTool.validate({ ...base, open_rate_pct: 0 }).error === "OPEN_RATE_PCT_INVALID (NUMBER 0 < X <= 100)");
ok("open rate over 100", emailSegmentRoiFitTool.validate({ ...base, open_rate_pct: 120 }).error === "OPEN_RATE_PCT_INVALID (NUMBER 0 < X <= 100)");
ok("lift negative", emailSegmentRoiFitTool.validate({ ...base, segment_lift_pct: -1 }).error === "SEGMENT_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("lift over 100", emailSegmentRoiFitTool.validate({ ...base, segment_lift_pct: 150 }).error === "SEGMENT_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("hours negative", emailSegmentRoiFitTool.validate({ ...base, segmentation_hours_monthly: -2 }).error === "SEGMENTATION_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("wage zero", emailSegmentRoiFitTool.validate({ ...base, hourly_wage_usd: 0 }).error === "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)");
ok("wage negative", emailSegmentRoiFitTool.validate({ ...base, hourly_wage_usd: -5 }).error === "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)");

// validate success + coercion + defaults
ok("valid passes", emailSegmentRoiFitTool.validate(base).ok === true);
ok("strings coerced", emailSegmentRoiFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.subscribers === 20000);
const defaults = emailSegmentRoiFitTool.validate({ subscribers: "5000", emails_per_month: "4", blast_revenue_per_email_usd: "0.05" }).value;
ok("default open rate 25", defaults.open_rate_pct === 25);
ok("default lift 30", defaults.segment_lift_pct === 30);
ok("default hours 8", defaults.segmentation_hours_monthly === 8);
ok("default wage 25", defaults.hourly_wage_usd === 25);

// verdict helper boundaries
ok("verdict extra == 3x labor -> segment_blasts", segmentVerdict(300, 100) === "segment_blasts");
ok("verdict extra just under 3x -> top_list", segmentVerdict(299.99, 100) === "segment_top_list_only");
ok("verdict extra == labor -> top_list", segmentVerdict(100, 100) === "segment_top_list_only");
ok("verdict extra just under labor -> blast_fine", segmentVerdict(99.99, 100) === "blast_fine");
ok("verdict zero labor + lift -> segment_blasts", segmentVerdict(10, 0) === "segment_blasts");
ok("verdict zero labor + no lift -> blast_fine", segmentVerdict(0, 0) === "blast_fine");

// hand fixture: 20000*4 = 80000 sends; blast 80000*0.05 = 4000;
// seg open 25*1.3 = 32.5 (under cap); per-send 0.325 * (0.05/0.25) * 1.3 = 0.0845;
// segmented 80000*0.0845 = 6760; extra 2760; labor 250; net 2510; roi r4(11.04)
const r = emailSegmentRoi(base);
ok("blast_sends 80000", r.blast_sends === 80000);
ok("blast_revenue 4000", r.blast_revenue === 4000);
ok("segmented_open_rate 32.5", r.segmented_open_rate_pct === 32.5);
ok("segmented_revenue 6760", r.segmented_revenue === 6760);
ok("extra_revenue 2760", r.extra_revenue === 2760);
ok("labor 250", r.segmentation_labor_cost === 250);
ok("net_gain 2510", r.net_gain === 2510);
ok("roi_multiple 11.04", r.roi_multiple === 11.04);
ok("fixture verdict segment_blasts", r.verdict === "segment_blasts");
ok("headline mentions 6760.00", r.headline.includes("6760.00"));
ok("headline mentions 250.00", r.headline.includes("250.00"));
ok("money_note 3x", r.money_note.includes("3x"));

// rounding fixture: 7333*3 = 21999 sends; blast r2(21999*0.043) = 945.96;
// seg open 21.5*1.17 = 25.155; segmented r2(21999*0.25155*0.2*1.17) = 1294.92;
// extra 348.96; labor r2(6.5*23.4) = 152.10; net 196.86; roi r4(348.96/152.1) = 2.2943
const rounding = emailSegmentRoi({ subscribers: 7333, emails_per_month: 3, open_rate_pct: 21.5, blast_revenue_per_email_usd: 0.043, segment_lift_pct: 17, segmentation_hours_monthly: 6.5, hourly_wage_usd: 23.4 });
ok("rounding blast_revenue 945.96", rounding.blast_revenue === 945.96);
ok("rounding seg_open r4 25.155", rounding.segmented_open_rate_pct === 25.155);
ok("rounding segmented_revenue 1294.92", rounding.segmented_revenue === 1294.92);
ok("rounding extra 348.96", rounding.extra_revenue === 348.96);
ok("rounding labor 152.1", rounding.segmentation_labor_cost === 152.1);
ok("rounding net 196.86", rounding.net_gain === 196.86);
ok("rounding roi 2.2943", rounding.roi_multiple === 2.2943);
ok("rounding verdict top_list_only", rounding.verdict === "segment_top_list_only");
ok("top_list money_note top list", rounding.money_note.includes("top list"));

// blast_fine branch: tiny list, tiny revenue per email
// 500*2 = 1000 sends; blast 10; seg open 22; segmented 12.10; extra 2.10 < labor 250
const fine = emailSegmentRoi({ subscribers: 500, emails_per_month: 2, open_rate_pct: 20, blast_revenue_per_email_usd: 0.01, segment_lift_pct: 10, segmentation_hours_monthly: 10, hourly_wage_usd: 25 });
ok("fine blast_revenue 10", fine.blast_revenue === 10);
ok("fine segmented_revenue 12.1", fine.segmented_revenue === 12.1);
ok("fine extra 2.1", fine.extra_revenue === 2.1);
ok("fine labor 250", fine.segmentation_labor_cost === 250);
ok("fine net negative", fine.net_gain === -247.9);
ok("fine roi 0.0084", fine.roi_multiple === 0.0084);
ok("fine verdict blast_fine", fine.verdict === "blast_fine");
ok("fine money_note cheaper policy", fine.money_note.includes("cheaper policy"));

// open-rate cap: 90% * 1.3 capped at 100
const cap = emailSegmentRoi({ subscribers: 1000, emails_per_month: 1, open_rate_pct: 90, blast_revenue_per_email_usd: 0.1, segment_lift_pct: 30, segmentation_hours_monthly: 2, hourly_wage_usd: 10 });
ok("cap seg_open 100", cap.segmented_open_rate_pct === 100);
ok("cap segmented_revenue 144.44", cap.segmented_revenue === 144.44);
ok("cap extra 44.44", cap.extra_revenue === 44.44);

// zero lift: segmented revenue equals blast revenue -> blast_fine
const noLift = emailSegmentRoi({ ...base, segment_lift_pct: 0 });
ok("no-lift segmented equals blast", noLift.segmented_revenue === noLift.blast_revenue);
ok("no-lift extra 0", noLift.extra_revenue === 0);
ok("no-lift verdict blast_fine", noLift.verdict === "blast_fine");

// zero labor: hours 0 -> labor 0, roi capped at 9999 when lift pays
const noLabor = emailSegmentRoi({ ...base, segmentation_hours_monthly: 0 });
ok("no-labor labor 0", noLabor.segmentation_labor_cost === 0);
ok("no-labor verdict segment_blasts", noLabor.verdict === "segment_blasts");
ok("no-labor roi capped 9999", noLabor.roi_multiple === 9999);
const noLaborNoLift = emailSegmentRoi({ ...base, segmentation_hours_monthly: 0, segment_lift_pct: 0 });
ok("no-labor no-lift blast_fine", noLaborNoLift.verdict === "blast_fine");
ok("no-labor no-lift roi 0", noLaborNoLift.roi_multiple === 0);

// lift moves money monotonically
const lift10 = emailSegmentRoi({ ...base, segment_lift_pct: 10 });
const lift20 = emailSegmentRoi({ ...base, segment_lift_pct: 20 });
ok("lift monotonic extra", lift20.extra_revenue > lift10.extra_revenue);
// extra(L) = blast_revenue * ((1+L/100)^2 - 1): 4000*0.21 = 840 at 10%, 4000*0.44 = 1760 at 20%
ok("lift10 extra 840", lift10.extra_revenue === 840);
ok("lift20 extra 1760", lift20.extra_revenue === 1760);
ok("lift10 roi < lift20 roi", lift10.roi_multiple < lift20.roi_multiple);

// schema vs outputExample vs live run on exampleQuery
const schemaKeys = Object.keys(emailSegmentRoiFitTool.outputSchema.properties);
ok("schema required matches properties", emailSegmentRoiFitTool.outputSchema.required.every((k) => k in emailSegmentRoiFitTool.outputSchema.properties));
ok("outputExample keys match schema", schemaKeys.every((k) => k in emailSegmentRoiFitTool.outputExample));
ok("outputExample has no extra keys", Object.keys(emailSegmentRoiFitTool.outputExample).length === schemaKeys.length);
ok("outputExample numbers are numbers", ["blast_sends", "blast_revenue", "segmented_open_rate_pct", "segmented_revenue", "extra_revenue", "segmentation_labor_cost", "net_gain", "roi_multiple"].every((k) => typeof emailSegmentRoiFitTool.outputExample[k] === "number"));
ok("outputExample verdict string", typeof emailSegmentRoiFitTool.outputExample.verdict === "string");
const exampleRun = await emailSegmentRoiFitTool.run(emailSegmentRoiFitTool.validate(emailSegmentRoiFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === emailSegmentRoiFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("money strings non-trivial", [exampleRun.money_note, exampleRun.headline, exampleRun.action].every((s) => typeof s === "string" && s.length > 20));
ok("run is deterministic", JSON.stringify(await emailSegmentRoiFitTool.run(emailSegmentRoiFitTool.validate(emailSegmentRoiFitTool.exampleQuery).value)) === JSON.stringify(exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
