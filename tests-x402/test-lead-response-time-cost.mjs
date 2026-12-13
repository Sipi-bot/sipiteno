// tests-x402/test-lead-response-time-cost.mjs — offline checks for x402-lead-response-time-cost
import { leadResponseTimeCost, speedVerdict, leadResponseTimeCostTool } from "../api/_lib/x402tools/x402-lead-response-time-cost.mjs";

const base = {
  leads_per_month: 300,
  acv_usd: 6000,
  current_response_hours: 18,
  contact_rate_now_pct: 25,
  contact_rate_at_5min_pct: 78,
  automation_cost_usd: 350,
  close_rate_pct: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", leadResponseTimeCostTool.slug === "x402-lead-response-time-cost");
ok("path", leadResponseTimeCostTool.path === "/api/x402/x402-lead-response-time-cost");
ok("method", leadResponseTimeCostTool.method === "GET");
ok("priceAtomic", leadResponseTimeCostTool.priceAtomic === 2000);
ok("priceLabel", leadResponseTimeCostTool.priceLabel === "0.002");
ok("serviceName set", typeof leadResponseTimeCostTool.serviceName === "string" && leadResponseTimeCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(leadResponseTimeCostTool.tags) && leadResponseTimeCostTool.tags.includes("agent-tools"));
ok("description length <= 500", leadResponseTimeCostTool.description.length <= 500);
ok("description has slug", leadResponseTimeCostTool.description.includes("x402-lead-response-time-cost"));
ok("description has verdicts", leadResponseTimeCostTool.description.includes("buy_speed") && leadResponseTimeCostTool.description.includes("cheap_routing") && leadResponseTimeCostTool.description.includes("slow_ok"));
ok("required six", leadResponseTimeCostTool.required.length === 6 && leadResponseTimeCostTool.required.includes("automation_cost_usd") && leadResponseTimeCostTool.required.includes("contact_rate_at_5min_pct"));
ok("exampleQuery all strings", Object.values(leadResponseTimeCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", leadResponseTimeCostTool.required.every((k) => k in leadResponseTimeCostTool.exampleQuery));

// validate errors
ok("missing leads", leadResponseTimeCostTool.validate({}).error === "LEADS_PER_MONTH_REQUIRED");
ok("blank leads", leadResponseTimeCostTool.validate({ leads_per_month: " " }).error === "LEADS_PER_MONTH_REQUIRED");
ok("leads zero", leadResponseTimeCostTool.validate({ ...base, leads_per_month: 0 }).error === "LEADS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("leads negative", leadResponseTimeCostTool.validate({ ...base, leads_per_month: -3 }).error === "LEADS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("leads non-integer", leadResponseTimeCostTool.validate({ ...base, leads_per_month: 2.5 }).error === "LEADS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing acv", leadResponseTimeCostTool.validate({ leads_per_month: 300 }).error === "ACV_USD_REQUIRED");
ok("acv zero", leadResponseTimeCostTool.validate({ ...base, acv_usd: 0 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("acv negative", leadResponseTimeCostTool.validate({ ...base, acv_usd: -10 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("missing hours", leadResponseTimeCostTool.validate({ leads_per_month: 300, acv_usd: 6000 }).error === "CURRENT_RESPONSE_HOURS_REQUIRED");
ok("hours zero", leadResponseTimeCostTool.validate({ ...base, current_response_hours: 0 }).error === "CURRENT_RESPONSE_HOURS_INVALID (POSITIVE NUMBER)");
ok("hours negative", leadResponseTimeCostTool.validate({ ...base, current_response_hours: -1 }).error === "CURRENT_RESPONSE_HOURS_INVALID (POSITIVE NUMBER)");
ok("missing rate now", leadResponseTimeCostTool.validate({ leads_per_month: 300, acv_usd: 6000, current_response_hours: 18 }).error === "CONTACT_RATE_NOW_PCT_REQUIRED");
ok("rate now negative", leadResponseTimeCostTool.validate({ ...base, contact_rate_now_pct: -1 }).error === "CONTACT_RATE_NOW_PCT_INVALID (NUMBER 0..100)");
ok("rate now over 100", leadResponseTimeCostTool.validate({ ...base, contact_rate_now_pct: 150 }).error === "CONTACT_RATE_NOW_PCT_INVALID (NUMBER 0..100)");
ok("missing rate fast", leadResponseTimeCostTool.validate({ leads_per_month: 300, acv_usd: 6000, current_response_hours: 18, contact_rate_now_pct: 25 }).error === "CONTACT_RATE_AT_5MIN_PCT_REQUIRED");
ok("rate fast over 100", leadResponseTimeCostTool.validate({ ...base, contact_rate_at_5min_pct: 101 }).error === "CONTACT_RATE_AT_5MIN_PCT_INVALID (NUMBER 0..100)");
ok("missing automation", leadResponseTimeCostTool.validate({ leads_per_month: 300, acv_usd: 6000, current_response_hours: 18, contact_rate_now_pct: 25, contact_rate_at_5min_pct: 78 }).error === "AUTOMATION_COST_USD_REQUIRED");
ok("automation zero", leadResponseTimeCostTool.validate({ ...base, automation_cost_usd: 0 }).error === "AUTOMATION_COST_USD_INVALID (POSITIVE NUMBER)");
ok("automation negative", leadResponseTimeCostTool.validate({ ...base, automation_cost_usd: -350 }).error === "AUTOMATION_COST_USD_INVALID (POSITIVE NUMBER)");
ok("close rate negative", leadResponseTimeCostTool.validate({ ...base, close_rate_pct: -5 }).error === "CLOSE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("close rate over 100", leadResponseTimeCostTool.validate({ ...base, close_rate_pct: 150 }).error === "CLOSE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", leadResponseTimeCostTool.validate(base).ok === true);
ok("strings coerced", leadResponseTimeCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.leads_per_month === 300);

// defaults
const defaults = leadResponseTimeCostTool.validate({ leads_per_month: "300", acv_usd: "6000", current_response_hours: "18", contact_rate_now_pct: "25", contact_rate_at_5min_pct: "78", automation_cost_usd: "350" }).value;
ok("default close rate 10", defaults.close_rate_pct === 10);

// hand fixture: 300 leads -> 75 now vs 234 at 5min; 159 recovered; 15.9 deals;
// 159*10%*6000 = 95400/mo, 1144800/yr; net 95050; payback 350/95400 = 0.0336% of a month
const r = leadResponseTimeCost(base);
ok("leads_contacted_now 75", r.leads_contacted_now === 75);
ok("leads_contacted_at_5min 234", r.leads_contacted_at_5min === 234);
ok("leads_recovered 159", r.leads_recovered === 159);
ok("deals_recovered 15.9", r.deals_recovered === 15.9);
ok("revenue_delta_monthly 95400", r.revenue_delta_monthly === 95400);
ok("revenue_delta_annual 1144800", r.revenue_delta_annual === 1144800);
ok("automation echoed 350", r.automation_cost_usd === 350);
ok("net_monthly_gain 95050", r.net_monthly_gain === 95050);
ok("payback_months 0", r.payback_months === 0);
ok("payback_days 0.11", r.payback_days === 0.11);
ok("fixture verdict buy_speed", r.verdict === "buy_speed");
ok("headline mentions 95400.00", r.headline.includes("95400.00"));
ok("headline mentions payback days", r.headline.includes("0.11 days"));
ok("money_note fund it now", r.money_note.includes("fund it now"));

// verdict helper boundaries
ok("boundary upside 0 -> slow_ok", speedVerdict(0, 100) === "slow_ok");
ok("boundary upside negative -> slow_ok", speedVerdict(-50, 100) === "slow_ok");
ok("boundary payback == 1 -> buy_speed", speedVerdict(600, 600) === "buy_speed");
ok("boundary payback just over 1 -> cheap_routing", speedVerdict(600, 600.01) === "cheap_routing");
ok("boundary payback == 6 -> cheap_routing", speedVerdict(100, 600) === "cheap_routing");
ok("boundary payback just over 6 -> slow_ok", speedVerdict(100, 600.01) === "slow_ok");

// cheap_routing branch: 100 leads, 90% now vs 95% fast -> 5 recovered, 0.5 deals,
// delta 600/mo vs 1200 automation -> payback 2 months
const cheap = leadResponseTimeCost({ leads_per_month: 100, acv_usd: 1200, current_response_hours: 6, contact_rate_now_pct: 90, contact_rate_at_5min_pct: 95, automation_cost_usd: 1200, close_rate_pct: 10 });
ok("cheap recovered 5", cheap.leads_recovered === 5);
ok("cheap delta 600", cheap.revenue_delta_monthly === 600);
ok("cheap payback_months 2", cheap.payback_months === 2);
ok("cheap payback_days 60.88", cheap.payback_days === 60.88);
ok("cheap net negative", cheap.net_monthly_gain === -600);
ok("cheap verdict cheap_routing", cheap.verdict === "cheap_routing");
ok("cheap money_note quarterly horizon", cheap.money_note.includes("quarterly horizon"));

// slow_ok branch A: recovered pipeline too thin -> payback 10 months
// 100 leads, 50% vs 51% -> 1 recovered, 0.1 deals, delta 10 vs 100 automation
const hurdle = leadResponseTimeCost({ leads_per_month: 100, acv_usd: 100, current_response_hours: 24, contact_rate_now_pct: 50, contact_rate_at_5min_pct: 51, automation_cost_usd: 100, close_rate_pct: 10 });
ok("hurdle recovered 1", hurdle.leads_recovered === 1);
ok("hurdle delta 10", hurdle.revenue_delta_monthly === 10);
ok("hurdle payback_months 10", hurdle.payback_months === 10);
ok("hurdle verdict slow_ok", hurdle.verdict === "slow_ok");
ok("hurdle money_note hurdle rate", hurdle.money_note.includes("hurdle rate"));
ok("hurdle headline mentions months", hurdle.headline.includes("10.00 months"));

// slow_ok branch B: no contact-rate gap at all -> delta 0
const flat = leadResponseTimeCost({ leads_per_month: 200, acv_usd: 5000, current_response_hours: 2, contact_rate_now_pct: 60, contact_rate_at_5min_pct: 60, automation_cost_usd: 400, close_rate_pct: 10 });
ok("flat recovered 0", flat.leads_recovered === 0);
ok("flat delta 0", flat.revenue_delta_monthly === 0);
ok("flat payback_months 0", flat.payback_months === 0);
ok("flat verdict slow_ok", flat.verdict === "slow_ok");
ok("flat money_note bottleneck", flat.money_note.includes("bottleneck"));

// slow_ok branch C: 5-minute rate below current rate -> no upside, never negative verdict
const inverted = leadResponseTimeCost({ leads_per_month: 100, acv_usd: 5000, current_response_hours: 1, contact_rate_now_pct: 80, contact_rate_at_5min_pct: 30, automation_cost_usd: 100, close_rate_pct: 10 });
ok("inverted verdict slow_ok", inverted.verdict === "slow_ok");
ok("inverted delta 0 or negative but no crash", Number.isFinite(inverted.revenue_delta_monthly));
ok("inverted payback 0", inverted.payback_months === 0);

// rounding: 371 leads; 12.5% -> r2(46.375) = 46.38; 40.5% -> r2(150.255) = 150.26;
// recovered 103.88; deals r2(8.3104) = 8.31; delta r2(103.88*0.08*900.55) = 7483.93;
// annual 89807.16; net 7233.43; payback months 0.03; days 1.02
const rounding = leadResponseTimeCost({ leads_per_month: 371, acv_usd: 900.55, current_response_hours: 12.5, contact_rate_now_pct: 12.5, contact_rate_at_5min_pct: 40.5, automation_cost_usd: 250.5, close_rate_pct: 8 });
ok("rounding leads_now 46.38", rounding.leads_contacted_now === 46.38);
ok("rounding leads_fast 150.26", rounding.leads_contacted_at_5min === 150.26);
ok("rounding recovered 103.88", rounding.leads_recovered === 103.88);
ok("rounding deals 8.31", rounding.deals_recovered === 8.31);
ok("rounding delta 7483.93", rounding.revenue_delta_monthly === 7483.93);
ok("rounding annual 89807.16", rounding.revenue_delta_annual === 89807.16);
ok("rounding net 7233.43", rounding.net_monthly_gain === 7233.43);
ok("rounding payback_months 0.03", rounding.payback_months === 0.03);
ok("rounding payback_days 1.02", rounding.payback_days === 1.02);
ok("rounding verdict buy_speed", rounding.verdict === "buy_speed");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await leadResponseTimeCostTool.run(leadResponseTimeCostTool.validate(base).value);
const runB = await leadResponseTimeCostTool.run(leadResponseTimeCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["leads_per_month", "leads_contacted_now", "leads_contacted_at_5min", "leads_recovered", "deals_recovered", "revenue_delta_monthly", "revenue_delta_annual", "automation_cost_usd", "net_monthly_gain", "payback_months", "payback_days"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.revenue_delta_monthly, runA.revenue_delta_annual, runA.net_monthly_gain, runA.automation_cost_usd].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(leadResponseTimeCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in leadResponseTimeCostTool.outputExample));
ok("schema required all present in outputExample", leadResponseTimeCostTool.outputSchema.required.every((k) => k in leadResponseTimeCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof leadResponseTimeCostTool.outputExample[k] === "number"));
const exampleRun = await leadResponseTimeCostTool.run(leadResponseTimeCostTool.validate(leadResponseTimeCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(leadResponseTimeCostTool.outputExample));
ok("example run verdict buy_speed", exampleRun.verdict === "buy_speed");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
