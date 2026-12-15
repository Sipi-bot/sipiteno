import assert from "node:assert/strict";
import { organicProgressTrackerTool as t } from "../api/_lib/x402tools/x402-organic-progress-tracker.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-organic-progress-tracker", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-organic-progress-tracker"), "desc opens with slug");

ok(!t.validate({ revenue_now: "10" }).ok, "missing fields rejected");
ok(!t.validate({ revenue_now: "-1", buyers_now: "2", avg_now: "0.002", revenue_prev: "5", buyers_prev: "1", avg_prev: "0.002" }).ok, "negative rejected");
ok(!t.validate({ revenue_now: "10", buyers_now: "2.5", avg_now: "0.002", revenue_prev: "5", buyers_prev: "1", avg_prev: "0.002" }).ok, "fractional buyers rejected");

const Q = { revenue_now: "12.40", buyers_now: "2", avg_now: "0.002", revenue_prev: "8.10", buyers_prev: "1", avg_prev: "0.002" };

// example case: growing -> on_track, honest projections
let r = await t.run(t.validate(Q).value);
ok(r.result.organic_now === false, "not organic yet");
ok(r.result.criteria.find(c => c.key === "revenue_usd").progress_pct === 12, "revenue progress 12%");
ok(r.result.criteria.find(c => c.key === "distinct_buyers").progress_pct === 67, "buyers progress 67%");
ok(r.result.weeks_to_organic.distinct_buyers === 1, "buyers 1 week out");
ok(r.result.weeks_to_organic.avg_payment_usd === 0, "avg already passes -> 0");
ok(r.result.verdict === "on_track", "on_track verdict");
ok(r.result.advice.some(a => /next week/.test(a)), "buyers advice");
ok(r.result.deltas.find(d => d.key === "revenue_usd").delta === 4.3, "revenue delta 4.3");

// already organic
let r2 = await t.run(t.validate({ revenue_now: "150", buyers_now: "5", avg_now: "0.002", revenue_prev: "120", buyers_prev: "4", avg_prev: "0.002" }).value);
ok(r2.result.organic_now === true && r2.result.verdict === "organic", "organic verdict");

// flat trend -> stalled, null projections, honest advice
let r3 = await t.run(t.validate({ revenue_now: "10", buyers_now: "2", avg_now: "0.0005", revenue_prev: "10", buyers_prev: "2", avg_prev: "0.0005" }).value);
ok(r3.result.verdict === "stalled", "stalled on flat");
ok(r3.result.weeks_to_organic.revenue_usd === null, "null projection flat revenue");
ok(r3.result.advice.some(a => /no projection/.test(a)), "honest flat advice");
ok(r3.result.advice.some(a => /price floor/.test(a)), "avg floor advice");

// slow: tiny growth, far from bar
let r4 = await t.run(t.validate({ revenue_now: "11", buyers_now: "3", avg_now: "0.002", revenue_prev: "10", buyers_prev: "3", avg_prev: "0.002" }).value);
ok(r4.result.verdict === "slow" && r4.result.weeks_to_organic.revenue_usd === 89, "slow verdict, 89 weeks, got " + r4.result.weeks_to_organic.revenue_usd);

// growth from zero prev -> growth 100
let r5 = await t.run(t.validate({ revenue_now: "5", buyers_now: "1", avg_now: "0.002", revenue_prev: "0", buyers_prev: "0", avg_prev: "0" }).value);
ok(r5.result.criteria.find(c => c.key === "revenue_usd").weekly_growth_pct === 100, "zero-prev growth 100");

ok(t.exampleQuery.revenue_now === "12.40", "exampleQuery");
ok(t.outputExample.criteria.length === 3, "outputExample shape");

console.log("ALL-15-PASS");
