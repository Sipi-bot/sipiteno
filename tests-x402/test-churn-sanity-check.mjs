// Tests for x402-churn-sanity-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { churnSanityCheckTool, sanityCheck, impliedChurn } from "../api/_lib/x402tools/x402-churn-sanity-check.mjs";

const t = churnSanityCheckTool;

test("slug in description, price label, schema shape", () => {
  assert.equal(t.slug, "x402-churn-sanity-check");
  assert.ok(t.description.includes("x402-churn-sanity-check"));
  assert.ok(t.description.length <= 500);
  assert.equal(t.priceLabel, "0.005");
  assert.deepEqual(t.required, ["churn_claimed_pct", "customers_start", "customers_end"]);
  assert.ok(t.outputSchema.properties.verdict);
  assert.ok(t.outputSchema.properties.seller_questions);
});

test("validate: ok on example, fails on missing required, non-numeric, pct > 100", () => {
  assert.equal(t.validate(t.exampleQuery).ok, true);
  assert.equal(t.validate({ churn_claimed_pct: 1.5 }).ok, false);
  assert.equal(t.validate({ churn_claimed_pct: 1.5, customers_start: 400, customers_end: "abc" }).ok, false);
  assert.equal(t.validate({ churn_claimed_pct: 150, customers_start: 400, customers_end: 500 }).ok, false);
  assert.equal(t.validate({ churn_claimed_pct: 1.5, customers_start: 400, customers_end: 500, months: 0 }).ok, false);
});

test("validate accepts percent strings with % and commas", () => {
  const v = t.validate({ churn_claimed_pct: "1,5%", customers_start: "400", customers_end: "520" });
  assert.equal(v.ok, true);
  assert.equal(v.value.churn_claimed_pct, 1.5);
});

test("plausible branch: example case, zero flags", async () => {
  const out = await t.run(t.validate(t.exampleQuery).value);
  assert.equal(out.ok, true);
  assert.equal(out.result.verdict, "plausible");
  assert.deepEqual(out.result.flags, []);
  assert.equal(out.result.implied_monthly_churn_pct, 1.4);
  assert.equal(out.result.mrr_at_risk_usd_12mo, 15300);
  assert.equal(out.result.seller_questions.length <= 10, true);
});

test("red_flag: churned count contradicts claim by 1.5x+", async () => {
  const out = await t.run({ churn_claimed_pct: 1.5, customers_start: 400, customers_end: 520, churned_customers: 140, months: 12 });
  assert.equal(out.result.verdict, "red_flag");
  assert.ok(out.result.flags.includes("churned_count_contradicts_claim"));
});

test("impossible_cohort: end > start + new logos", async () => {
  const out = await t.run({ churn_claimed_pct: 2, customers_start: 400, customers_end: 700, new_customers: 100, months: 12 });
  assert.ok(out.result.flags.includes("impossible_cohort"));
  assert.equal(out.result.verdict, "red_flag");
});

test("stretched: implied churn 2x+ above claim via new logos", async () => {
  // base 500 + 50 new, end 380 -> big implied churn vs 1% claim
  const out = await t.run({ churn_claimed_pct: 1, customers_start: 500, customers_end: 380, new_customers: 50, months: 12 });
  assert.ok(out.result.flags.includes("implied_churn_much_higher"));
  assert.equal(out.result.verdict, "stretched");
});

test("claim_implausibly_low fires under 0.5%", async () => {
  const r = sanityCheck({ churn_claimed_pct: 0.3, customers_start: 100, customers_end: 105, months: 12 });
  assert.ok(r.flags.includes("claim_implausibly_low"));
  assert.ok(r.seller_questions.some((q) => q.toLowerCase().includes("annual")));
});

test("revenue churn below logo churn adds flag and cohort question", () => {
  const r = sanityCheck({ churn_claimed_pct: 3, customers_start: 100, customers_end: 106, months: 12, revenue_churn_claimed_pct: 1 });
  assert.ok(r.flags.includes("revenue_churn_below_logo_churn"));
  assert.ok(r.seller_questions.some((q) => q.includes("net revenue retention")));
});

test("impliedChurn: straight-line fallback on churned count only", () => {
  const c = impliedChurn({ customers_start: 400, customers_end: 520, churned_customers: 96, months: 12 });
  assert.ok(Math.abs(c - 96 / (460 * 12)) < 1e-9);
});

test("mrr at risk absent when mrr_usd missing", async () => {
  const out = await t.run({ churn_claimed_pct: 2, customers_start: 100, customers_end: 110, months: 12 });
  assert.equal(out.result.mrr_at_risk_usd_12mo, null);
});

test("seller questions capped at 10 and non-empty", async () => {
  const out = await t.run({ churn_claimed_pct: 0.3, customers_start: 100, customers_end: 200, new_customers: 90, months: 12, revenue_churn_claimed_pct: 0.1 });
  assert.ok(out.result.seller_questions.length >= 1);
  assert.ok(out.result.seller_questions.length <= 10);
});
