// tests-x402/test-freemium-margin.mjs — offline checks for x402-freemium-margin
import { freemiumMargin, freemiumVerdict, freemiumMarginTool } from "../api/_lib/x402tools/x402-freemium-margin.mjs";

const base = {
  free_users: 8000,
  paid_users: 320,
  infra_cost_per_free_user_usd: 0.1,
  support_hours_per_1000_free: 1,
  ops_hourly_usd: 35,
  conversion_rate_pct: 4,
  paid_price_usd: 15,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", freemiumMarginTool.slug === "x402-freemium-margin");
ok("path", freemiumMarginTool.path === "/api/x402/x402-freemium-margin");
ok("priceAtomic", freemiumMarginTool.priceAtomic === 2000);
ok("priceLabel", freemiumMarginTool.priceLabel === "0.002");
ok("description length <= 500", freemiumMarginTool.description.length <= 500);
ok("description has slug", freemiumMarginTool.description.includes("x402-freemium-margin"));
ok("required pair", freemiumMarginTool.required.length === 2 && freemiumMarginTool.required.includes("free_users") && freemiumMarginTool.required.includes("paid_users"));
ok("exampleQuery all strings", Object.values(freemiumMarginTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing free", freemiumMarginTool.validate({}).error === "FREE_USERS_REQUIRED");
ok("blank free", freemiumMarginTool.validate({ free_users: " " }).error === "FREE_USERS_REQUIRED");
ok("free zero", freemiumMarginTool.validate({ ...base, free_users: 0 }).error === "FREE_USERS_INVALID (INTEGER >= 1)");
ok("free negative", freemiumMarginTool.validate({ ...base, free_users: -5 }).error === "FREE_USERS_INVALID (INTEGER >= 1)");
ok("free non-integer", freemiumMarginTool.validate({ ...base, free_users: 1.5 }).error === "FREE_USERS_INVALID (INTEGER >= 1)");
ok("missing paid", freemiumMarginTool.validate({ free_users: 8000 }).error === "PAID_USERS_REQUIRED");
ok("paid negative", freemiumMarginTool.validate({ ...base, paid_users: -1 }).error === "PAID_USERS_INVALID (INTEGER >= 0)");
ok("paid non-integer", freemiumMarginTool.validate({ ...base, paid_users: 2.5 }).error === "PAID_USERS_INVALID (INTEGER >= 0)");
ok("paid zero is valid", freemiumMarginTool.validate({ ...base, paid_users: 0 }).ok === true);
ok("infra negative", freemiumMarginTool.validate({ ...base, infra_cost_per_free_user_usd: -0.1 }).error === "INFRA_COST_PER_FREE_USER_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("support hours negative", freemiumMarginTool.validate({ ...base, support_hours_per_1000_free: -1 }).error === "SUPPORT_HOURS_PER_1000_FREE_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly zero", freemiumMarginTool.validate({ ...base, ops_hourly_usd: 0 }).error === "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("conv zero", freemiumMarginTool.validate({ ...base, conversion_rate_pct: 0 }).error === "CONVERSION_RATE_PCT_INVALID (NUMBER IN (0, 100])");
ok("conv over 100", freemiumMarginTool.validate({ ...base, conversion_rate_pct: 150 }).error === "CONVERSION_RATE_PCT_INVALID (NUMBER IN (0, 100])");
ok("price zero", freemiumMarginTool.validate({ ...base, paid_price_usd: 0 }).error === "PAID_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", freemiumMarginTool.validate(base).ok === true);
ok("strings coerced", freemiumMarginTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.free_users === 8000);

// defaults
const defaults = freemiumMarginTool.validate({ free_users: "1000", paid_users: "40" }).value;
ok("default infra 0.4", defaults.infra_cost_per_free_user_usd === 0.4);
ok("default support hours 6", defaults.support_hours_per_1000_free === 6);
ok("default hourly 35", defaults.ops_hourly_usd === 35);
ok("default conv 4", defaults.conversion_rate_pct === 4);
ok("default price 15", defaults.paid_price_usd === 15);

// hand fixture (exampleQuery): infra 8000*0.1=800; hours r2(8*1)=8 -> 8*35=280;
// cost 1080; mrr 320*15=4800; cac r4(1080/320)=3.375; ratio 25; share r4(22.5)=22.5 (cap_features)
const r = freemiumMargin(base);
ok("infra 800", r.infra_monthly_usd === 800);
ok("support_hours 8", r.support_hours === 8);
ok("support 280", r.support_monthly_usd === 280);
ok("cost 1080", r.free_tier_cost === 1080);
ok("mrr 4800", r.paid_mrr === 4800);
ok("cac 3.375", r.cac_proxy === 3.375);
ok("ratio 25", r.free_ratio === 25);
ok("share 22.5", r.cost_share_pct === 22.5);
ok("fixture verdict cap_features", r.verdict === "cap_features");
ok("headline mentions 1080", r.headline.includes("1080.00"));
ok("headline mentions ratio", r.headline.includes("25.00x"));
ok("money_note fence", r.money_note.includes("fence"));

// cut branch: defaults-priced fixture -> infra 3200 + support 1680 = 4880 vs 4800 MRR
const cut = freemiumMargin({ free_users: 8000, paid_users: 320 });
ok("cut infra 3200", cut.infra_monthly_usd === 3200);
ok("cut support 1680", cut.support_monthly_usd === 1680);
ok("cut cost 4880", cut.free_tier_cost === 4880);
ok("cut share 101.6667", cut.cost_share_pct === 101.6667);
ok("cut verdict", cut.verdict === "cut_free_tier");
ok("cut money_note subsidy", cut.money_note.includes("subsidy"));

// pays branch: 200 free, 400 paid -> infra 80 + hours r2(0.2*6)=1.2*35=42 -> 122 vs 6000 MRR
const pays = freemiumMargin({ free_users: 200, paid_users: 400 });
ok("pays cost 122", pays.free_tier_cost === 122);
ok("pays mrr 6000", pays.paid_mrr === 6000);
ok("pays ratio 0.5", pays.free_ratio === 0.5);
ok("pays share 2.0333", pays.cost_share_pct === 2.0333);
ok("pays verdict", pays.verdict === "freemium_pays");
ok("pays money_note conversion", pays.money_note.includes("conversion"));

// rounding: 1234 free, 100 paid -> infra 493.6; hours r2(1.234*6)=7.4 -> 259; cost 752.6;
// mrr 1500; ratio 12.34; share r4(50.17333)=50.1733; cac r4(752.6/49.36)=15.2471 (cap, ratio in band)
const rounding = freemiumMargin({ free_users: 1234, paid_users: 100 });
ok("rounding infra", rounding.infra_monthly_usd === 493.6);
ok("rounding hours", rounding.support_hours === 7.4);
ok("rounding cost", rounding.free_tier_cost === 752.6);
ok("rounding ratio r4", rounding.free_ratio === 12.34);
ok("rounding share r4", rounding.cost_share_pct === 50.1733);
ok("rounding cac r4", rounding.cac_proxy === 15.2472);
ok("rounding verdict cap", rounding.verdict === "cap_features");

// zero paid guard: no NaN, sentinel -1 fields, cut verdict
const zero = freemiumMargin({ ...base, paid_users: 0 });
ok("zero paid cost finite", Number.isFinite(zero.free_tier_cost));
ok("zero paid mrr 0", zero.paid_mrr === 0);
ok("zero paid no NaN ratio", Number.isFinite(zero.free_ratio) && zero.free_ratio === -1);
ok("zero paid no NaN share", Number.isFinite(zero.cost_share_pct) && zero.cost_share_pct === -1);
ok("zero paid no NaN cac", Number.isFinite(zero.cac_proxy));
ok("zero paid verdict cut", zero.verdict === "cut_free_tier");

// verdict boundaries (ratio 2/20, share 10/25)
ok("ratio exactly 2 cap", freemiumVerdict(2, 5) === "cap_features");
ok("ratio just under 2 pays", freemiumVerdict(1.999, 5) === "freemium_pays");
ok("ratio exactly 20 cap", freemiumVerdict(20, 5) === "cap_features");
ok("ratio just over 20 with low share pays", freemiumVerdict(20.001, 5) === "freemium_pays");
ok("share exactly 10 cap", freemiumVerdict(1.5, 10) === "cap_features");
ok("share just under 10 pays", freemiumVerdict(1.5, 9.999) === "freemium_pays");
ok("share exactly 25 cap", freemiumVerdict(25, 25) === "cap_features");
ok("share just over 25 with high ratio cuts", freemiumVerdict(25, 25.001) === "cut_free_tier");
ok("ratio exactly 20 with share 25.001 cap", freemiumVerdict(20, 25.001) === "cap_features");
ok("both bands trigger cut", freemiumVerdict(30, 30) === "cut_free_tier");
ok("high ratio mid share cap", freemiumVerdict(25, 22.5) === "cap_features");
ok("mid ratio high share cap", freemiumVerdict(10, 30) === "cap_features");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(freemiumMarginTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in freemiumMarginTool.outputExample));
ok("outputExample numbers are numbers", ["infra_monthly_usd", "support_hours", "support_monthly_usd", "free_tier_cost", "paid_mrr", "cac_proxy", "free_ratio", "cost_share_pct"].every((k) => typeof freemiumMarginTool.outputExample[k] === "number"));
const exampleRun = await freemiumMarginTool.run(freemiumMarginTool.validate(freemiumMarginTool.exampleQuery).value);
ok("example run matches outputExample", ["infra_monthly_usd", "support_hours", "support_monthly_usd", "free_tier_cost", "paid_mrr", "cac_proxy", "free_ratio", "cost_share_pct", "verdict"].every((k) => exampleRun[k] === freemiumMarginTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
