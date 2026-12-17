// Tests for x402-skill-supply-chain-audit, x402-3d-commerce-fit and
// x402-free-competitor-fit (news -> product lane, 17 Dec 2026 sweep e).
import { x402SkillSupplyChainAuditTool } from "../api/_lib/x402tools/x402-skill-supply-chain-audit.mjs";
import { x402ThreeDCommerceFitTool } from "../api/_lib/x402tools/x402-3d-commerce-fit.mjs";
import { x402FreeCompetitorFitTool } from "../api/_lib/x402tools/x402-free-competitor-fit.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- skill supply chain audit ----
const A = x402SkillSupplyChainAuditTool;
ok(A.priceAtomic === 2000, "audit: price 0.002");
ok(/^Use when /.test(A.description), "audit: Use-when first");
ok(A.description.includes("x402-skill-supply-chain-audit"), "audit: slug in description");
ok(A.description.length <= 450, `audit: description <= 450 (${A.description.length})`);
ok(A.description.endsWith("$0.002 on Base."), "audit: price ending");
ok(A.outputExample.checks.length === 5, "audit: 5 checks");
{
  const v = A.run(A.validate({ provenance_declared: "1", executable_code_in_listing: "0", prompt_injection_surface: "0", contact_or_policy_links: "1", mcp_tool_registered: "0" }).value);
  ok(v.verdict === "harden_next", `audit: clean but no registry -> harden_next (got ${v.verdict})`);
}
{
  const v = A.run(A.validate({ provenance_declared: "1", executable_code_in_listing: "1", prompt_injection_surface: "0", contact_or_policy_links: "1", mcp_tool_registered: "1" }).value);
  ok(v.verdict === "supply_chain_risk_high", "audit: payload text -> supply_chain_risk_high");
}
{
  const v = A.run(A.validate({ provenance_declared: "0", executable_code_in_listing: "0", prompt_injection_surface: "1", contact_or_policy_links: "0", mcp_tool_registered: "0" }).value);
  ok(v.verdict === "supply_chain_risk_high", "audit: injection bait wins over harden_next");
}
{
  const v = A.run(A.validate({ provenance_declared: "1", executable_code_in_listing: "0", prompt_injection_surface: "0", contact_or_policy_links: "1", mcp_tool_registered: "1" }).value);
  ok(v.verdict === "trust_ready", "audit: all pass -> trust_ready");
}
ok(!A.validate({ provenance_declared: "2", executable_code_in_listing: "0", prompt_injection_surface: "0", contact_or_policy_links: "1", mcp_tool_registered: "1" }).ok, "audit: flag must be 0/1");
ok(!A.validate({ executable_code_in_listing: "0", prompt_injection_surface: "0", contact_or_policy_links: "1", mcp_tool_registered: "1" }).ok, "audit: missing provenance rejected");

// ---- 3d commerce fit ----
const D = x402ThreeDCommerceFitTool;
ok(D.priceAtomic === 2000, "3d: price 0.002");
ok(/^Use when /.test(D.description), "3d: Use-when first");
ok(D.description.includes("x402-3d-commerce-fit"), "3d: slug in description");
ok(D.description.length <= 450, `3d: description <= 450 (${D.description.length})`);
ok(D.description.endsWith("$0.002 on Base."), "3d: price ending");
{
  const v = D.run(D.validate({ product_count: "120", avg_price_usd: "45", visual_product: "1", retail_agent_audience: "1" }).value);
  ok(v.verdict === "pilot_3d", `3d: full fit -> pilot_3d (got ${v.verdict})`);
  ok(v.checks.length === 4, "3d: 4 checks");
}
{
  const v = D.run(D.validate({ product_count: "8", avg_price_usd: "9", visual_product: "0", retail_agent_audience: "0" }).value);
  ok(v.verdict === "skip_3d", "3d: small cheap catalog -> skip_3d");
}
{
  const v = D.run(D.validate({ product_count: "150", avg_price_usd: "80", visual_product: "1", retail_agent_audience: "0" }).value);
  ok(v.verdict === "watchlist_channel", `3d: economics fit no audience -> watchlist_channel (got ${v.verdict})`);
}
ok(!D.validate({ product_count: "120", avg_price_usd: "45", visual_product: "3", retail_agent_audience: "0" }).ok, "3d: flag must be 0/1");
ok(!D.validate({ avg_price_usd: "45", visual_product: "1", retail_agent_audience: "0" }).ok, "3d: missing product count rejected");

// ---- free competitor fit ----
const F = x402FreeCompetitorFitTool;
ok(F.priceAtomic === 2000, "free: price 0.002");
ok(/^Use when /.test(F.description), "free: Use-when first");
ok(F.description.includes("x402-free-competitor-fit"), "free: slug in description");
ok(F.description.length <= 450, `free: description <= 450 (${F.description.length})`);
ok(F.description.endsWith("$0.002 on Base."), "free: price ending");
{
  const v = F.run(F.validate({ free_clone_exists: "0", distinct_value_prop: "0", your_price_usd: "0.004", paid_settlements_30d: "70" }).value);
  ok(v.verdict === "hold_and_watch", `free: no clone -> hold_and_watch (got ${v.verdict})`);
}
{
  const v = F.run(F.validate({ free_clone_exists: "1", distinct_value_prop: "1", your_price_usd: "0.004", paid_settlements_30d: "70" }).value);
  ok(v.verdict === "differentiate_now", `free: clone + distinct + demand -> differentiate_now (got ${v.verdict})`);
  ok(v.checks.length === 4, "free: 4 checks");
}
{
  const v = F.run(F.validate({ free_clone_exists: "1", distinct_value_prop: "0", your_price_usd: "0.3", paid_settlements_30d: "300" }).value);
  ok(v.verdict === "pivot_or_bundle", "free: clone no differentiation -> pivot_or_bundle");
}
{
  const v = F.run(F.validate({ free_clone_exists: "1", distinct_value_prop: "1", your_price_usd: "0.3", paid_settlements_30d: "20" }).value);
  ok(v.verdict === "price_react_carefully", "free: thin demand -> price_react_carefully");
}
ok(!F.validate({ free_clone_exists: "1", distinct_value_prop: "1", your_price_usd: "0.004", paid_settlements_30d: "7.5" }).ok, "free: settlements must be integer");
ok(!F.validate({ distinct_value_prop: "1", your_price_usd: "0.004", paid_settlements_30d: "70" }).ok, "free: missing clone flag rejected");

// determinism
for (const [name, T] of [["audit", A], ["3d", D], ["free", F]]) {
  const v = T.run(T.validate(T.exampleQuery).value);
  ok(JSON.stringify(v) === JSON.stringify(T.outputExample), `${name}: outputExample determinism`);
}

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
