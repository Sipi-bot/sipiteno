// tests-x402/test-x402-regional-rail-fit.mjs
import { regionalRailFitTool as t } from "../api/_lib/x402tools/x402-regional-rail-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-regional-rail-fit");
ok("path", t.path === "/api/x402/x402-regional-rail-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("6 rails", r.rails.length === 6);
ok("best kr_kakao_muse", r.best_rail === "kr_kakao_muse");
ok("best effective 0.2", r.best_effective_payback_months === 0.2);
ok("counts 3/1/1", r.adopt_now_count === 3 && r.pilot_prep_count === 1 && r.watch_count === 1);
ok("headline has best rail", r.headline.includes("kr_kakao_muse") && r.headline.includes("0.2 mo"));
ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// muse fee math: 5000 * 2.5% = 125, net 4875, payback 800/4875 = 0.16 -> 0.2
const muse = r.rails.find((x) => x.rail === "kr_kakao_muse");
ok("muse fee 125", muse.fee_usd_month === 125);
ok("muse net 4875", muse.net_usd_month === 4875);
ok("muse payback 0.2", muse.payback_months === 0.2);
ok("muse adopt_now", muse.verdict === "adopt_now");

// jp delay pushes effective payback past horizon: 0.2 + 3 = 3.2 still within 6
const jp = r.rails.find((x) => x.rail === "jp_mufg_kya");
ok("jp effective 3.2 adopt", jp.effective_payback_months === 3.2 && jp.verdict === "adopt_now");

// th delay: 0.2 + 6 = 6.2 > 6 -> pilot_prep
const th = r.rails.find((x) => x.rail === "th_promptpay_a2a");
ok("th pilot_prep", th.effective_payback_months === 6.2 && th.verdict === "pilot_prep");

// eu delay: 0.2 + 12 = 12.2 > 12 -> watch
const eu = r.rails.find((x) => x.rail === "eu_banks_eba");
ok("eu watch", eu.effective_payback_months === 12.2 && eu.verdict === "watch");

// baseline stablecoin: zero cost, zero fee, excluded from counts and best pick
const base = r.rails.find((x) => x.rail === "global_x402_stablecoin");
ok("baseline fee 0 net full", base.fee_usd_month === 0 && base.net_usd_month === 5000);
ok("baseline not best", r.best_rail !== "global_x402_stablecoin");

// short horizon: 1-month floor lets only zero-delay rails stay adopt_now
const tight = t.run(t.validate({ region_revenue_usd_month: 5000, integration_cost_usd: 800, rail_fee_pct: 2.5, launch_horizon_months: 0 }).value);
ok("tight counts 2/0/3", tight.adopt_now_count === 2 && tight.pilot_prep_count === 0 && tight.watch_count === 3);
ok("tight best muse", tight.best_rail === "kr_kakao_muse");

// brutal economics: regional rails all watch, best falls back to baseline bar
const brutal = t.run(t.validate({ region_revenue_usd_month: 10, integration_cost_usd: 900000, rail_fee_pct: 25, launch_horizon_months: 6 }).value);
ok("brutal all watch", brutal.rails.filter((x) => x.verdict === "watch").length === 5);
ok("brutal best baseline", brutal.best_rail === "global_x402_stablecoin");

// skinny: nothing adoptable, baseline becomes the recommended bar
const skinny = t.run(t.validate({ region_revenue_usd_month: 100, integration_cost_usd: 5000, rail_fee_pct: 20, launch_horizon_months: 2 }).value);
ok("skinny no adopt", skinny.adopt_now_count === 0);
ok("skinny best baseline", skinny.best_rail === "global_x402_stablecoin");

// validate errors
ok("missing", t.validate({}).ok === false);
ok("int check", t.validate({ ...t.exampleQuery, launch_horizon_months: 1.5 }).error === "bad_launch_horizon_months");
ok("fee >25", t.validate({ ...t.exampleQuery, rail_fee_pct: 30 }).ok === false);
ok("revenue min", t.validate({ ...t.exampleQuery, region_revenue_usd_month: 0 }).ok === false);
ok("horizon max", t.validate({ ...t.exampleQuery, launch_horizon_months: 25 }).ok === false);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
