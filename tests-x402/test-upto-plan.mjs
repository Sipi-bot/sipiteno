// tests-x402/test-upto-plan.mjs — offline checks for x402-upto-plan
import { computeUptoPlan, uptoVerdict, uptoPlanTool, normalCdf, erf } from "../api/_lib/x402tools/x402-upto-plan.mjs";

const base = {
  upto_cap_usd: 500,
  expected_units: 100,
  unit_price_usd: 2,
  variance_pct: 20,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", uptoPlanTool.slug === "x402-upto-plan");
ok("path", uptoPlanTool.path === "/api/x402/x402-upto-plan");
ok("method", uptoPlanTool.method === "GET");
ok("priceAtomic", uptoPlanTool.priceAtomic === 2000);
ok("priceLabel", uptoPlanTool.priceLabel === "0.002");
ok("serviceName", uptoPlanTool.serviceName === "Sipiteno Upto Authorization Planner");
ok("tags include agent-tools and x402", uptoPlanTool.tags.includes("agent-tools") && uptoPlanTool.tags.includes("x402"));
ok("description length <= 500", uptoPlanTool.description.length <= 500);
ok("description has slug", uptoPlanTool.description.includes("x402-upto-plan"));
ok("required three", uptoPlanTool.required.length === 3 && ["upto_cap_usd", "expected_units", "unit_price_usd"].every((k) => uptoPlanTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(uptoPlanTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema no null types", JSON.stringify(uptoPlanTool.outputSchema).includes('"type":"null"') === false);

// validate errors
ok("missing cap", uptoPlanTool.validate({}).error === "UPTO_CAP_USD_REQUIRED");
ok("blank cap", uptoPlanTool.validate({ upto_cap_usd: " " }).error === "UPTO_CAP_USD_REQUIRED");
ok("cap zero", uptoPlanTool.validate({ ...base, upto_cap_usd: 0 }).error === "UPTO_CAP_USD_INVALID (POSITIVE NUMBER)");
ok("cap negative", uptoPlanTool.validate({ ...base, upto_cap_usd: -5 }).error === "UPTO_CAP_USD_INVALID (POSITIVE NUMBER)");
ok("missing units", uptoPlanTool.validate({ upto_cap_usd: 500 }).error === "EXPECTED_UNITS_REQUIRED");
ok("units zero", uptoPlanTool.validate({ ...base, expected_units: 0 }).error === "EXPECTED_UNITS_INVALID (POSITIVE NUMBER)");
ok("units negative", uptoPlanTool.validate({ ...base, expected_units: -1 }).error === "EXPECTED_UNITS_INVALID (POSITIVE NUMBER)");
ok("missing price", uptoPlanTool.validate({ upto_cap_usd: 500, expected_units: 100 }).error === "UNIT_PRICE_USD_REQUIRED");
ok("price zero", uptoPlanTool.validate({ ...base, unit_price_usd: 0 }).error === "UNIT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", uptoPlanTool.validate({ ...base, unit_price_usd: -2 }).error === "UNIT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("variance negative", uptoPlanTool.validate({ ...base, variance_pct: -1 }).error === "VARIANCE_PCT_INVALID (0 TO 100)");
ok("variance over 100", uptoPlanTool.validate({ ...base, variance_pct: 101 }).error === "VARIANCE_PCT_INVALID (0 TO 100)");
ok("variance 100 ok", uptoPlanTool.validate({ ...base, variance_pct: 100 }).ok === true);
ok("valid passes", uptoPlanTool.validate(base).ok === true);
ok("strings coerced", uptoPlanTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.upto_cap_usd === 500);

// defaults
const defaults = uptoPlanTool.validate({ upto_cap_usd: "500", expected_units: "100", unit_price_usd: "2" }).value;
ok("default variance 20", defaults.variance_pct === 20);

// normal CDF sanity (erf approximation, ~1.5e-7 max error)
ok("normalCdf(0) ~ 0.5", Math.abs(normalCdf(0) - 0.5) < 1e-6);
ok("normalCdf(1.96) ~ 0.975", Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
ok("erf is odd", Math.abs(erf(1) + erf(-1)) < 1e-12);

// hand fixture: 100 * 2 = 200 spend; sigma = 200*20/100 = 40; z = (500-200)/40 = 7.5
// P(exceed) ~ 3e-14 -> r6 -> 0; cap_min_safe = 200 + 80 = 280 (authorize_ok)
const r = computeUptoPlan(base);
ok("expected_spend 200", r.expected_spend === 200);
ok("sigma 40", r.sigma === 40);
ok("utilization 0.4", r.utilization === 0.4);
ok("z 7.5", r.z === 7.5);
ok("p_exceed 0", r.p_exceed === 0);
ok("cap_min_safe 280", r.cap_min_safe === 280);
ok("fixture verdict authorize_ok", r.verdict === "authorize_ok");
ok("headline mentions 40.0%", r.headline.includes("40.0% utilized"));
ok("money_note upto cap", r.money_note.includes("upto cap") && r.money_note.includes("real money"));

// risky branch: cap 240 -> z = 1 -> P(exceed) = 0.158655 (5%-25%)
const risky = computeUptoPlan({ ...base, upto_cap_usd: 240 });
ok("risky z 1", risky.z === 1);
ok("risky p_exceed 0.158655", risky.p_exceed === 0.158655);
ok("risky verdict", risky.verdict === "risky");
ok("risky money_note", risky.money_note.includes("variance tail"));

// raise_cap branch: cap 220 -> z = 0.5 -> P(exceed) = 0.308538 (>25%)
const raise = computeUptoPlan({ ...base, upto_cap_usd: 220 });
ok("raise z 0.5", raise.z === 0.5);
ok("raise p_exceed 0.308538", raise.p_exceed === 0.308538);
ok("raise verdict", raise.verdict === "raise_cap");
ok("raise action names cap_min_safe", raise.action.includes("cap_min_safe"));

// verdict boundaries
ok("p 0.049999 authorize_ok", uptoVerdict(0.049999) === "authorize_ok");
ok("p 0.05 risky", uptoVerdict(0.05) === "risky");
ok("p 0.249999 risky", uptoVerdict(0.249999) === "risky");
ok("p 0.25 raise_cap", uptoVerdict(0.25) === "raise_cap");

// sigma == 0 sentinel: variance 0 -> z = +/-99
const flatOk = computeUptoPlan({ ...base, variance_pct: 0 });
ok("sigma0 cap>=expected z 99", flatOk.z === 99 && flatOk.p_exceed === 0 && flatOk.verdict === "authorize_ok");
const flatBad = computeUptoPlan({ ...base, upto_cap_usd: 100, variance_pct: 0 });
ok("sigma0 cap<expected z -99", flatBad.z === -99 && flatBad.p_exceed === 1 && flatBad.verdict === "raise_cap");
ok("sentinels are numbers", typeof flatOk.z === "number" && typeof flatBad.p_exceed === "number");

// rounding: 33 * 1.7 = 56.1; sigma = 56.1*15/100 = 8.415; cap_min_safe = 72.93; z = 2.8402
const round = computeUptoPlan({ upto_cap_usd: 80, expected_units: 33, unit_price_usd: 1.7, variance_pct: 15 });
ok("round expected_spend 56.1", round.expected_spend === 56.1);
ok("round sigma 8.415", round.sigma === 8.415);
ok("round utilization 0.7013", round.utilization === 0.7013);
ok("round z 2.8402", round.z === 2.8402);
ok("round cap_min_safe 72.93", round.cap_min_safe === 72.93);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(uptoPlanTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in uptoPlanTool.outputExample));
ok("outputExample numbers are numbers", ["expected_spend", "sigma", "utilization", "z", "p_exceed", "cap_min_safe"].every((k) => typeof uptoPlanTool.outputExample[k] === "number"));
ok("outputExample no nulls", Object.values(uptoPlanTool.outputExample).every((x) => x !== null));
const exampleRun = await uptoPlanTool.run(uptoPlanTool.validate(uptoPlanTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => typeof uptoPlanTool.outputExample[k] === "number").every((k) => exampleRun[k] === uptoPlanTool.outputExample[k]) && ["verdict", "money_note", "headline", "action"].every((k) => exampleRun[k] === uptoPlanTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
