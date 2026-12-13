// tests-x402/test-auth-cost-per-user.mjs — offline checks for x402-auth-cost-per-user
import { authCost, authVerdict, authCostTool } from "../api/_lib/x402tools/x402-auth-cost-per-user.mjs";

const base = {
  monthly_active_users: 8000,
  auth_provider_price_per_mau_usd: 0.035,
  logins_per_mau_month: 12,
  build_maintain_hours_month: 8,
  engineer_hourly_usd: 70,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", authCostTool.slug === "x402-auth-cost-per-user");
ok("path", authCostTool.path === "/api/x402/x402-auth-cost-per-user");
ok("priceAtomic", authCostTool.priceAtomic === 2000);
ok("priceLabel", authCostTool.priceLabel === "0.002");
ok("serviceName", authCostTool.serviceName === "Sipiteno Auth Cost Per User");
ok("tags", JSON.stringify(authCostTool.tags) === JSON.stringify(["agent-tools", "microsaas-analog"]));
ok("description length <= 500", authCostTool.description.length <= 500);
ok("description has slug", authCostTool.description.includes("x402-auth-cost-per-user"));
ok("required both", authCostTool.required.length === 2 && authCostTool.required.includes("monthly_active_users") && authCostTool.required.includes("auth_provider_price_per_mau_usd"));
ok("exampleQuery all strings", Object.values(authCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing mau", authCostTool.validate({ auth_provider_price_per_mau_usd: "0.035" }).error === "MONTHLY_ACTIVE_USERS_REQUIRED");
ok("missing price", authCostTool.validate({ monthly_active_users: "8000" }).error === "AUTH_PROVIDER_PRICE_PER_MAU_USD_REQUIRED");
ok("blank mau", authCostTool.validate({ monthly_active_users: " ", auth_provider_price_per_mau_usd: "0.035" }).error === "MONTHLY_ACTIVE_USERS_REQUIRED");
ok("mau zero", authCostTool.validate({ ...base, monthly_active_users: 0 }).error === "MONTHLY_ACTIVE_USERS_INVALID (INTEGER >= 1)");
ok("mau negative", authCostTool.validate({ ...base, monthly_active_users: -1 }).error === "MONTHLY_ACTIVE_USERS_INVALID (INTEGER >= 1)");
ok("mau non-integer", authCostTool.validate({ ...base, monthly_active_users: 2.5 }).error === "MONTHLY_ACTIVE_USERS_INVALID (INTEGER >= 1)");
ok("price negative", authCostTool.validate({ ...base, auth_provider_price_per_mau_usd: -0.01 }).error === "AUTH_PROVIDER_PRICE_PER_MAU_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("price NaN", authCostTool.validate({ ...base, auth_provider_price_per_mau_usd: "abc" }).error === "AUTH_PROVIDER_PRICE_PER_MAU_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("logins negative", authCostTool.validate({ ...base, logins_per_mau_month: -1 }).error === "LOGINS_PER_MAU_MONTH_INVALID (NON-NEGATIVE INTEGER)");
ok("logins non-integer", authCostTool.validate({ ...base, logins_per_mau_month: 1.5 }).error === "LOGINS_PER_MAU_MONTH_INVALID (NON-NEGATIVE INTEGER)");
ok("hours negative", authCostTool.validate({ ...base, build_maintain_hours_month: -1 }).error === "BUILD_MAINTAIN_HOURS_MONTH_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly negative", authCostTool.validate({ ...base, engineer_hourly_usd: -5 }).error === "ENGINEER_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", authCostTool.validate(base).ok === true);
ok("price zero passes", authCostTool.validate({ ...base, auth_provider_price_per_mau_usd: 0 }).ok === true);
ok("strings coerced", authCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_active_users === 8000);

// defaults
const defaults = authCostTool.validate({ monthly_active_users: "8000", auth_provider_price_per_mau_usd: "0.035" }).value;
ok("default logins 12", defaults.logins_per_mau_month === 12);
ok("default hours 8", defaults.build_maintain_hours_month === 8);
ok("default hourly 70", defaults.engineer_hourly_usd === 70);

// hand fixture: provider 8000*0.035 = 280; build 8*70 = 560; per login 840/96000 = 0.0088;
// at 10k MAU: (350+560)/120000*1000 = 7.58; 560 is exactly 2x280 -> not rent_auth (keep_renting)
const r = authCost(base);
ok("provider_cost 280", r.provider_cost === 280);
ok("build_cost 560", r.build_cost === 560);
ok("cost_per_login 0.0088", r.cost_per_login === 0.0088);
ok("at_10k_mau 7.58", r.at_10k_mau === 7.58);
ok("fixture verdict keep_renting", r.verdict === "keep_renting");
ok("headline mentions per login", r.headline.includes("0.0088 USD per login"));
ok("money_note auth cost meter", r.money_note.includes("auth cost") && r.money_note.includes("meter"));

// rent_auth branch: build hours dwarf the meter (1400 > 2*50)
const rent = authCost({ ...base, monthly_active_users: 1000, auth_provider_price_per_mau_usd: 0.05, build_maintain_hours_month: 20 });
ok("rent provider_cost 50", rent.provider_cost === 50);
ok("rent build_cost 1400", rent.build_cost === 1400);
ok("rent verdict", rent.verdict === "rent_auth");
ok("rent money_note payroll", rent.money_note.includes("payroll"));

// build_in_house branch: build at or under half the meter at scale (140 <= 500, mau 20000)
const own = authCost({ ...base, monthly_active_users: 20000, auth_provider_price_per_mau_usd: 0.05, build_maintain_hours_month: 2 });
ok("own provider_cost 1000", own.provider_cost === 1000);
ok("own build_cost 140", own.build_cost === 140);
ok("own verdict", own.verdict === "build_in_house");
ok("own headline own the stack", own.headline.includes("own the auth stack"));

// boundary: exactly 0.5x at >=10000 still builds; just under 10000 MAU does not
ok("boundary 0.5x builds", authVerdict({ price_per_mau: 0.05, provider_cost: 1000, build_cost: 500, mau: 10000 }) === "build_in_house");
ok("boundary 0.5x under 10k keeps renting", authVerdict({ price_per_mau: 0.05, provider_cost: 1000, build_cost: 500, mau: 9999 }) === "keep_renting");
ok("boundary exactly 2x keeps renting", authVerdict({ price_per_mau: 0.035, provider_cost: 280, build_cost: 560, mau: 8000 }) === "keep_renting");
ok("zero price never rent_auth", authVerdict({ price_per_mau: 0, provider_cost: 0, build_cost: 560, mau: 8000 }) === "keep_renting");

// zero logins: denominator floor of 1 login
const noLogins = authCost({ ...base, logins_per_mau_month: 0 });
ok("zero logins per login = total cost", noLogins.cost_per_login === 840);
ok("zero logins at_10k floored to 910000", noLogins.at_10k_mau === 910000);

// free provider: provider_cost 0, rent_auth impossible
const free = authCost({ ...base, auth_provider_price_per_mau_usd: 0, build_maintain_hours_month: 20 });
ok("free provider_cost 0", free.provider_cost === 0);
ok("free verdict keep_renting (price 0 can't rent_auth)", free.verdict === "keep_renting" || free.verdict === "build_in_house");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(authCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in authCostTool.outputExample));
ok("outputExample numbers are numbers", ["mau", "provider_cost", "build_cost", "cost_per_login", "at_10k_mau"].every((k) => typeof authCostTool.outputExample[k] === "number"));
const exampleRun = await authCostTool.run(authCostTool.validate(authCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === authCostTool.outputExample[k]));
ok("example run exact money_note", exampleRun.money_note === authCostTool.outputExample.money_note);
ok("example run exact headline", exampleRun.headline === authCostTool.outputExample.headline);
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
