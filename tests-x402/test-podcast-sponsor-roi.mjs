// tests-x402/test-podcast-sponsor-roi.mjs — offline checks for x402-podcast-sponsor-roi
import { podcastSponsorRoi, sponsorVerdict, podcastSponsorRoiTool } from "../api/_lib/x402tools/x402-podcast-sponsor-roi.mjs";

const base = {
  listens_per_episode: 12000,
  cpm_usd: 22,
  episodes_per_month: 4,
  conversion_rate_pct: 0.5,
  ltv_usd: 180,
  promo_code_leak_pct: 15,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", podcastSponsorRoiTool.slug === "x402-podcast-sponsor-roi");
ok("path", podcastSponsorRoiTool.path === "/api/x402/x402-podcast-sponsor-roi");
ok("priceAtomic", podcastSponsorRoiTool.priceAtomic === 2000);
ok("priceLabel", podcastSponsorRoiTool.priceLabel === "0.002");
ok("description length <= 500", podcastSponsorRoiTool.description.length <= 500);
ok("description has slug", podcastSponsorRoiTool.description.includes("x402-podcast-sponsor-roi"));
ok("required pair", podcastSponsorRoiTool.required.length === 2 && podcastSponsorRoiTool.required.includes("listens_per_episode") && podcastSponsorRoiTool.required.includes("cpm_usd"));
ok("exampleQuery all strings", Object.values(podcastSponsorRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing listens", podcastSponsorRoiTool.validate({}).error === "LISTENS_PER_EPISODE_REQUIRED");
ok("blank listens", podcastSponsorRoiTool.validate({ listens_per_episode: " " }).error === "LISTENS_PER_EPISODE_REQUIRED");
ok("listens zero", podcastSponsorRoiTool.validate({ ...base, listens_per_episode: 0 }).error === "LISTENS_PER_EPISODE_INVALID (INTEGER >= 1)");
ok("listens negative", podcastSponsorRoiTool.validate({ ...base, listens_per_episode: -5 }).error === "LISTENS_PER_EPISODE_INVALID (INTEGER >= 1)");
ok("listens non-integer", podcastSponsorRoiTool.validate({ ...base, listens_per_episode: 1.5 }).error === "LISTENS_PER_EPISODE_INVALID (INTEGER >= 1)");
ok("missing cpm", podcastSponsorRoiTool.validate({ listens_per_episode: 12000 }).error === "CPM_USD_REQUIRED");
ok("cpm zero", podcastSponsorRoiTool.validate({ ...base, cpm_usd: 0 }).error === "CPM_USD_INVALID (POSITIVE NUMBER)");
ok("cpm negative", podcastSponsorRoiTool.validate({ ...base, cpm_usd: -22 }).error === "CPM_USD_INVALID (POSITIVE NUMBER)");
ok("episodes zero", podcastSponsorRoiTool.validate({ ...base, episodes_per_month: 0 }).error === "EPISODES_PER_MONTH_INVALID (INTEGER >= 1)");
ok("conversion negative", podcastSponsorRoiTool.validate({ ...base, conversion_rate_pct: -1 }).error === "CONVERSION_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("ltv zero", podcastSponsorRoiTool.validate({ ...base, ltv_usd: 0 }).error === "LTV_USD_INVALID (POSITIVE NUMBER)");
ok("leak negative", podcastSponsorRoiTool.validate({ ...base, promo_code_leak_pct: -5 }).error === "PROMO_CODE_LEAK_PCT_INVALID (NUMBER 0..100)");
ok("leak over 100", podcastSponsorRoiTool.validate({ ...base, promo_code_leak_pct: 150 }).error === "PROMO_CODE_LEAK_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", podcastSponsorRoiTool.validate(base).ok === true);
ok("strings coerced", podcastSponsorRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.listens_per_episode === 12000);

// defaults
const defaults = podcastSponsorRoiTool.validate({ listens_per_episode: "5000", cpm_usd: "20" }).value;
ok("default episodes 4", defaults.episodes_per_month === 4);
ok("default conversion 0.5", defaults.conversion_rate_pct === 0.5);
ok("default ltv 180", defaults.ltv_usd === 180);
ok("default leak 15", defaults.promo_code_leak_pct === 15);

// hand fixture: 12000*4 = 48000 impressions; 48000*22/1000 = 1056;
// attributed 48000*0.5% = 240; leak 15% -> 36; true 204; cac r2(1056/204) = 5.18 (sponsor_fits)
const r = podcastSponsorRoi(base);
ok("monthly_cost 1056", r.monthly_cost === 1056);
ok("impressions 48000", r.impressions === 48000);
ok("attributed_signups 240", r.attributed_signups === 240);
ok("leaked_signups 36", r.leaked_signups === 36);
ok("true_signups 204", r.true_signups === 204);
ok("cac 5.18", r.cac === 5.18);
ok("fixture verdict sponsor_fits", r.verdict === "sponsor_fits");
ok("headline mentions 1056", r.headline.includes("1056.00"));
ok("headline mentions 5.18", r.headline.includes("5.18"));
ok("money_note leak", r.money_note.includes("leak"));

// leak adjustment actually moves the numbers (0% vs 15% vs 100%)
const noLeak = podcastSponsorRoi({ ...base, promo_code_leak_pct: 0 });
ok("no-leak true_signups 240", noLeak.true_signups === 240);
ok("no-leak cac 4.4", noLeak.cac === 4.4);
const fullLeak = podcastSponsorRoi({ ...base, promo_code_leak_pct: 100 });
ok("full leak true_signups 0", fullLeak.true_signups === 0);
ok("full leak pass_sponsor", fullLeak.verdict === "pass_sponsor");
ok("full leak money_note unmeasurable", fullLeak.money_note.includes("cannot"));

// negotiate_rate branch: cac >= ltv/3 but < ltv
// 5000 listens, 1 ep, cpm 30 -> cost 150; attributed 25; leak 15 -> true 21.25; cac r2(150/21.25)=7.06
// ltv 15: ltv/3 = 5 -> 7.06 >= 5 and < 15 -> negotiate_rate
const negotiate = podcastSponsorRoi({ listens_per_episode: 5000, cpm_usd: 30, episodes_per_month: 1, conversion_rate_pct: 0.5, ltv_usd: 15, promo_code_leak_pct: 15 });
ok("negotiate cac 7.06", negotiate.cac === 7.06);
ok("negotiate verdict", negotiate.verdict === "negotiate_rate");
ok("negotiate money_note rate card", negotiate.money_note.includes("rate card"));

// pass_sponsor branch: cac >= ltv
// 1000 listens, 1 ep, cpm 50 -> cost 50; attributed 5; leak 0 -> true 5; cac 10; ltv 10 -> pass
const passCase = podcastSponsorRoi({ listens_per_episode: 1000, cpm_usd: 50, episodes_per_month: 1, conversion_rate_pct: 0.5, ltv_usd: 10, promo_code_leak_pct: 0 });
ok("pass cac 10", passCase.cac === 10);
ok("pass verdict", passCase.verdict === "pass_sponsor");
ok("pass money_note", passCase.money_note.includes("pass"));

// boundary ltv/3: verdict helper exact comparisons
ok("boundary cac == ltv/3 -> negotiate", sponsorVerdict(60, 180) === "negotiate_rate");
ok("boundary cac just under ltv/3 -> fits", sponsorVerdict(59.99, 180) === "sponsor_fits");
ok("boundary cac == ltv -> pass", sponsorVerdict(180, 180) === "pass_sponsor");
ok("boundary cac just under ltv -> negotiate", sponsorVerdict(179.99, 180) === "negotiate_rate");

// zero conversions guard: conversion_rate_pct 0 -> no signups, cac 0 but pass_sponsor
const zeroConv = podcastSponsorRoi({ ...base, conversion_rate_pct: 0 });
ok("zero conv attributed 0", zeroConv.attributed_signups === 0);
ok("zero conv true_signups 0", zeroConv.true_signups === 0);
ok("zero conv cac finite", Number.isFinite(zeroConv.cac));
ok("zero conv pass_sponsor", zeroConv.verdict === "pass_sponsor");

// rounding: 3741 listens * 3 eps = 11223 impressions; * 17.33/1000 -> r2(194.4946) = 194.49
// attributed r4(11223*0.35/100) = 39.2805; leak 12% -> r4(4.7137) = 4.7137; true 34.5668; cac r2(194.49/34.5668) = 5.63
const rounding = podcastSponsorRoi({ listens_per_episode: 3741, cpm_usd: 17.33, episodes_per_month: 3, conversion_rate_pct: 0.35, ltv_usd: 90, promo_code_leak_pct: 12 });
ok("rounding monthly_cost", rounding.monthly_cost === 194.49);
ok("rounding attributed r4", rounding.attributed_signups === 39.2805);
ok("rounding leaked r4", rounding.leaked_signups === 4.7137);
ok("rounding true r4", rounding.true_signups === 34.5668);
ok("rounding cac r2", rounding.cac === 5.63);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(podcastSponsorRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in podcastSponsorRoiTool.outputExample));
ok("outputExample numbers are numbers", ["monthly_cost", "impressions", "attributed_signups", "leaked_signups", "true_signups", "cac"].every((k) => typeof podcastSponsorRoiTool.outputExample[k] === "number"));
const exampleRun = await podcastSponsorRoiTool.run(podcastSponsorRoiTool.validate(podcastSponsorRoiTool.exampleQuery).value);
ok("example run matches outputExample", ["monthly_cost", "impressions", "attributed_signups", "leaked_signups", "true_signups", "cac", "verdict"].every((k) => exampleRun[k] === podcastSponsorRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
