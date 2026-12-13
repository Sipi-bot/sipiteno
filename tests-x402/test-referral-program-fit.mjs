// tests-x402/test-referral-program-fit.mjs — offline checks for x402-referral-program-fit
import { referralProgramFit, referralVerdict, referralProgramFitTool } from "../api/_lib/x402tools/x402-referral-program-fit.mjs";

const base = {
  customers: 2000,
  reward_cost_usd: 25,
  referred_arpu_usd: 45,
  referral_rate_pct: 5,
  referred_conversion_pct: 25,
  referred_churn_delta_pct: -10,
  program_admin_cost_usd: 150,
  ads_cac_usd: 120,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", referralProgramFitTool.slug === "x402-referral-program-fit");
ok("path", referralProgramFitTool.path === "/api/x402/x402-referral-program-fit");
ok("priceAtomic", referralProgramFitTool.priceAtomic === 2000);
ok("priceLabel", referralProgramFitTool.priceLabel === "0.002");
ok("description length <= 500", referralProgramFitTool.description.length <= 500);
ok("description has slug", referralProgramFitTool.description.includes("x402-referral-program-fit"));
ok("required triple", referralProgramFitTool.required.length === 3 && referralProgramFitTool.required.includes("customers") && referralProgramFitTool.required.includes("reward_cost_usd") && referralProgramFitTool.required.includes("referred_arpu_usd"));
ok("exampleQuery all strings", Object.values(referralProgramFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("params cover all inputs", ["customers", "referral_rate_pct", "reward_cost_usd", "referred_conversion_pct", "referred_arpu_usd", "referred_churn_delta_pct", "program_admin_cost_usd", "ads_cac_usd"].every((k) => k in referralProgramFitTool.params));

// validate errors
ok("missing customers", referralProgramFitTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", referralProgramFitTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", referralProgramFitTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", referralProgramFitTool.validate({ ...base, customers: -3 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", referralProgramFitTool.validate({ ...base, customers: 1.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing reward", referralProgramFitTool.validate({ customers: 2000 }).error === "REWARD_COST_USD_REQUIRED");
ok("reward zero", referralProgramFitTool.validate({ ...base, reward_cost_usd: 0 }).error === "REWARD_COST_USD_INVALID (POSITIVE NUMBER)");
ok("reward negative", referralProgramFitTool.validate({ ...base, reward_cost_usd: -25 }).error === "REWARD_COST_USD_INVALID (POSITIVE NUMBER)");
ok("missing arpu", referralProgramFitTool.validate({ customers: 2000, reward_cost_usd: 25 }).error === "REFERRED_ARPU_USD_REQUIRED");
ok("arpu negative", referralProgramFitTool.validate({ ...base, referred_arpu_usd: -1 }).error === "REFERRED_ARPU_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("rate negative", referralProgramFitTool.validate({ ...base, referral_rate_pct: -1 }).error === "REFERRAL_RATE_PCT_INVALID (NUMBER 0..100)");
ok("rate over 100", referralProgramFitTool.validate({ ...base, referral_rate_pct: 101 }).error === "REFERRAL_RATE_PCT_INVALID (NUMBER 0..100)");
ok("conversion negative", referralProgramFitTool.validate({ ...base, referred_conversion_pct: -5 }).error === "REFERRED_CONVERSION_PCT_INVALID (NUMBER 0..100)");
ok("conversion over 100", referralProgramFitTool.validate({ ...base, referred_conversion_pct: 120 }).error === "REFERRED_CONVERSION_PCT_INVALID (NUMBER 0..100)");
ok("churn delta under -100", referralProgramFitTool.validate({ ...base, referred_churn_delta_pct: -150 }).error === "REFERRED_CHURN_DELTA_PCT_INVALID (NUMBER -100..100)");
ok("churn delta over 100", referralProgramFitTool.validate({ ...base, referred_churn_delta_pct: 150 }).error === "REFERRED_CHURN_DELTA_PCT_INVALID (NUMBER -100..100)");
ok("admin negative", referralProgramFitTool.validate({ ...base, program_admin_cost_usd: -10 }).error === "PROGRAM_ADMIN_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("ads cac zero", referralProgramFitTool.validate({ ...base, ads_cac_usd: 0 }).error === "ADS_CAC_USD_INVALID (POSITIVE NUMBER)");
ok("ads cac negative", referralProgramFitTool.validate({ ...base, ads_cac_usd: -120 }).error === "ADS_CAC_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", referralProgramFitTool.validate(base).ok === true);
ok("strings coerced", referralProgramFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 2000);

// defaults
const defaults = referralProgramFitTool.validate({ customers: "5000", reward_cost_usd: "20", referred_arpu_usd: "30" }).value;
ok("default rate 5", defaults.referral_rate_pct === 5);
ok("default conversion 25", defaults.referred_conversion_pct === 25);
ok("default churn delta -10", defaults.referred_churn_delta_pct === -10);
ok("default admin 0", defaults.program_admin_cost_usd === 0);
ok("default ads cac 120", defaults.ads_cac_usd === 120);

// hand fixture: 2000*5% = 100 invites; 100*25% = 25 referred; gross 25*45 = 1125;
// churn penalty r2(1125*-10/100) = -112.5 (retention credit); rewards 25*25 = 625;
// program cost 775; net r2(1125+112.5-625-150) = 462.5; cac 775/25 = 31 vs 120 -> fund_referrals
const r = referralProgramFit(base);
ok("invites 100", r.invites === 100);
ok("referred 25", r.referred_customers === 25);
ok("gross 1125", r.referred_revenue_gross === 1125);
ok("churn penalty -112.5", r.churn_penalty === -112.5);
ok("rewards 625", r.rewards_cost === 625);
ok("program cost 775", r.program_cost === 775);
ok("net 462.5", r.referred_net_revenue === 462.5);
ok("referral cac 31", r.referral_cac === 31);
ok("ads equivalent 3000", r.ads_equivalent_cost === 3000);
ok("savings 2225", r.savings_vs_ads === 2225);
ok("blended cac 75.5", r.blended_cac === 75.5);
ok("fixture verdict fund_referrals", r.verdict === "fund_referrals");
ok("headline mentions 462.50", r.headline.includes("462.50"));
ok("headline mentions 31.00", r.headline.includes("31.00"));
ok("money_note earn their keep", r.money_note.includes("earn their keep"));

// churn delta sign discipline: positive delta is a cost, negative is a credit
const worseChurn = referralProgramFit({ ...base, referred_churn_delta_pct: 20 });
ok("worse churn penalty positive", worseChurn.churn_penalty === 225);
ok("worse churn net drops", worseChurn.referred_net_revenue < r.referred_net_revenue);
const flatChurn = referralProgramFit({ ...base, referred_churn_delta_pct: 0 });
ok("flat churn penalty 0", flatChurn.churn_penalty === 0);
ok("flat churn net 350", flatChurn.referred_net_revenue === 350);

// cheaper_ads branch: referral CAC >= ads CAC but net revenue still positive
// 500 customers, 10% rate -> 50 invites; 100% conversion -> 50 referred; arpu 40 -> gross 2000;
// reward 100 -> rewards 5000; program 5000; net 2000-5000 = -3000... no, need positive net.
// reward 45 -> rewards 2250; net 2000-2250 = -250 -> drop. Use reward 30: rewards 1500, net 500,
// cac r2(1500/50) = 30 vs ads 25 -> referral CAC above -> cheaper_ads
const cheaperAds = referralProgramFit({ customers: 500, reward_cost_usd: 30, referred_arpu_usd: 40, referral_rate_pct: 10, referred_conversion_pct: 100, referred_churn_delta_pct: 0, program_admin_cost_usd: 0, ads_cac_usd: 25 });
ok("cheaper_ads cac 30", cheaperAds.referral_cac === 30);
ok("cheaper_ads net 500", cheaperAds.referred_net_revenue === 500);
ok("cheaper_ads verdict", cheaperAds.verdict === "cheaper_ads");
ok("cheaper_ads money_note renegotiate", cheaperAds.money_note.includes("renegotiate"));
ok("cheaper_ads savings negative", cheaperAds.savings_vs_ads === -250);

// cheaper_ads boundary: referral CAC exactly == ads CAC -> cheaper_ads
const boundary = referralProgramFit({ customers: 500, reward_cost_usd: 25, referred_arpu_usd: 40, referral_rate_pct: 10, referred_conversion_pct: 100, referred_churn_delta_pct: 0, program_admin_cost_usd: 0, ads_cac_usd: 25 });
ok("boundary cac == ads -> cheaper_ads", boundary.verdict === "cheaper_ads");
ok("boundary just under -> fund", referralVerdict(10, 100, 24.99, 25) === "fund_referrals");

// drop_program branch 1: zero referred customers
const noReferrals = referralProgramFit({ ...base, referral_rate_pct: 0 });
ok("zero rate invites 0", noReferrals.invites === 0);
ok("zero rate referred 0", noReferrals.referred_customers === 0);
ok("zero rate drop_program", noReferrals.verdict === "drop_program");
ok("zero rate money_note funnel", noReferrals.money_note.includes("top of the funnel"));
ok("zero rate cac 0 finite", noReferrals.referral_cac === 0);
const noConv = referralProgramFit({ ...base, referred_conversion_pct: 0 });
ok("zero conversion drop_program", noConv.verdict === "drop_program");
ok("zero conversion blended falls back to ads", noConv.blended_cac === 120);

// drop_program branch 2: cash-negative program
// reward 70 -> rewards 1750 + admin 150 = 1900 program cost; gross 1125 + 112.5 credit - 1900 = -662.5
const cashBurn = referralProgramFit({ ...base, reward_cost_usd: 70 });
ok("cash burn net -662.5", cashBurn.referred_net_revenue === -662.5);
ok("cash burn drop_program", cashBurn.verdict === "drop_program");
ok("cash burn money_note burns cash", cashBurn.money_note.includes("burns cash"));

// verdict helper exact comparisons
ok("helper zero referred -> drop", referralVerdict(0, 100, 5, 120) === "drop_program");
ok("helper zero net -> drop", referralVerdict(10, 0, 5, 120) === "drop_program");
ok("helper negative net -> drop", referralVerdict(10, -1, 5, 120) === "drop_program");
ok("helper cac under ads -> fund", referralVerdict(10, 1, 100, 120) === "fund_referrals");
ok("helper cac == ads -> cheaper", referralVerdict(10, 1, 120, 120) === "cheaper_ads");
ok("helper cac over ads -> cheaper", referralVerdict(10, 1, 121, 120) === "cheaper_ads");

// rounding: 3333 customers, 7% rate -> r4(233.31) invites; 13% conv -> r4(30.3303) referred;
// arpu 17.33 -> gross r2(525.624) = 525.62; delta 15 -> penalty r2(78.843) = 78.84;
// reward 9.99 -> rewards r2(303.0006...) = 303 (r2 of 303.00069 -> 303); admin 12.34 -> cost r2(315.34)
// net r2(525.62 - 78.84 - 315.34) = 131.44; cac r2(315.34/30.3303) = 10.40 vs ads 9.50 -> cheaper_ads
const rounding = referralProgramFit({ customers: 3333, reward_cost_usd: 9.99, referred_arpu_usd: 17.33, referral_rate_pct: 7, referred_conversion_pct: 13, referred_churn_delta_pct: 15, program_admin_cost_usd: 12.34, ads_cac_usd: 9.5 });
ok("rounding invites 233.31", rounding.invites === 233.31);
ok("rounding referred 30.3303", rounding.referred_customers === 30.3303);
ok("rounding gross 525.62", rounding.referred_revenue_gross === 525.62);
ok("rounding penalty 78.84", rounding.churn_penalty === 78.84);
ok("rounding rewards 303", rounding.rewards_cost === 303);
ok("rounding program cost 315.34", rounding.program_cost === 315.34);
ok("rounding net 131.44", rounding.referred_net_revenue === 131.44);
ok("rounding cac 10.4", rounding.referral_cac === 10.4);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(referralProgramFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in referralProgramFitTool.outputExample));
ok("outputExample has no extra keys", Object.keys(referralProgramFitTool.outputExample).length === schemaKeys.length);
ok("outputExample numbers are numbers", ["invites", "referred_customers", "referred_revenue_gross", "churn_penalty", "rewards_cost", "program_cost", "referred_net_revenue", "referral_cac", "ads_cac", "ads_equivalent_cost", "savings_vs_ads", "blended_cac"].every((k) => typeof referralProgramFitTool.outputExample[k] === "number"));
const exampleRun = await referralProgramFitTool.run(referralProgramFitTool.validate(referralProgramFitTool.exampleQuery).value);
ok("example run matches outputExample exactly", schemaKeys.every((k) => exampleRun[k] === referralProgramFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("all values 2-decimal safe", ["invites", "referred_customers", "referred_revenue_gross", "churn_penalty", "rewards_cost", "program_cost", "referred_net_revenue", "referral_cac", "ads_cac", "ads_equivalent_cost", "savings_vs_ads", "blended_cac"].every((k) => Math.abs(Math.round(exampleRun[k] * 100) - exampleRun[k] * 100) < 1e-9));

// determinism: same input twice -> identical output
const again = await referralProgramFitTool.run(referralProgramFitTool.validate(referralProgramFitTool.exampleQuery).value);
ok("deterministic run", JSON.stringify(again) === JSON.stringify(exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
