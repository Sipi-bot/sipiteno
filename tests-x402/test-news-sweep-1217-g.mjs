// Tests for x402-billing-semantics-fit, x402-undercut-response-fit and
// x402-storefront-vs-domain-fit (news -> product lane, 17 Dec 2026 sweep g).
import { x402BillingSemanticsFitTool } from "../api/_lib/x402tools/x402-billing-semantics-fit.mjs";
import { x402UndercutResponseFitTool } from "../api/_lib/x402tools/x402-undercut-response-fit.mjs";
import { x402StorefrontVsDomainFitTool } from "../api/_lib/x402tools/x402-storefront-vs-domain-fit.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- billing semantics fit ----
const B = x402BillingSemanticsFitTool;
ok(B.priceAtomic === 2000, "billing: price 0.002");
ok(/^Use when /.test(B.description), "billing: Use-when first");
ok(B.description.includes("x402-billing-semantics-fit"), "billing: slug in description");
ok(B.description.length <= 450, `billing: description <= 450 (${B.description.length})`);
ok(B.description.endsWith("$0.002 on Base."), "billing: price ending");
ok(B.outputExample.checks.length === 4, "billing: 4 checks");
{
  const v = B.run(B.validate({ failure_rate_pct: "22", result_size_varies: "0", outcome_verifiable: "1" }).value);
  ok(v.verdict === "per_success_charging", `billing: flaky verifiable -> per_success_charging (got ${v.verdict})`);
}
{
  const v = B.run(B.validate({ failure_rate_pct: "2", result_size_varies: "1", outcome_verifiable: "0" }).value);
  ok(v.verdict === "per_result_charging", `billing: variable output -> per_result_charging (got ${v.verdict})`);
}
{
  const v = B.run(B.validate({ failure_rate_pct: "3", result_size_varies: "0", outcome_verifiable: "0" }).value);
  ok(v.verdict === "per_call_charging", `billing: deterministic stable -> per_call_charging (got ${v.verdict})`);
}
{
  const v = B.run(B.validate({ failure_rate_pct: "30", result_size_varies: "1", outcome_verifiable: "1" }).value);
  ok(v.verdict === "per_success_charging", "billing: flaky wins over per_result");
}
ok(!B.validate({ failure_rate_pct: "10", result_size_varies: "2", outcome_verifiable: "0" }).ok, "billing: flag must be 0/1");
ok(!B.validate({ result_size_varies: "0", outcome_verifiable: "0" }).ok, "billing: missing failure rate rejected");
ok(!B.validate({ failure_rate_pct: "200", result_size_varies: "0", outcome_verifiable: "0" }).ok, "billing: failure rate > 100 rejected");

// ---- undercut response fit ----
const U = x402UndercutResponseFitTool;
ok(U.priceAtomic === 2000, "undercut: price 0.002");
ok(/^Use when /.test(U.description), "undercut: Use-when first");
ok(U.description.includes("x402-undercut-response-fit"), "undercut: slug in description");
ok(U.description.length <= 450, `undercut: description <= 450 (${U.description.length})`);
ok(U.description.endsWith("$0.002 on Base."), "undercut: price ending");
{
  const v = U.run(U.validate({ undercut_pct: "10", paid_settlements_30d: "150", switching_cost_low: "1", same_capability: "1" }).value);
  ok(v.verdict === "defend_with_guarantees", `undercut: identical + demand -> defend_with_guarantees (got ${v.verdict})`);
  ok(v.checks.length === 4, "undercut: 4 checks");
}
{
  const v = U.run(U.validate({ undercut_pct: "40", paid_settlements_30d: "20", switching_cost_low: "1", same_capability: "1" }).value);
  ok(v.verdict === "differentiate_or_exit", "undercut: thin demand deep cut -> differentiate_or_exit");
}
{
  const v = U.run(U.validate({ undercut_pct: "40", paid_settlements_30d: "300", switching_cost_low: "0", same_capability: "0" }).value);
  ok(v.verdict === "hold_price", `undercut: different capability or friction -> hold_price (got ${v.verdict})`);
}
{
  const v = U.run(U.validate({ undercut_pct: "5", paid_settlements_30d: "300", switching_cost_low: "1", same_capability: "0" }).value);
  ok(v.verdict === "hold_price", `undercut: shallow cut different capability -> hold_price (got ${v.verdict})`);
}
ok(!U.validate({ undercut_pct: "10", paid_settlements_30d: "7.5", switching_cost_low: "1", same_capability: "1" }).ok, "undercut: settlements must be integer");
ok(!U.validate({ paid_settlements_30d: "100", switching_cost_low: "1", same_capability: "1" }).ok, "undercut: missing cut rejected");

// ---- storefront vs domain fit ----
const S = x402StorefrontVsDomainFitTool;
ok(S.priceAtomic === 2000, "storefront: price 0.002");
ok(/^Use when /.test(S.description), "storefront: Use-when first");
ok(S.description.includes("x402-storefront-vs-domain-fit"), "storefront: slug in description");
ok(S.description.length <= 450, `storefront: description <= 450 (${S.description.length})`);
ok(S.description.endsWith("$0.002 on Base."), "storefront: price ending");
{
  const v = S.run(S.validate({ listing_count: "3", brand_control_needed: "0", own_receipts_needed: "0", speed_over_control: "1" }).value);
  ok(v.verdict === "no_code_storefront", `storefront: small fast -> no_code_storefront (got ${v.verdict})`);
  ok(v.checks.length === 4, "storefront: 4 checks");
}
{
  const v = S.run(S.validate({ listing_count: "80", brand_control_needed: "1", own_receipts_needed: "1", speed_over_control: "0" }).value);
  ok(v.verdict === "domain_storefront", `storefront: scale + brand + receipts -> domain_storefront (got ${v.verdict})`);
}
{
  const v = S.run(S.validate({ listing_count: "10", brand_control_needed: "0", own_receipts_needed: "1", speed_over_control: "1" }).value);
  ok(v.verdict === "hybrid_both", `storefront: mixed profile -> hybrid_both (got ${v.verdict})`);
}
ok(!S.validate({ listing_count: "3.5", brand_control_needed: "0", own_receipts_needed: "0", speed_over_control: "1" }).ok, "storefront: count must be integer");
ok(!S.validate({ brand_control_needed: "0", own_receipts_needed: "0", speed_over_control: "1" }).ok, "storefront: missing count rejected");

// determinism
for (const [name, T] of [["billing", B], ["undercut", U], ["storefront", S]]) {
  const v = T.run(T.validate(T.exampleQuery).value);
  ok(JSON.stringify(v) === JSON.stringify(T.outputExample), `${name}: outputExample determinism`);
}

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
