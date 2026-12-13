// tests-x402/test-influencer-seeding-roi.mjs — offline checks for x402-influencer-seeding-roi
import { influencerSeedingRoi, seedingVerdict, influencerSeedingRoiTool } from "../api/_lib/x402tools/x402-influencer-seeding-roi.mjs";

const base = {
  influencers_seeded: 60,
  unit_cost_usd: 45,
  ugc_rate_pct: 20,
  ugc_impressions_avg: 4000,
  conversion_per_1k_impressions: 1.2,
  paid_post_cost_usd: 800,
  ltv_usd: 120,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", influencerSeedingRoiTool.slug === "x402-influencer-seeding-roi");
ok("path", influencerSeedingRoiTool.path === "/api/x402/x402-influencer-seeding-roi");
ok("priceAtomic", influencerSeedingRoiTool.priceAtomic === 2000);
ok("priceLabel", influencerSeedingRoiTool.priceLabel === "0.002");
ok("description length <= 500", influencerSeedingRoiTool.description.length <= 500);
ok("description has slug", influencerSeedingRoiTool.description.includes("x402-influencer-seeding-roi"));
ok("required is influencers_seeded", influencerSeedingRoiTool.required.length === 1 && influencerSeedingRoiTool.required[0] === "influencers_seeded");
ok("exampleQuery all strings", Object.values(influencerSeedingRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing influencers", influencerSeedingRoiTool.validate({}).error === "INFLUENCERS_SEEDED_REQUIRED");
ok("blank influencers", influencerSeedingRoiTool.validate({ influencers_seeded: " " }).error === "INFLUENCERS_SEEDED_REQUIRED");
ok("influencers zero", influencerSeedingRoiTool.validate({ ...base, influencers_seeded: 0 }).error === "INFLUENCERS_SEEDED_INVALID (INTEGER >= 1)");
ok("influencers negative", influencerSeedingRoiTool.validate({ ...base, influencers_seeded: -3 }).error === "INFLUENCERS_SEEDED_INVALID (INTEGER >= 1)");
ok("influencers non-integer", influencerSeedingRoiTool.validate({ ...base, influencers_seeded: 2.5 }).error === "INFLUENCERS_SEEDED_INVALID (INTEGER >= 1)");
ok("unit cost zero", influencerSeedingRoiTool.validate({ ...base, unit_cost_usd: 0 }).error === "UNIT_COST_USD_INVALID (POSITIVE NUMBER)");
ok("unit cost negative", influencerSeedingRoiTool.validate({ ...base, unit_cost_usd: -45 }).error === "UNIT_COST_USD_INVALID (POSITIVE NUMBER)");
// ugc rate guards
ok("ugc rate zero", influencerSeedingRoiTool.validate({ ...base, ugc_rate_pct: 0 }).error === "UGC_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("ugc rate negative", influencerSeedingRoiTool.validate({ ...base, ugc_rate_pct: -5 }).error === "UGC_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("ugc rate over 100", influencerSeedingRoiTool.validate({ ...base, ugc_rate_pct: 101 }).error === "UGC_RATE_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("ugc rate 100 valid", influencerSeedingRoiTool.validate({ ...base, ugc_rate_pct: 100 }).ok === true);
ok("impressions zero", influencerSeedingRoiTool.validate({ ...base, ugc_impressions_avg: 0 }).error === "UGC_IMPRESSIONS_AVG_INVALID (POSITIVE NUMBER)");
ok("conversion zero", influencerSeedingRoiTool.validate({ ...base, conversion_per_1k_impressions: 0 }).error === "CONVERSION_PER_1K_IMPRESSIONS_INVALID (POSITIVE NUMBER)");
ok("paid post zero", influencerSeedingRoiTool.validate({ ...base, paid_post_cost_usd: 0 }).error === "PAID_POST_COST_USD_INVALID (POSITIVE NUMBER)");
ok("ltv negative", influencerSeedingRoiTool.validate({ ...base, ltv_usd: -1 }).error === "LTV_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", influencerSeedingRoiTool.validate(base).ok === true);
ok("strings coerced", influencerSeedingRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.influencers_seeded === 60);

// defaults
const defaults = influencerSeedingRoiTool.validate({ influencers_seeded: "10" }).value;
ok("default unit 45", defaults.unit_cost_usd === 45);
ok("default ugc rate 20", defaults.ugc_rate_pct === 20);
ok("default impressions 4000", defaults.ugc_impressions_avg === 4000);
ok("default conversion 1.2", defaults.conversion_per_1k_impressions === 1.2);
ok("default paid post 800", defaults.paid_post_cost_usd === 800);
ok("default ltv 120", defaults.ltv_usd === 120);

// hand fixture: 60*45=2700; posts 60*20/100=12; impressions 12*4000=48000;
// conversions 48*1.2=57.6; cac_seed 2700/57.6=46.875; per post 4.8 ->
// cac_paid_post 800/4.8=166.6667; 46.875 < 83.33335 (seed_first)
const r = influencerSeedingRoi(base);
ok("seeding_cost 2700", r.seeding_cost === 2700);
ok("expected_ugc_posts 12", r.expected_ugc_posts === 12);
ok("impressions 48000", r.impressions === 48000);
ok("expected_conversions 57.6", r.expected_conversions === 57.6);
ok("cac_seed 46.875", r.cac_seed === 46.875);
ok("cac_paid_post 166.6667", r.cac_paid_post === 166.6667);
ok("fixture verdict seed_first", r.verdict === "seed_first");
ok("cac_seed under half paid", r.cac_seed < r.cac_paid_post / 2);
ok("headline mentions 2700", r.headline.includes("2700.00"));
ok("money_note paid post fees", r.money_note.includes("paid post fees"));

// rounding: 37*41.33=1529.21; posts r2(37*17/100)=6.29; impressions 6.29*3900=24531;
// conversions r4(24.531*1.1)=26.9841; cac_seed r4(1529.21/26.9841)=56.6708;
// per post r4(3.9*1.1)=4.29 -> cac_paid_post r4(750/4.29)=174.8252
const rounding = influencerSeedingRoi({ influencers_seeded: 37, unit_cost_usd: 41.33, ugc_rate_pct: 17, ugc_impressions_avg: 3900, conversion_per_1k_impressions: 1.1, paid_post_cost_usd: 750, ltv_usd: 110 });
ok("rounding seeding_cost", rounding.seeding_cost === 1529.21);
ok("rounding posts r2", rounding.expected_ugc_posts === 6.29);
ok("rounding impressions r2", rounding.impressions === 24531);
ok("rounding conversions r4", rounding.expected_conversions === 26.9841);
ok("rounding cac_seed r4", rounding.cac_seed === 56.6708);
ok("rounding cac_paid_post r4", rounding.cac_paid_post === 174.8252);
ok("rounding verdict", rounding.verdict === "seed_first");

// half-cac boundary: same seeding math (cac_seed 46.875), vary the paid post fee
ok("boundary pay_direct (cac >= paid)", influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 96 }).verdict === "pay_direct");
ok("boundary pay_direct cac", influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 96 }).cac_seed >= influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 96 }).cac_paid_post);
ok("boundary strategic", influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 288 }).verdict === "seed_strategic");
ok("boundary strategic between", (() => { const x = influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 288 }); return x.cac_seed >= x.cac_paid_post / 2 && x.cac_seed < x.cac_paid_post; })());
ok("boundary seed_first", influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 480 }).verdict === "seed_first");
ok("boundary seed_first just under half", influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 480 }).cac_seed < influencerSeedingRoi({ influencers_seeded: 10, paid_post_cost_usd: 480 }).cac_paid_post / 2);

// verdict helper boundaries
ok("verdict exactly half strategic", seedingVerdict(50, 100) === "seed_strategic");
ok("verdict just under half seed_first", seedingVerdict(49.99, 100) === "seed_first");
ok("verdict equal paid pay_direct", seedingVerdict(100, 100) === "pay_direct");
ok("verdict just under paid strategic", seedingVerdict(99.99, 100) === "seed_strategic");

// ugc rate 100% edge via full run: every seeded influencer posts
const all = influencerSeedingRoi({ influencers_seeded: 20, ugc_rate_pct: 100 });
ok("rate 100 posts equal influencers", all.expected_ugc_posts === 20);
ok("rate 100 impressions", all.impressions === 80000);
ok("rate 100 conversions", all.expected_conversions === 96);
ok("rate 100 cac", all.cac_seed === 9.375);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(influencerSeedingRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in influencerSeedingRoiTool.outputExample));
ok("outputExample numbers are numbers", ["seeding_cost", "expected_ugc_posts", "impressions", "expected_conversions", "cac_seed", "cac_paid_post"].every((k) => typeof influencerSeedingRoiTool.outputExample[k] === "number"));
const exampleRun = await influencerSeedingRoiTool.run(influencerSeedingRoiTool.validate(influencerSeedingRoiTool.exampleQuery).value);
ok("example run matches outputExample", ["seeding_cost", "expected_ugc_posts", "impressions", "expected_conversions", "cac_seed", "cac_paid_post", "verdict"].every((k) => exampleRun[k] === influencerSeedingRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
