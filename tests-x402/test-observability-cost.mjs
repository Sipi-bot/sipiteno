// tests-x402/test-observability-cost.mjs — offline checks for x402-observability-cost
import { observabilityCost, observabilityCostTool } from "../api/_lib/x402tools/x402-observability-cost.mjs";

const base = {
  hosts: 40,
  host_plan_cost_usd: 15,
  log_gb: 320,
  log_price_per_gb_usd: 0.10,
  custom_metrics_count: 65000,
  idle_hosts_pct: 25,
  metric_price_per_100_usd: 0.45,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", observabilityCostTool.slug === "x402-observability-cost");
ok("path", observabilityCostTool.path === "/api/x402/x402-observability-cost");
ok("method", observabilityCostTool.method === "GET");
ok("priceAtomic", observabilityCostTool.priceAtomic === 2000);
ok("priceLabel", observabilityCostTool.priceLabel === "0.002");
ok("serviceName set", typeof observabilityCostTool.serviceName === "string" && observabilityCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(observabilityCostTool.tags) && observabilityCostTool.tags.includes("agent-tools"));
ok("description length <= 500", observabilityCostTool.description.length <= 500);
ok("description has slug", observabilityCostTool.description.includes("x402-observability-cost"));
ok("description has verdicts", observabilityCostTool.description.includes("trim_cardinality") && observabilityCostTool.description.includes("negotiate_plan") && observabilityCostTool.description.includes("bill_healthy"));
ok("description has required params", ["hosts", "host_plan_cost_usd", "log_gb", "log_price_per_gb_usd"].every((k) => observabilityCostTool.description.includes(k)));
ok("required four", observabilityCostTool.required.length === 4 && observabilityCostTool.required.includes("hosts") && observabilityCostTool.required.includes("log_price_per_gb_usd"));
ok("exampleQuery all strings", Object.values(observabilityCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", observabilityCostTool.required.every((k) => k in observabilityCostTool.exampleQuery));

// validate errors
ok("missing hosts", observabilityCostTool.validate({}).error === "HOSTS_INVALID (integer >= 1)");
ok("hosts zero", observabilityCostTool.validate({ ...base, hosts: 0 }).error === "HOSTS_INVALID (integer >= 1)");
ok("hosts negative", observabilityCostTool.validate({ ...base, hosts: -3 }).error === "HOSTS_INVALID (integer >= 1)");
ok("hosts non-integer", observabilityCostTool.validate({ ...base, hosts: 2.5 }).error === "HOSTS_INVALID (integer >= 1)");
ok("missing plan cost", observabilityCostTool.validate({ hosts: 40 }).error === "HOST_PLAN_COST_USD_INVALID (positive number)");
ok("plan cost zero", observabilityCostTool.validate({ ...base, host_plan_cost_usd: 0 }).error === "HOST_PLAN_COST_USD_INVALID (positive number)");
ok("plan cost negative", observabilityCostTool.validate({ ...base, host_plan_cost_usd: -10 }).error === "HOST_PLAN_COST_USD_INVALID (positive number)");
ok("missing log_gb", observabilityCostTool.validate({ hosts: 40, host_plan_cost_usd: 15 }).error === "LOG_GB_INVALID (number >= 0)");
ok("log_gb negative", observabilityCostTool.validate({ ...base, log_gb: -1 }).error === "LOG_GB_INVALID (number >= 0)");
ok("missing log price", observabilityCostTool.validate({ hosts: 40, host_plan_cost_usd: 15, log_gb: 320 }).error === "LOG_PRICE_PER_GB_USD_INVALID (positive number)");
ok("log price zero", observabilityCostTool.validate({ ...base, log_price_per_gb_usd: 0 }).error === "LOG_PRICE_PER_GB_USD_INVALID (positive number)");
ok("log price negative", observabilityCostTool.validate({ ...base, log_price_per_gb_usd: -0.1 }).error === "LOG_PRICE_PER_GB_USD_INVALID (positive number)");
ok("metrics non-integer", observabilityCostTool.validate({ ...base, custom_metrics_count: 12.5 }).error === "CUSTOM_METRICS_COUNT_INVALID (integer >= 0)");
ok("metrics negative", observabilityCostTool.validate({ ...base, custom_metrics_count: -5 }).error === "CUSTOM_METRICS_COUNT_INVALID (integer >= 0)");
ok("metric price zero", observabilityCostTool.validate({ ...base, metric_price_per_100_usd: 0 }).error === "METRIC_PRICE_PER_100_USD_INVALID (positive number)");
ok("metric price negative", observabilityCostTool.validate({ ...base, metric_price_per_100_usd: -1 }).error === "METRIC_PRICE_PER_100_USD_INVALID (positive number)");
ok("idle pct negative", observabilityCostTool.validate({ ...base, idle_hosts_pct: -1 }).error === "IDLE_HOSTS_PCT_INVALID (number 0-90)");
ok("idle pct over 90", observabilityCostTool.validate({ ...base, idle_hosts_pct: 91 }).error === "IDLE_HOSTS_PCT_INVALID (number 0-90)");
ok("valid passes", observabilityCostTool.validate(base).ok === true);
ok("strings coerced", observabilityCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.hosts === 40);

// defaults
const defaults = observabilityCostTool.validate({ hosts: "40", host_plan_cost_usd: "15", log_gb: "320", log_price_per_gb_usd: "0.10" }).value;
ok("default metrics 0", defaults.custom_metrics_count === 0);
ok("default metric price 0.45", defaults.metric_price_per_100_usd === 0.45);
ok("default idle pct 0", defaults.idle_hosts_pct === 0);

// hand fixture (exampleQuery values): hosts 40*15 = 600; logs 320*0.10 = 32;
// metrics 65000/100*0.45 = 292.50; total 924.50; idle 600*25% = 150;
// flags: 65000>50000 yes, 320>500 no -> 1; 924.50 > 500, not > 2000 -> negotiate_plan
const r = observabilityCost(base);
ok("hosts_cost 600", r.hosts_cost_usd === 600);
ok("logs_cost 32", r.logs_cost_usd === 32);
ok("metrics_cost 292.5", r.metrics_cost_usd === 292.5);
ok("total 924.5", r.total_monthly_usd === 924.5);
ok("idle_waste 150", r.idle_waste_usd === 150);
ok("flags 1", r.cardinality_flags === 1);
ok("fixture verdict negotiate_plan", r.verdict === "negotiate_plan");
ok("headline mentions 924.50", r.headline.includes("924.50"));
ok("headline mentions hosts", r.headline.includes("40 hosts"));
ok("money_note list price", r.money_note.includes("list price"));

// verdict boundaries
ok("boundary healthy small bill", observabilityCost({ hosts: 5, host_plan_cost_usd: 10, log_gb: 10, log_price_per_gb_usd: 0.10, custom_metrics_count: 100, metric_price_per_100_usd: 0.45 }).verdict === "bill_healthy");
ok("boundary exactly 500 -> bill_healthy", observabilityCost({ hosts: 10, host_plan_cost_usd: 50, log_gb: 0, log_price_per_gb_usd: 0.10, custom_metrics_count: 0, metric_price_per_100_usd: 0.45 }).verdict === "bill_healthy");
ok("boundary 500.01 -> negotiate_plan", observabilityCost({ hosts: 10, host_plan_cost_usd: 50, log_gb: 0.1, log_price_per_gb_usd: 0.10, custom_metrics_count: 0, metric_price_per_100_usd: 0.45 }).verdict === "negotiate_plan");
ok("boundary exactly 2000 with flags -> negotiate_plan", observabilityCost({ hosts: 100, host_plan_cost_usd: 17.3, log_gb: 0, log_price_per_gb_usd: 0.10, custom_metrics_count: 60000, metric_price_per_100_usd: 0.45 }).verdict === "negotiate_plan");
ok("boundary 2000.01 with flags -> trim_cardinality", observabilityCost({ hosts: 100, host_plan_cost_usd: 20, log_gb: 100, log_price_per_gb_usd: 0.10, custom_metrics_count: 51000, metric_price_per_100_usd: 0.451 }).verdict === "trim_cardinality");
ok("over 2000 without flags -> negotiate_plan", observabilityCost({ hosts: 100, host_plan_cost_usd: 21, log_gb: 100, log_price_per_gb_usd: 0.10, custom_metrics_count: 0, metric_price_per_100_usd: 0.45 }).verdict === "negotiate_plan");

// trim branch: 200 hosts * 20 = 4000; 600 GB * 0.10 = 60; 60000 metrics * 0.45/100 = 270;
// total 4330; flags 2 (60000>50000, 600>500)
const trim = observabilityCost({ hosts: 200, host_plan_cost_usd: 20, log_gb: 600, log_price_per_gb_usd: 0.10, custom_metrics_count: 60000, metric_price_per_100_usd: 0.45, idle_hosts_pct: 0 });
ok("trim total 4330", trim.total_monthly_usd === 4330);
ok("trim flags 2", trim.cardinality_flags === 2);
ok("trim verdict trim_cardinality", trim.verdict === "trim_cardinality");
ok("trim money_note cardinality", trim.money_note.includes("cardinality"));
ok("trim action metrics first", trim.action.includes("metrics"));

// idle_waste math
ok("idle 0 -> waste 0", observabilityCost({ hosts: 40, host_plan_cost_usd: 15, log_gb: 0, log_price_per_gb_usd: 0.10, metric_price_per_100_usd: 0.45, idle_hosts_pct: 0 }).idle_waste_usd === 0);
ok("idle 90 -> waste 540", observabilityCost({ hosts: 40, host_plan_cost_usd: 15, log_gb: 0, log_price_per_gb_usd: 0.10, metric_price_per_100_usd: 0.45, idle_hosts_pct: 90 }).idle_waste_usd === 540);
ok("idle fractional rounds", observabilityCost({ hosts: 3, host_plan_cost_usd: 33.33, log_gb: 0, log_price_per_gb_usd: 0.10, metric_price_per_100_usd: 0.45, idle_hosts_pct: 33.33 }).idle_waste_usd === 33.33);

// cardinality flag edges: thresholds are strictly greater
ok("metrics exactly 50000 no flag", observabilityCost({ hosts: 1, host_plan_cost_usd: 10, log_gb: 0, log_price_per_gb_usd: 0.10, custom_metrics_count: 50000, metric_price_per_100_usd: 0.45 }).cardinality_flags === 0);
ok("logs exactly 500 no flag", observabilityCost({ hosts: 1, host_plan_cost_usd: 10, log_gb: 500, log_price_per_gb_usd: 0.10, custom_metrics_count: 0, metric_price_per_100_usd: 0.45 }).cardinality_flags === 0);
ok("both over -> 2", observabilityCost({ hosts: 1, host_plan_cost_usd: 10, log_gb: 501, log_price_per_gb_usd: 0.10, custom_metrics_count: 50001, metric_price_per_100_usd: 0.45 }).cardinality_flags === 2);

// rounding: 333 metrics * 0.45/100 = 1.4985 -> 1.50; 7 hosts * 9.99 = 69.93
const rounding = observabilityCost({ hosts: 7, host_plan_cost_usd: 9.99, log_gb: 123.456, log_price_per_gb_usd: 0.07, custom_metrics_count: 333, metric_price_per_100_usd: 0.45, idle_hosts_pct: 10 });
ok("rounding hosts_cost 69.93", rounding.hosts_cost_usd === 69.93);
ok("rounding logs_cost 8.64", rounding.logs_cost_usd === 8.64);
ok("rounding metrics_cost 1.5", rounding.metrics_cost_usd === 1.5);
ok("rounding total 80.07", rounding.total_monthly_usd === 80.07);
ok("rounding verdict bill_healthy", rounding.verdict === "bill_healthy");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await observabilityCostTool.run(observabilityCostTool.validate(base).value);
const runB = await observabilityCostTool.run(observabilityCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["hosts_cost_usd", "logs_cost_usd", "metrics_cost_usd", "total_monthly_usd", "idle_waste_usd", "cardinality_flags"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.hosts_cost_usd, runA.logs_cost_usd, runA.metrics_cost_usd, runA.total_monthly_usd, runA.idle_waste_usd].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(observabilityCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in observabilityCostTool.outputExample));
ok("schema required all present in outputExample", observabilityCostTool.outputSchema.required.every((k) => k in observabilityCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof observabilityCostTool.outputExample[k] === "number"));
const exampleRun = await observabilityCostTool.run(observabilityCostTool.validate(observabilityCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(observabilityCostTool.outputExample));
ok("example run verdict negotiate_plan", exampleRun.verdict === "negotiate_plan");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail > 0 ? 1 : 0);
