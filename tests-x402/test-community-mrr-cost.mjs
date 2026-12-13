// tests-x402/test-community-mrr-cost.mjs — offline checks for x402-community-mrr-cost
import { communityMrrCost, communityVerdict, communityMrrCostTool } from "../api/_lib/x402tools/x402-community-mrr-cost.mjs";

const base = {
  members_target: 300,
  price_usd_monthly: 15,
  join_rate_pct_monthly: 5,
  churn_pct_monthly: 4,
  content_hours_monthly: 40,
  hourly_wage_usd: 50,
  platform_cost_monthly_usd: 99,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", communityMrrCostTool.slug === "x402-community-mrr-cost");
ok("path", communityMrrCostTool.path === "/api/x402/x402-community-mrr-cost");
ok("method", communityMrrCostTool.method === "GET");
ok("priceAtomic", communityMrrCostTool.priceAtomic === 2000);
ok("priceLabel", communityMrrCostTool.priceLabel === "0.002");
ok("serviceName", communityMrrCostTool.serviceName === "Sipiteno Community MRR Cost");
ok("description length <= 500", communityMrrCostTool.description.length <= 500);
ok("description has slug", communityMrrCostTool.description.includes("x402-community-mrr-cost"));
ok("description has all three verdicts", ["launch_community", "free_funnel", "skip_community"].every((v) => communityMrrCostTool.description.includes(v)));
ok("required quartet", communityMrrCostTool.required.length === 4 && ["members_target", "price_usd_monthly", "join_rate_pct_monthly", "churn_pct_monthly"].every((k) => communityMrrCostTool.required.includes(k)));
ok("params cover all 7 inputs", ["members_target", "price_usd_monthly", "join_rate_pct_monthly", "content_hours_monthly", "hourly_wage_usd", "platform_cost_monthly_usd", "churn_pct_monthly"].every((k) => k in communityMrrCostTool.params));
ok("exampleQuery all strings", Object.values(communityMrrCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("tags include microsaas-analog", communityMrrCostTool.tags.includes("microsaas-analog"));

// validate errors
ok("missing members", communityMrrCostTool.validate({}).error === "MEMBERS_TARGET_REQUIRED");
ok("blank members", communityMrrCostTool.validate({ members_target: " " }).error === "MEMBERS_TARGET_REQUIRED");
ok("members zero", communityMrrCostTool.validate({ ...base, members_target: 0 }).error === "MEMBERS_TARGET_INVALID (INTEGER >= 1)");
ok("members negative", communityMrrCostTool.validate({ ...base, members_target: -3 }).error === "MEMBERS_TARGET_INVALID (INTEGER >= 1)");
ok("members non-integer", communityMrrCostTool.validate({ ...base, members_target: 10.5 }).error === "MEMBERS_TARGET_INVALID (INTEGER >= 1)");
ok("missing price", communityMrrCostTool.validate({ members_target: 300 }).error === "PRICE_USD_MONTHLY_REQUIRED");
ok("price zero", communityMrrCostTool.validate({ ...base, price_usd_monthly: 0 }).error === "PRICE_USD_MONTHLY_INVALID (POSITIVE NUMBER)");
ok("price negative", communityMrrCostTool.validate({ ...base, price_usd_monthly: -15 }).error === "PRICE_USD_MONTHLY_INVALID (POSITIVE NUMBER)");
ok("missing join", communityMrrCostTool.validate({ members_target: 300, price_usd_monthly: 15 }).error === "JOIN_RATE_PCT_MONTHLY_REQUIRED");
ok("join zero", communityMrrCostTool.validate({ ...base, join_rate_pct_monthly: 0 }).error === "JOIN_RATE_PCT_MONTHLY_INVALID (NUMBER > 0 AND <= 100)");
ok("join negative", communityMrrCostTool.validate({ ...base, join_rate_pct_monthly: -1 }).error === "JOIN_RATE_PCT_MONTHLY_INVALID (NUMBER > 0 AND <= 100)");
ok("join over 100", communityMrrCostTool.validate({ ...base, join_rate_pct_monthly: 120 }).error === "JOIN_RATE_PCT_MONTHLY_INVALID (NUMBER > 0 AND <= 100)");
ok("missing churn", communityMrrCostTool.validate({ members_target: 300, price_usd_monthly: 15, join_rate_pct_monthly: 5 }).error === "CHURN_PCT_MONTHLY_REQUIRED");
ok("churn negative", communityMrrCostTool.validate({ ...base, churn_pct_monthly: -4 }).error === "CHURN_PCT_MONTHLY_INVALID (NUMBER 0..100)");
ok("churn over 100", communityMrrCostTool.validate({ ...base, churn_pct_monthly: 101 }).error === "CHURN_PCT_MONTHLY_INVALID (NUMBER 0..100)");
ok("hours negative", communityMrrCostTool.validate({ ...base, content_hours_monthly: -1 }).error === "CONTENT_HOURS_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("wage negative", communityMrrCostTool.validate({ ...base, hourly_wage_usd: -5 }).error === "HOURLY_WAGE_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("platform negative", communityMrrCostTool.validate({ ...base, platform_cost_monthly_usd: -9 }).error === "PLATFORM_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", communityMrrCostTool.validate(base).ok === true);
ok("strings coerced", communityMrrCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.members_target === 300);

// defaults
const defaults = communityMrrCostTool.validate({ members_target: "100", price_usd_monthly: "10", join_rate_pct_monthly: "5", churn_pct_monthly: "4" }).value;
ok("default hours 40", defaults.content_hours_monthly === 40);
ok("default wage 50", defaults.hourly_wage_usd === 50);
ok("default platform 99", defaults.platform_cost_monthly_usd === 99);
ok("blank optional treated as default", communityMrrCostTool.validate({ ...base, content_hours_monthly: "", hourly_wage_usd: "", platform_cost_monthly_usd: "" }).value.platform_cost_monthly_usd === 99);

// hand fixture: 300*15 = 4500 mrr; 40*50 = 2000 content; +99 platform = 2099 cost;
// churned 300*4% = 12; refill audience 12/5% = 240; net 2401; buffer 1049.5;
// margin r4(4500/2099) = 2.1439; join 5 > churn 4 -> launch_community
const r = communityMrrCost(base);
ok("steady_state_mrr 4500", r.steady_state_mrr === 4500);
ok("monthly_content_cost 2000", r.monthly_content_cost === 2000);
ok("platform_cost 99", r.platform_cost === 99);
ok("total_monthly_cost 2099", r.total_monthly_cost === 2099);
ok("monthly_churned_members 12", r.monthly_churned_members === 12);
ok("required_new_members_monthly 12", r.required_new_members_monthly === 12);
ok("required_free_audience 240", r.required_free_audience === 240);
ok("cost_per_member 7", r.cost_per_member === 7);
ok("net_usd 2401", r.net_usd === 2401);
ok("buffer_usd 1049.5", r.buffer_usd === 1049.5);
ok("margin_ratio 2.1439", r.margin_ratio === 2.1439);
ok("fixture verdict launch_community", r.verdict === "launch_community");
ok("headline mentions 4500.00", r.headline.includes("4500.00"));
ok("headline mentions refill 240", r.headline.includes("240"));
ok("money_note mentions buffer", r.money_note.includes("50% cash buffer"));

// verdict helper boundaries
ok("boundary join == churn -> skip", communityVerdict(5, 5, 9999, 100) === "skip_community");
ok("boundary join < churn -> skip", communityVerdict(3, 7, 9999, 100) === "skip_community");
ok("boundary net == buffer -> launch", communityVerdict(6, 5, 500, 500) === "launch_community");
ok("boundary net just under buffer -> free_funnel", communityVerdict(6, 5, 499.99, 500) === "free_funnel");
ok("net negative join > churn -> free_funnel", communityVerdict(6, 5, -1000, 500) === "free_funnel");
ok("net big join > churn -> launch", communityVerdict(6, 5, 1000, 500) === "launch_community");

// free_funnel (losing money): 100 members at 10 = 1000 mrr vs 2099 cost, join 6 > churn 2
const losing = communityMrrCost({ members_target: 100, price_usd_monthly: 10, join_rate_pct_monthly: 6, churn_pct_monthly: 2, content_hours_monthly: 40, hourly_wage_usd: 50, platform_cost_monthly_usd: 99 });
ok("losing net -1099", losing.net_usd === -1099);
ok("losing verdict free_funnel", losing.verdict === "free_funnel");
ok("losing money_note upsell", losing.money_note.includes("feed product MRR through the upsell"));
ok("losing action paywall on product", losing.action.includes("paywall on the product"));
ok("losing headline under buffer", losing.headline.includes("under the 50% buffer"));

// free_funnel (thin profit): 120 members at 10 = 1200 mrr vs 899 cost; net 301 under buffer 449.5
const thin = communityMrrCost({ members_target: 120, price_usd_monthly: 10, join_rate_pct_monthly: 5, churn_pct_monthly: 3, content_hours_monthly: 20, hourly_wage_usd: 40, platform_cost_monthly_usd: 99 });
ok("thin mrr 1200", thin.steady_state_mrr === 1200);
ok("thin total 899", thin.total_monthly_cost === 899);
ok("thin net 301", thin.net_usd === 301);
ok("thin churned 3.6", thin.monthly_churned_members === 3.6);
ok("thin audience 72", thin.required_free_audience === 72);
ok("thin verdict free_funnel", thin.verdict === "free_funnel");
ok("thin money_note under 50% buffer", thin.money_note.includes("under the 50% buffer"));
ok("thin action raise price or cut hours", thin.action.includes("raise price or cut content hours"));

// skip: join 2 never refills churn 5 even though net is positive
const skip = communityMrrCost({ ...base, join_rate_pct_monthly: 2, churn_pct_monthly: 5 });
ok("skip verdict despite positive net", skip.verdict === "skip_community");
ok("skip net still 2401", skip.net_usd === 2401);
ok("skip money_note draining bucket", skip.money_note.includes("draining bucket"));
ok("skip action churn under join", skip.action.includes("churn under the join rate"));

// churn 0 edge: nothing to refill
const noChurn = communityMrrCost({ members_target: 100, price_usd_monthly: 10, join_rate_pct_monthly: 3, churn_pct_monthly: 0, content_hours_monthly: 40, hourly_wage_usd: 50, platform_cost_monthly_usd: 99 });
ok("no churn churned 0", noChurn.monthly_churned_members === 0);
ok("no churn audience 0", noChurn.required_free_audience === 0);
ok("no churn verdict free_funnel", noChurn.verdict === "free_funnel");

// zero cost edge: free platform, unpaid content -> margin_ratio 0, auto launch
const zeroCost = communityMrrCost({ members_target: 50, price_usd_monthly: 10, join_rate_pct_monthly: 5, churn_pct_monthly: 2, content_hours_monthly: 0, hourly_wage_usd: 0, platform_cost_monthly_usd: 0 });
ok("zero cost total 0", zeroCost.total_monthly_cost === 0);
ok("zero cost net = mrr", zeroCost.net_usd === 500);
ok("zero cost margin_ratio 0", zeroCost.margin_ratio === 0);
ok("zero cost buffer 0 -> launch", zeroCost.verdict === "launch_community");
ok("zero cost per member 0", zeroCost.cost_per_member === 0);

// rounding, launch branch: 250*12.49 = 3122.5; 30*45 = 1350 + 89 = 1439; churned 7.5; audience 125;
// cost/member r2(1439/250) = 5.76; net 1683.5; buffer 719.5; margin r4(3122.5/1439) = 2.1699
const launchRounding = communityMrrCost({ members_target: 250, price_usd_monthly: 12.49, join_rate_pct_monthly: 6, churn_pct_monthly: 3, content_hours_monthly: 30, hourly_wage_usd: 45, platform_cost_monthly_usd: 89 });
ok("rounding launch mrr 3122.5", launchRounding.steady_state_mrr === 3122.5);
ok("rounding launch total 1439", launchRounding.total_monthly_cost === 1439);
ok("rounding launch churned 7.5", launchRounding.monthly_churned_members === 7.5);
ok("rounding launch audience 125", launchRounding.required_free_audience === 125);
ok("rounding launch cost_per_member 5.76", launchRounding.cost_per_member === 5.76);
ok("rounding launch net 1683.5", launchRounding.net_usd === 1683.5);
ok("rounding launch margin 2.1699", launchRounding.margin_ratio === 2.1699);
ok("rounding launch verdict", launchRounding.verdict === "launch_community");

// rounding, skip branch: 137*9.99 = 1368.63; 23.5*21.7 = 509.95 + 87.3 = 597.25; churned 6.165;
// audience r2(6.165/3.7*100) = 166.62; cost/member 4.36; net 771.38; join 3.7 < churn 4.5
const skipRounding = communityMrrCost({ members_target: 137, price_usd_monthly: 9.99, join_rate_pct_monthly: 3.7, churn_pct_monthly: 4.5, content_hours_monthly: 23.5, hourly_wage_usd: 21.7, platform_cost_monthly_usd: 87.3 });
ok("rounding skip mrr 1368.63", skipRounding.steady_state_mrr === 1368.63);
ok("rounding skip content 509.95", skipRounding.monthly_content_cost === 509.95);
ok("rounding skip total 597.25", skipRounding.total_monthly_cost === 597.25);
ok("rounding skip churned 6.165", skipRounding.monthly_churned_members === 6.165);
ok("rounding skip audience 166.62", skipRounding.required_free_audience === 166.62);
ok("rounding skip cost_per_member 4.36", skipRounding.cost_per_member === 4.36);
ok("rounding skip net 771.38", skipRounding.net_usd === 771.38);
ok("rounding skip verdict", skipRounding.verdict === "skip_community");

// determinism: same input, same output; tool.run matches pure fn
ok("deterministic pure fn", JSON.stringify(communityMrrCost(base)) === JSON.stringify(communityMrrCost(base)));
const viaTool = await communityMrrCostTool.run(communityMrrCostTool.validate(base).value);
ok("tool.run matches pure fn", JSON.stringify(viaTool) === JSON.stringify(communityMrrCost(base)));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(communityMrrCostTool.outputSchema.properties);
const exampleKeys = Object.keys(communityMrrCostTool.outputExample);
ok("outputExample keys match schema", schemaKeys.every((k) => k in communityMrrCostTool.outputExample));
ok("schema keys match outputExample (exact, both ways)", exampleKeys.length === schemaKeys.length && exampleKeys.every((k) => schemaKeys.includes(k)));
ok("outputExample numbers are numbers", ["steady_state_mrr", "monthly_content_cost", "platform_cost", "total_monthly_cost", "monthly_churned_members", "required_new_members_monthly", "required_free_audience", "cost_per_member", "net_usd", "buffer_usd", "margin_ratio"].every((k) => typeof communityMrrCostTool.outputExample[k] === "number"));
ok("outputExample verdict is string", typeof communityMrrCostTool.outputExample.verdict === "string");
const exampleRun = await communityMrrCostTool.run(communityMrrCostTool.validate(communityMrrCostTool.exampleQuery).value);
ok("example run matches outputExample on every key", schemaKeys.every((k) => exampleRun[k] === communityMrrCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("headline prefixes verdict", exampleRun.headline.startsWith(exampleRun.verdict + ":"));
ok("money_note prefixed", exampleRun.money_note.startsWith("community mrr cost:"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
