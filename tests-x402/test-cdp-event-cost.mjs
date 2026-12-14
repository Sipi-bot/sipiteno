// tests-x402/test-cdp-event-cost.mjs — offline checks for x402-cdp-event-cost
import { cdpEventCost, cdpEventCostTool } from "../api/_lib/x402tools/x402-cdp-event-cost.mjs";

const base = {
  tracked_events_per_month: 20000000,
  price_per_10k_events_usd: 0.8,
  duplicate_pct: 11,
  unused_events_pct: 28,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", cdpEventCostTool.slug === "x402-cdp-event-cost");
ok("path", cdpEventCostTool.path === "/api/x402/x402-cdp-event-cost");
ok("method", cdpEventCostTool.method === "GET");
ok("priceAtomic", cdpEventCostTool.priceAtomic === 2000);
ok("priceLabel", cdpEventCostTool.priceLabel === "0.002");
ok("serviceName set", typeof cdpEventCostTool.serviceName === "string" && cdpEventCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(cdpEventCostTool.tags) && cdpEventCostTool.tags.includes("agent-tools") && cdpEventCostTool.tags.includes("data") && cdpEventCostTool.tags.includes("cost"));
ok("description length <= 500", cdpEventCostTool.description.length <= 500);
ok("description has slug", cdpEventCostTool.description.includes("x402-cdp-event-cost"));
ok("description has verdicts", cdpEventCostTool.description.includes("prune_events") && cdpEventCostTool.description.includes("sample_events") && cdpEventCostTool.description.includes("clean_pipeline"));
ok("description has price", cdpEventCostTool.description.includes("$0.002 on Base."));
ok("required two", cdpEventCostTool.required.length === 2 && cdpEventCostTool.required.includes("tracked_events_per_month") && cdpEventCostTool.required.includes("price_per_10k_events_usd"));
ok("exampleQuery all strings", Object.values(cdpEventCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", cdpEventCostTool.required.every((k) => k in cdpEventCostTool.exampleQuery));

// validate errors
ok("missing tracked", cdpEventCostTool.validate({}).error === "TRACKED_EVENTS_PER_MONTH_REQUIRED");
ok("blank tracked", cdpEventCostTool.validate({ tracked_events_per_month: " " }).error === "TRACKED_EVENTS_PER_MONTH_REQUIRED");
ok("tracked too small", cdpEventCostTool.validate({ ...base, tracked_events_per_month: 999 }).error === "TRACKED_EVENTS_PER_MONTH_INVALID (INTEGER >= 1000)");
ok("tracked non-integer", cdpEventCostTool.validate({ ...base, tracked_events_per_month: 2.5 }).error === "TRACKED_EVENTS_PER_MONTH_INVALID (INTEGER >= 1000)");
ok("missing price", cdpEventCostTool.validate({ tracked_events_per_month: 20000000 }).error === "PRICE_PER_10K_EVENTS_USD_REQUIRED");
ok("price zero", cdpEventCostTool.validate({ ...base, price_per_10k_events_usd: 0 }).error === "PRICE_PER_10K_EVENTS_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", cdpEventCostTool.validate({ ...base, price_per_10k_events_usd: -0.8 }).error === "PRICE_PER_10K_EVENTS_USD_INVALID (POSITIVE NUMBER)");
ok("dup negative", cdpEventCostTool.validate({ ...base, duplicate_pct: -1 }).error === "DUPLICATE_PCT_INVALID (NUMBER 0-60)");
ok("dup over 60", cdpEventCostTool.validate({ ...base, duplicate_pct: 61 }).error === "DUPLICATE_PCT_INVALID (NUMBER 0-60)");
ok("unused negative", cdpEventCostTool.validate({ ...base, unused_events_pct: -1 }).error === "UNUSED_EVENTS_PCT_INVALID (NUMBER 0-60)");
ok("unused over 60", cdpEventCostTool.validate({ ...base, unused_events_pct: 60.5 }).error === "UNUSED_EVENTS_PCT_INVALID (NUMBER 0-60)");
ok("dest zero", cdpEventCostTool.validate({ ...base, dest_count: 0 }).error === "DEST_COUNT_INVALID (INTEGER >= 1)");
ok("dest non-integer", cdpEventCostTool.validate({ ...base, dest_count: 2.5 }).error === "DEST_COUNT_INVALID (INTEGER >= 1)");
ok("overhead negative", cdpEventCostTool.validate({ ...base, per_dest_overhead_usd: -1 }).error === "PER_DEST_OVERHEAD_USD_INVALID (NUMBER >= 0)");
ok("valid passes", cdpEventCostTool.validate(base).ok === true);
ok("strings coerced", cdpEventCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.tracked_events_per_month === 20000000);

// defaults
const defaults = cdpEventCostTool.validate({ tracked_events_per_month: "20000000", price_per_10k_events_usd: "0.8" }).value;
ok("default duplicate_pct 8", defaults.duplicate_pct === 8);
ok("default unused_events_pct 20", defaults.unused_events_pct === 20);
ok("default dest_count 3", defaults.dest_count === 3);
ok("default per_dest_overhead_usd 25", defaults.per_dest_overhead_usd === 25);

// hand fixture: 20,000,000 events / 10000 * 0.8 = 1600.00 bill;
// dup 11% -> 176.00; unused 28% -> 448.00; overhead 3*25 = 75.00;
// total 1675.00; wasted share 624/1675*100 = 37.25 -> prune_events
const r = cdpEventCost(base);
ok("events_bill 1600", r.events_bill_usd === 1600);
ok("duplicate_waste 176", r.duplicate_waste_usd === 176);
ok("unused_waste 448", r.unused_waste_usd === 448);
ok("dest_overhead 75", r.dest_overhead_usd === 75);
ok("total 1675", r.total_monthly_usd === 1675);
ok("total = bill + overhead", r.total_monthly_usd === r.events_bill_usd + r.dest_overhead_usd);
ok("wasted_share 37.25", r.wasted_share_pct === 37.25);
ok("fixture verdict prune_events", r.verdict === "prune_events");
ok("headline mentions 1675.00", r.headline.includes("1675.00"));
ok("headline mentions 37.25%", r.headline.includes("37.25%"));
ok("action mentions 448.00", r.action.includes("448.00"));
ok("money_note full price for noise", r.money_note.includes("full price for noise"));

// dest overhead included in total: drop overhead to 0 -> total 1600, share 39.00
const noOverhead = cdpEventCost({ ...base, dest_count: 1, per_dest_overhead_usd: 0 });
ok("no-overhead dest_overhead 0", noOverhead.dest_overhead_usd === 0);
ok("no-overhead total 1600", noOverhead.total_monthly_usd === 1600);
ok("no-overhead share 39.00", noOverhead.wasted_share_pct === 39);
ok("overhead dilutes share", noOverhead.wasted_share_pct > r.wasted_share_pct);
ok("no-overhead still prune_events", noOverhead.verdict === "prune_events");

// verdict boundaries: share >= 25 prune, 12-25 sample, <12 clean
// sample branch: bill 100, waste 13 -> 13.00% (no overhead)
const sample = cdpEventCost({ tracked_events_per_month: 1000000, price_per_10k_events_usd: 1, duplicate_pct: 5, unused_events_pct: 8, dest_count: 1, per_dest_overhead_usd: 0 });
ok("sample share 13.00", sample.wasted_share_pct === 13);
ok("boundary 13 -> sample_events", sample.verdict === "sample_events");
ok("sample headline sampling gaps", sample.headline.includes("sampling gaps"));
ok("sample money_note multiplies it", sample.money_note.includes("multiplies it"));

// clean branch: bill 100, waste 11 -> 11.00%
const clean = cdpEventCost({ tracked_events_per_month: 1000000, price_per_10k_events_usd: 1, duplicate_pct: 4, unused_events_pct: 7, dest_count: 1, per_dest_overhead_usd: 0 });
ok("clean share 11.00", clean.wasted_share_pct === 11);
ok("boundary 11 -> clean_pipeline", clean.verdict === "clean_pipeline");
ok("clean money_note pipeline is clean", clean.money_note.includes("pipeline is clean"));

// boundary exactly 25.00 -> prune_events
const atPrune = cdpEventCost({ tracked_events_per_month: 1000000, price_per_10k_events_usd: 1, duplicate_pct: 12.5, unused_events_pct: 12.5, dest_count: 1, per_dest_overhead_usd: 0 });
ok("boundary 25.00 -> prune_events", atPrune.wasted_share_pct === 25 && atPrune.verdict === "prune_events");

// boundary exactly 12.00 -> sample_events
const atSample = cdpEventCost({ tracked_events_per_month: 1000000, price_per_10k_events_usd: 1, duplicate_pct: 6, unused_events_pct: 6, dest_count: 1, per_dest_overhead_usd: 0 });
ok("boundary 12.00 -> sample_events", atSample.wasted_share_pct === 12 && atSample.verdict === "sample_events");

// just under 12 -> clean_pipeline
const underSample = cdpEventCost({ tracked_events_per_month: 1000000, price_per_10k_events_usd: 1, duplicate_pct: 5.99, unused_events_pct: 6, dest_count: 1, per_dest_overhead_usd: 0 });
ok("boundary 11.99 -> clean_pipeline", underSample.wasted_share_pct === 11.99 && underSample.verdict === "clean_pipeline");

// rounding fixture: 3,333,333 events * 0.15 = 49.99995 -> 50.00 bill;
// dup 7.3% -> 3.65; unused 19.7% -> 9.85; overhead 2*3.33 = 6.66;
// total 56.66; share 13.5/56.66*100 = 23.82 -> sample_events
const rounding = cdpEventCost({ tracked_events_per_month: 3333333, price_per_10k_events_usd: 0.15, duplicate_pct: 7.3, unused_events_pct: 19.7, dest_count: 2, per_dest_overhead_usd: 3.33 });
ok("rounding bill 50.00", rounding.events_bill_usd === 50);
ok("rounding dup 3.65", rounding.duplicate_waste_usd === 3.65);
ok("rounding unused 9.85", rounding.unused_waste_usd === 9.85);
ok("rounding overhead 6.66", rounding.dest_overhead_usd === 6.66);
ok("rounding total 56.66", rounding.total_monthly_usd === 56.66);
ok("rounding share 23.83", rounding.wasted_share_pct === 23.83);
ok("rounding verdict sample_events", rounding.verdict === "sample_events");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await cdpEventCostTool.run(cdpEventCostTool.validate(base).value);
const runB = await cdpEventCostTool.run(cdpEventCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["events_bill_usd", "duplicate_waste_usd", "unused_waste_usd", "dest_overhead_usd", "total_monthly_usd", "wasted_share_pct"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.events_bill_usd, runA.duplicate_waste_usd, runA.unused_waste_usd, runA.dest_overhead_usd, runA.total_monthly_usd].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(cdpEventCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in cdpEventCostTool.outputExample));
ok("schema required all present in outputExample", cdpEventCostTool.outputSchema.required.every((k) => k in cdpEventCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => !["verdict", "money_note", "headline", "action"].includes(k)).every((k) => typeof cdpEventCostTool.outputExample[k] === "number"));
const exampleRun = await cdpEventCostTool.run(cdpEventCostTool.validate(cdpEventCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(cdpEventCostTool.outputExample));
ok("example run verdict prune_events", exampleRun.verdict === "prune_events");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
