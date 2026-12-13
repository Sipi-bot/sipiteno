// tests-x402/test-referral-program-roi.mjs — offline checks for x402-referral-program-roi
import { referralProgramRoi, referralVerdict, referralProgramRoiTool } from "../api/_lib/x402tools/x402-referral-program-roi.mjs";

const base = {
  customers_per_month: 400,
  avg_order_value_usd: 85,
  advocate_participation_pct: 10,
  referrals_per_advocate: 0.6,
  reward_giver_usd: 20,
  reward_invitee_usd: 15,
  product_margin_pct: 60,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", referralProgramRoiTool.slug === "x402-referral-program-roi");
ok("path", referralProgramRoiTool.path === "/api/x402/x402-referral-program-roi");
ok("priceAtomic", referralProgramRoiTool.priceAtomic === 2000);
ok("priceLabel", referralProgramRoiTool.priceLabel === "0.002");
ok("description length <= 500", referralProgramRoiTool.description.length <= 500);
ok("description has slug", referralProgramRoiTool.description.includes("x402-referral-program-roi"));
ok("required pair", referralProgramRoiTool.required.length === 2 && referralProgramRoiTool.required.includes("customers_per_month") && referralProgramRoiTool.required.includes("avg_order_value_usd"));
ok("exampleQuery all strings", Object.values(referralProgramRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing customers", referralProgramRoiTool.validate({}).error === "CUSTOMERS_PER_MONTH_REQUIRED");
ok("blank customers", referralProgramRoiTool.validate({ customers_per_month: " " }).error === "CUSTOMERS_PER_MONTH_REQUIRED");
ok("customers zero", referralProgramRoiTool.validate({ ...base, customers_per_month: 0 }).error === "CUSTOMERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("customers negative", referralProgramRoiTool.validate({ ...base, customers_per_month: -4 }).error === "CUSTOMERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("customers non-integer", referralProgramRoiTool.validate({ ...base, customers_per_month: 1.5 }).error === "CUSTOMERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing aov", referralProgramRoiTool.validate({ customers_per_month: 400 }).error === "AVG_ORDER_VALUE_USD_REQUIRED");
ok("aov zero", referralProgramRoiTool.validate({ ...base, avg_order_value_usd: 0 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", referralProgramRoiTool.validate({ ...base, avg_order_value_usd: -85 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("participation negative", referralProgramRoiTool.validate({ ...base, advocate_participation_pct: -1 }).error === "ADVOCATE_PARTICIPATION_PCT_INVALID (0-100)");
ok("participation over 100", referralProgramRoiTool.validate({ ...base, advocate_participation_pct: 101 }).error === "ADVOCATE_PARTICIPATION_PCT_INVALID (0-100)");
ok("referrals negative", referralProgramRoiTool.validate({ ...base, referrals_per_advocate: -0.1 }).error === "REFERRALS_PER_ADVOCATE_INVALID (NON-NEGATIVE NUMBER)");
ok("giver negative", referralProgramRoiTool.validate({ ...base, reward_giver_usd: -1 }).error === "REWARD_GIVER_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("invitee negative", referralProgramRoiTool.validate({ ...base, reward_invitee_usd: -1 }).error === "REWARD_INVITEE_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("margin negative", referralProgramRoiTool.validate({ ...base, product_margin_pct: -1 }).error === "PRODUCT_MARGIN_PCT_INVALID (0-100)");
ok("margin over 100", referralProgramRoiTool.validate({ ...base, product_margin_pct: 100.5 }).error === "PRODUCT_MARGIN_PCT_INVALID (0-100)");
ok("valid passes", referralProgramRoiTool.validate(base).ok === true);
ok("strings coerced", referralProgramRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers_per_month === 400);

// boundary values accepted
ok("participation 0 valid", referralProgramRoiTool.validate({ ...base, advocate_participation_pct: 0 }).ok === true);
ok("participation 100 valid", referralProgramRoiTool.validate({ ...base, advocate_participation_pct: 100 }).ok === true);
ok("margin 100 valid", referralProgramRoiTool.validate({ ...base, product_margin_pct: 100 }).ok === true);

// defaults
const defaults = referralProgramRoiTool.validate({ customers_per_month: "10", avg_order_value_usd: "50" }).value;
ok("default participation 10", defaults.advocate_participation_pct === 10);
ok("default referrals 0.6", defaults.referrals_per_advocate === 0.6);
ok("default giver 20", defaults.reward_giver_usd === 20);
ok("default invitee 15", defaults.reward_invitee_usd === 15);
ok("default margin 60", defaults.product_margin_pct === 60);

// hand fixture: 400*10% = 40 advocates r4; 40*0.6 = 24 referred r2; 24*85 = 2040;
// reward r2(24*35) = 840; margin_cost r2(2040*0.4) = 816; net 2040-840-816 = 384;
// net_per_referral r2(384/24) = 16; effective_cpa r2(840/24) = 35 (sweeten_reward)
const r = referralProgramRoi(base);
ok("advocates 40", r.advocates === 40);
ok("referred 24", r.referred_customers === 24);
ok("revenue 2040", r.referred_revenue === 2040);
ok("reward 840", r.reward_cost === 840);
ok("margin_cost 816", r.margin_cost === 816);
ok("net 384", r.net_monthly === 384);
ok("net_per_referral 16", r.net_per_referral === 16);
ok("effective_cpa 35", r.effective_cpa === 35);
ok("fixture verdict sweeten_reward", r.verdict === "sweeten_reward");
ok("headline mentions 384", r.headline.includes("384.00"));
ok("money_note sweeten", r.money_note.includes("sweeten the invitee reward"));
ok("action re-run trigger", r.action.includes("re-run"));

// rounding: 300*12.5% = 37.5 advocates; *0.4... 37.5*0.44 = 16.5 referred;
// 16.5*71.7 = 1183.05 revenue; reward 16.5*31 = 511.5; margin_cost r2(1183.05*0.375) = 443.64;
// net 227.91; npr 13.81; cpa 31
const rounding = referralProgramRoi({ customers_per_month: 300, avg_order_value_usd: 71.7, advocate_participation_pct: 12.5, referrals_per_advocate: 0.44, reward_giver_usd: 17.25, reward_invitee_usd: 13.75, product_margin_pct: 62.5 });
ok("rounding advocates 37.5", rounding.advocates === 37.5);
ok("rounding referred 16.5", rounding.referred_customers === 16.5);
ok("rounding revenue 1183.05", rounding.referred_revenue === 1183.05);
ok("rounding reward 511.5", rounding.reward_cost === 511.5);
ok("rounding margin_cost 443.64", rounding.margin_cost === 443.64);
ok("rounding net 227.91", rounding.net_monthly === 227.91);
ok("rounding npr 13.81", rounding.net_per_referral === 13.81);
ok("rounding cpa 31", rounding.effective_cpa === 31);

// launch branch: net > 0 AND effective_cpa under half of the 50 USD paid proxy
const launch = referralProgramRoi({ ...base, reward_giver_usd: 5, reward_invitee_usd: 5 });
ok("launch net 984", launch.net_monthly === 984);
ok("launch cpa 10", launch.effective_cpa === 10);
ok("launch verdict", launch.verdict === "launch_program");
ok("launch money_note cheapest channel", launch.money_note.includes("cheapest acquisition channel"));

// organic branch: rewards eat the contribution margin
const organic = referralProgramRoi({ ...base, avg_order_value_usd: 40, product_margin_pct: 30 });
ok("organic net negative", organic.net_monthly < 0);
ok("organic verdict", organic.verdict === "organic_fine");
ok("organic money_note word of mouth", organic.money_note.includes("organic word of mouth"));

// reward > margin edge: 200 USD rewards per referral vs 51 USD contribution
const rewardHeavy = referralProgramRoi({ ...base, reward_giver_usd: 100, reward_invitee_usd: 100 });
ok("rewardHeavy net negative", rewardHeavy.net_monthly < 0);
ok("rewardHeavy cpa over contribution", rewardHeavy.effective_cpa > 85 * 0.6);
ok("rewardHeavy verdict organic_fine", rewardHeavy.verdict === "organic_fine");

// free rewards edge: zero reward cost still launches on pure contribution
const free = referralProgramRoi({ ...base, reward_giver_usd: 0, reward_invitee_usd: 0 });
ok("free reward_cost 0", free.reward_cost === 0);
ok("free cpa 0", free.effective_cpa === 0);
ok("free verdict launch_program", free.verdict === "launch_program");

// boundary participation 0 via direct compute (validate accepts 0)
const zero = referralProgramRoi({ ...base, advocate_participation_pct: 0 });
ok("zero advocates", zero.advocates === 0);
ok("zero referred", zero.referred_customers === 0);
ok("zero revenue", zero.referred_revenue === 0);
ok("zero net", zero.net_monthly === 0);
ok("zero no NaN cpa", Number.isFinite(zero.effective_cpa) && zero.effective_cpa === 0);
ok("zero no NaN npr", Number.isFinite(zero.net_per_referral) && zero.net_per_referral === 0);
ok("zero verdict organic_fine", zero.verdict === "organic_fine");

// verdict boundaries
ok("net 0 organic_fine", referralVerdict(0, 0) === "organic_fine");
ok("net negative organic_fine", referralVerdict(-5, 0) === "organic_fine");
ok("cpa == half proxy sweeten", referralVerdict(100, 25) === "sweeten_reward");
ok("cpa just under half proxy launch", referralVerdict(100, 24.99) === "launch_program");
ok("custom proxy half sweeten", referralVerdict(10, 10, 20) === "sweeten_reward");
ok("custom proxy just under launch", referralVerdict(10, 9.99, 20) === "launch_program");

// outputExample matches schema + live run on exampleQuery (byte-identical)
const schemaKeys = Object.keys(referralProgramRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in referralProgramRoiTool.outputExample));
ok("outputExample numbers are numbers", ["advocates", "referred_customers", "referred_revenue", "reward_cost", "margin_cost", "net_monthly", "net_per_referral", "effective_cpa"].every((k) => typeof referralProgramRoiTool.outputExample[k] === "number"));
const exampleRun = await referralProgramRoiTool.run(referralProgramRoiTool.validate(referralProgramRoiTool.exampleQuery).value);
ok("example run byte-identical to outputExample", JSON.stringify(exampleRun) === JSON.stringify(referralProgramRoiTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
