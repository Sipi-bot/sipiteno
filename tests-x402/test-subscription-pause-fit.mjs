// tests-x402/test-subscription-pause-fit.mjs — offline checks for x402-subscription-pause-fit
import { subscriptionPauseFit, pauseFitVerdict, subscriptionPauseFitTool } from "../api/_lib/x402tools/x402-subscription-pause-fit.mjs";

const base = {
  pause_requests_monthly: 200,
  arpu_usd: 15,
  would_have_cancelled_pct: 70,
  avg_pause_months: 2,
  hosting_cost_during_pause_usd: 0.40,
  return_rate_pct: 55,
  pause_button_build_usd: 2000,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", subscriptionPauseFitTool.slug === "x402-subscription-pause-fit");
ok("path", subscriptionPauseFitTool.path === "/api/x402/x402-subscription-pause-fit");
ok("priceAtomic", subscriptionPauseFitTool.priceAtomic === 2000);
ok("priceLabel", subscriptionPauseFitTool.priceLabel === "0.002");
ok("description length <= 500", subscriptionPauseFitTool.description.length <= 500);
ok("description has slug", subscriptionPauseFitTool.description.includes("x402-subscription-pause-fit"));
ok("required pair", subscriptionPauseFitTool.required.length === 2 && subscriptionPauseFitTool.required.includes("pause_requests_monthly") && subscriptionPauseFitTool.required.includes("arpu_usd"));
ok("exampleQuery all strings", Object.values(subscriptionPauseFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("verdicts documented", ["ship_pause", "offer_downgrade", "refuse_pause"].every((v) => subscriptionPauseFitTool.description.includes(v)));

// validate errors
ok("missing requests", subscriptionPauseFitTool.validate({}).error === "PAUSE_REQUESTS_MONTHLY_REQUIRED");
ok("blank requests", subscriptionPauseFitTool.validate({ pause_requests_monthly: " " }).error === "PAUSE_REQUESTS_MONTHLY_REQUIRED");
ok("requests zero", subscriptionPauseFitTool.validate({ ...base, pause_requests_monthly: 0 }).error === "PAUSE_REQUESTS_MONTHLY_INVALID (INTEGER >= 1)");
ok("requests negative", subscriptionPauseFitTool.validate({ ...base, pause_requests_monthly: -10 }).error === "PAUSE_REQUESTS_MONTHLY_INVALID (INTEGER >= 1)");
ok("requests non-integer", subscriptionPauseFitTool.validate({ ...base, pause_requests_monthly: 2.5 }).error === "PAUSE_REQUESTS_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing arpu", subscriptionPauseFitTool.validate({ pause_requests_monthly: 200 }).error === "ARPU_USD_REQUIRED");
ok("arpu zero", subscriptionPauseFitTool.validate({ ...base, arpu_usd: 0 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("arpu negative", subscriptionPauseFitTool.validate({ ...base, arpu_usd: -15 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("whc negative", subscriptionPauseFitTool.validate({ ...base, would_have_cancelled_pct: -1 }).error === "WOULD_HAVE_CANCELLED_PCT_INVALID (NUMBER 0..100)");
ok("whc over 100", subscriptionPauseFitTool.validate({ ...base, would_have_cancelled_pct: 120 }).error === "WOULD_HAVE_CANCELLED_PCT_INVALID (NUMBER 0..100)");
ok("pause months negative", subscriptionPauseFitTool.validate({ ...base, avg_pause_months: -2 }).error === "AVG_PAUSE_MONTHS_INVALID (NUMBER 0..12)");
ok("pause months over 12", subscriptionPauseFitTool.validate({ ...base, avg_pause_months: 13 }).error === "AVG_PAUSE_MONTHS_INVALID (NUMBER 0..12)");
ok("hosting negative", subscriptionPauseFitTool.validate({ ...base, hosting_cost_during_pause_usd: -0.4 }).error === "HOSTING_COST_DURING_PAUSE_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("return negative", subscriptionPauseFitTool.validate({ ...base, return_rate_pct: -5 }).error === "RETURN_RATE_PCT_INVALID (NUMBER 0..100)");
ok("return over 100", subscriptionPauseFitTool.validate({ ...base, return_rate_pct: 150 }).error === "RETURN_RATE_PCT_INVALID (NUMBER 0..100)");
ok("build negative", subscriptionPauseFitTool.validate({ ...base, pause_button_build_usd: -2000 }).error === "PAUSE_BUTTON_BUILD_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", subscriptionPauseFitTool.validate(base).ok === true);
ok("strings coerced", subscriptionPauseFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.pause_requests_monthly === 200);

// defaults
const defaults = subscriptionPauseFitTool.validate({ pause_requests_monthly: "50", arpu_usd: "10" }).value;
ok("default whc 70", defaults.would_have_cancelled_pct === 70);
ok("default pause months 3", defaults.avg_pause_months === 3);
ok("default hosting 0.5", defaults.hosting_cost_during_pause_usd === 0.5);
ok("default return 55", defaults.return_rate_pct === 55);
ok("default build 2000", defaults.pause_button_build_usd === 2000);

// hand fixture: 200 requests * 70% = 140 paused; rev 140*55%*15*(12-2) = 11550;
// hosting 140*2*0.40 = 112; net 11550-112-2000 = 9438;
// monthly 11438/12 = 953.17; payback 2000/953.17 = 2.1 (ship_pause)
const r = subscriptionPauseFit(base);
ok("paused_customers 140", r.paused_customers === 140);
ok("revenue_saved 11550", r.revenue_saved_usd === 11550);
ok("hosting_cost 112", r.hosting_cost_usd === 112);
ok("net_save 9438", r.net_save_usd === 9438);
ok("payback 2.1", r.payback_months === 2.1);
ok("fixture verdict ship_pause", r.verdict === "ship_pause");
ok("headline mentions 11550", r.headline.includes("11550.00"));
ok("headline mentions payback", r.headline.includes("payback 2.1 months"));
ok("money_note hosting", r.money_note.includes("hosting"));

// would_have_cancelled_pct is the honest-save gate: 0% means nothing is saved
const noTrueCancels = subscriptionPauseFit({ ...base, would_have_cancelled_pct: 0 });
ok("no-true-cancels paused 0", noTrueCancels.paused_customers === 0);
ok("no-true-cancels revenue 0", noTrueCancels.revenue_saved_usd === 0);
ok("no-true-cancels net -build", noTrueCancels.net_save_usd === -2000);
ok("no-true-cancels refuse", noTrueCancels.verdict === "refuse_pause");
ok("no-true-cancels money_note saves nothing", noTrueCancels.money_note.includes("saves nothing"));

// return_rate 0: hosted but nobody comes back -> refuse, payback floored at 12
const noReturn = subscriptionPauseFit({ pause_requests_monthly: 50, arpu_usd: 10, would_have_cancelled_pct: 80, avg_pause_months: 3, hosting_cost_during_pause_usd: 0.5, return_rate_pct: 0, pause_button_build_usd: 100 });
ok("no-return paused 40", noReturn.paused_customers === 40);
ok("no-return revenue 0", noReturn.revenue_saved_usd === 0);
ok("no-return hosting 60", noReturn.hosting_cost_usd === 60);
ok("no-return net -160", noReturn.net_save_usd === -160);
ok("no-return payback 12", noReturn.payback_months === 12);
ok("no-return refuse", noReturn.verdict === "refuse_pause");

// offer_downgrade branch: net positive but payback over 3 months
// 60*70% = 42 paused; rev 42*45%*15*9 = 2551.5; hosting 42*3*0.5 = 63; net 488.5;
// monthly 2488.5/12 = 207.375; payback 2000/207.375 = 9.64
const downgrade = subscriptionPauseFit({ pause_requests_monthly: 60, arpu_usd: 15, would_have_cancelled_pct: 70, avg_pause_months: 3, hosting_cost_during_pause_usd: 0.5, return_rate_pct: 45, pause_button_build_usd: 2000 });
ok("downgrade paused 42", downgrade.paused_customers === 42);
ok("downgrade revenue 2551.5", downgrade.revenue_saved_usd === 2551.5);
ok("downgrade hosting 63", downgrade.hosting_cost_usd === 63);
ok("downgrade net 488.5", downgrade.net_save_usd === 488.5);
ok("downgrade payback 9.64", downgrade.payback_months === 9.64);
ok("downgrade verdict", downgrade.verdict === "offer_downgrade");
ok("downgrade money_note plan-switch", downgrade.money_note.includes("plan-switch"));

// refuse branch: hosting eats the save
// 100*100% = 100 paused; rev 100*10%*15*6 = 900; hosting 100*6*2 = 1200; net -1300
const refuse = subscriptionPauseFit({ pause_requests_monthly: 100, arpu_usd: 15, would_have_cancelled_pct: 100, avg_pause_months: 6, hosting_cost_during_pause_usd: 2, return_rate_pct: 10, pause_button_build_usd: 1000 });
ok("refuse paused 100", refuse.paused_customers === 100);
ok("refuse revenue 900", refuse.revenue_saved_usd === 900);
ok("refuse hosting 1200", refuse.hosting_cost_usd === 1200);
ok("refuse net -1300", refuse.net_save_usd === -1300);
ok("refuse payback 12", refuse.payback_months === 12);
ok("refuse verdict", refuse.verdict === "refuse_pause");
ok("refuse money_note subsidized churn", refuse.money_note.includes("subsidized churn"));

// verdict helper boundaries
ok("boundary ship", pauseFitVerdict(9438, 2.1) === "ship_pause");
ok("boundary payback == 3 -> ship", pauseFitVerdict(100, 3) === "ship_pause");
ok("boundary payback 3.01 -> downgrade", pauseFitVerdict(100, 3.01) === "offer_downgrade");
ok("boundary net 0 -> refuse", pauseFitVerdict(0, 5) === "refuse_pause");
ok("boundary net negative -> refuse", pauseFitVerdict(-1, 5) === "refuse_pause");

// rounding: 137*63% = 86.31 paused; rev 86.31*37%*12.37*8 = 3160.22;
// hosting 86.31*4*0.83 = 286.75; net 2123.47; monthly 2873.47/12 = 239.46; payback 3.13
const rounding = subscriptionPauseFit({ pause_requests_monthly: 137, arpu_usd: 12.37, would_have_cancelled_pct: 63, avg_pause_months: 4, hosting_cost_during_pause_usd: 0.83, return_rate_pct: 37, pause_button_build_usd: 750 });
ok("rounding paused r4", rounding.paused_customers === 86.31);
ok("rounding revenue r2", rounding.revenue_saved_usd === 3160.26);
ok("rounding hosting r2", rounding.hosting_cost_usd === 286.55);
ok("rounding net r2", rounding.net_save_usd === 2123.71);
ok("rounding payback r2", rounding.payback_months === 3.13);
ok("rounding verdict downgrade (payback just over 3)", rounding.verdict === "offer_downgrade");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(subscriptionPauseFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in subscriptionPauseFitTool.outputExample));
ok("outputExample numbers are numbers", ["paused_customers", "revenue_saved_usd", "hosting_cost_usd", "net_save_usd", "payback_months"].every((k) => typeof subscriptionPauseFitTool.outputExample[k] === "number"));
const exampleRun = await subscriptionPauseFitTool.run(subscriptionPauseFitTool.validate(subscriptionPauseFitTool.exampleQuery).value);
ok("example run matches outputExample", ["paused_customers", "revenue_saved_usd", "hosting_cost_usd", "net_save_usd", "payback_months", "verdict"].every((k) => exampleRun[k] === subscriptionPauseFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("run is deterministic", JSON.stringify(exampleRun) === JSON.stringify(await subscriptionPauseFitTool.run(subscriptionPauseFitTool.validate(subscriptionPauseFitTool.exampleQuery).value)));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
