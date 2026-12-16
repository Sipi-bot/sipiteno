// tests-x402/test-x402-funnel-gap.mjs - #602: three-stage funnel diagnosis
// (discovery / retention / scale) from the seller's own 30-day numbers.
// News anchor: hum.pub Dec 16 2026 audit - 96.7% of 92,364 Bazaar endpoints
// under 10 calls, median 1. Hand math checked against the tool.
import { x402FunnelGapTool } from "../api/_lib/x402tools/x402-funnel-gap.mjs";

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

const Q = { preview_calls_30d: "12", paid_calls_30d: "4", unique_payers_30d: "3", repeat_payers_30d: "1", price_per_call_usd: "0.002", catalog_listings: "2", target_monthly_revenue_usd: "100" };

// --- validation ---
for (const [label, bad, err] of [
  ["missing previews", { ...Q, preview_calls_30d: undefined }, "missing_preview_calls_30d"],
  ["missing paid", { ...Q, paid_calls_30d: "" }, "missing_paid_calls_30d"],
  ["zero paid calls", { ...Q, paid_calls_30d: "0" }, "bad_paid_calls_30d"],
  ["zero unique payers", { ...Q, unique_payers_30d: "0" }, "bad_unique_payers_30d"],
  ["repeat > unique", { ...Q, repeat_payers_30d: "9" }, "bad_repeat_payers_30d"],
  ["fractional price ok but missing target", { ...Q, target_monthly_revenue_usd: undefined }, "missing_target_monthly_revenue_usd"],
  ["fractional listings", { ...Q, catalog_listings: "2.5" }, "bad_catalog_listings"],
  ["zero target", { ...Q, target_monthly_revenue_usd: "0" }, "bad_target_monthly_revenue_usd"],
]) {
  const v = x402FunnelGapTool.validate(bad);
  ok(`validate rejects ${label} -> ${err}`, !v.ok && v.error === err);
}
ok("validate accepts the example query", x402FunnelGapTool.validate(Q).ok);

// --- example path: 16 demand calls < 30 -> discovery broken ---
const v1 = x402FunnelGapTool.validate(Q).value;
const r1 = x402FunnelGapTool.run(v1);
ok("demand = previews + paid = 16", r1.demand_calls_30d === 16);
ok("stage discovery (demand < 30)", r1.stage === "discovery" && r1.stage_status === "broken");
ok("repeat pct = 1/3 = 33.3", r1.repeat_payer_pct === 33.3);
ok("current monthly = 4 * 0.002 = 0.01", r1.current_monthly_usd === 0.01);
ok("gap = 100 - 0.01", r1.gap_usd_month === 99.99);
ok("discovery action names catalogs", /free agent catalogs/.test(r1.action));
ok("discovery money_note cites market median", /median is ONE call/.test(r1.money_note));
ok("stages table has 3 rows", r1.stages.length === 3);
ok("discovery row flagged broken, others ok", r1.stages[0].status === "broken" && r1.stages[1].status === "ok");
ok("headline carries stage", /bottleneck is discovery/.test(r1.headline));

// --- retention path: plenty of demand, low repeats ---
const v2 = x402FunnelGapTool.validate({ ...Q, preview_calls_30d: "500", paid_calls_30d: "40", unique_payers_30d: "10", repeat_payers_30d: "1" }).value;
const r2 = x402FunnelGapTool.run(v2);
ok("demand = 540 >= 30, discovery ok", r2.stages[0].healthy === true);
ok("repeat pct = 10% < 20 -> retention", r2.stage === "retention");
ok("retention money_note explains leak", /leak is value after the first payment/.test(r2.money_note));
ok("retention action about freshness", /fresher or faster/.test(r2.action));

// --- scale path: healthy repeats, below target ---
const v3 = x402FunnelGapTool.validate({ ...Q, preview_calls_30d: "800", paid_calls_30d: "3000", unique_payers_30d: "40", repeat_payers_30d: "30", price_per_call_usd: "0.01", target_monthly_revenue_usd: "200" }).value;
const r3 = x402FunnelGapTool.run(v3);
ok("repeat pct = 75% >= 20", r3.repeat_payer_pct === 75);
ok("monthly = 3000*0.01 = 30 < 200 -> scale working_gap", r3.stage === "scale" && r3.stage_status === "working_gap");
ok("scale action computes calls needed = 20000", /20000 paid calls/.test(r3.action));

// --- scale path: target hit ---
const v4 = x402FunnelGapTool.validate({ ...Q, preview_calls_30d: "900", paid_calls_30d: "25000", unique_payers_30d: "60", repeat_payers_30d: "45", price_per_call_usd: "0.01", target_monthly_revenue_usd: "200" }).value;
const r4 = x402FunnelGapTool.run(v4);
ok("target hit -> scale hit_target", r4.stage === "scale" && r4.stage_status === "hit_target");
ok("hit_target action defends, no new rails", /defend/.test(r4.action));

// --- determinism + schema + JSON ---
ok("deterministic", JSON.stringify(x402FunnelGapTool.run(v1)) === JSON.stringify(r1));
const keys = Object.keys(r1);
for (const k of x402FunnelGapTool.outputSchema.required) ok(`output has ${k}`, keys.includes(k));
ok("tool registered price 0.002", x402FunnelGapTool.priceAtomic === 2000 && x402FunnelGapTool.priceLabel === "0.002");
ok("JSON roundtrip", (() => { try { return JSON.parse(JSON.stringify(r1)).stage === "discovery"; } catch { return false; } })());

console.log(`funnel-gap: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
