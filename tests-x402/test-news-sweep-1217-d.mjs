// Tests for x402-tron-usdt-fit, x402-real-volume-audit and
// x402-shopping-agent-pricing (news -> product lane, 17 Dec 2026 sweep d).
import { x402TronUsdtFitTool } from "../api/_lib/x402tools/x402-tron-usdt-fit.mjs";
import { x402RealVolumeAuditTool } from "../api/_lib/x402tools/x402-real-volume-audit.mjs";
import { x402ShoppingAgentPricingTool } from "../api/_lib/x402tools/x402-shopping-agent-pricing.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- tron usdt fit ----
const T = x402TronUsdtFitTool;
ok(T.priceAtomic === 2000, "tron: price 0.002");
ok(/^Use when /.test(T.description), "tron: Use-when first");
ok(T.description.includes("x402-tron-usdt-fit"), "tron: slug in description");
ok(T.description.length <= 450, `tron: description <= 450 (${T.description.length})`);
ok(T.description.endsWith("$0.002 on Base."), "tron: price ending");
ok(T.outputExample.checks.some((c) => c.check === "spec_binding_merged" && c.pass), "tron: spec merged check");
ok(T.outputExample.checks.some((c) => c.check === "tip3009_draft_status" && !c.pass), "tron: TIP-3009 draft check");
ok(T.outputExample.checks.some((c) => c.check === "usdt_permit2_allowance_tx" && !c.pass), "tron: permit2 allowance check");
ok(T.outputExample.tron_methods.join(",") === "tip3009,permit2", "tron: methods listed");
{
  const v = T.run(T.validate({ base_settlements_30d: "140", price_usd: "0.005", usdt_audience: "1", multi_rail_already: "1" }).value);
  ok(v.verdict === "tron_usdt_add", `tron: audience + volume -> tron_usdt_add (got ${v.verdict})`);
  ok(v.checks.length === 7, "tron: 7 checks");
}
{
  const v = T.run(T.validate({ base_settlements_30d: "5", price_usd: "0.005", usdt_audience: "1", multi_rail_already: "0" }).value);
  ok(v.verdict === "fix_exact_rail_first", "tron: tiny volume -> fix_exact_rail_first even with audience");
}
{
  const v = T.run(T.validate({ base_settlements_30d: "300", price_usd: "0.004", usdt_audience: "0", multi_rail_already: "1" }).value);
  ok(v.verdict === "wait_for_usdt_buyers", `tron: volume no audience -> wait (got ${v.verdict})`);
}
{
  const v = T.run(T.validate({ base_settlements_30d: "40", price_usd: "0.2", usdt_audience: "0", multi_rail_already: "1" }).value);
  ok(v.verdict === "skip_unproven_rail", "tron: mid volume no audience -> skip");
}
ok(!T.validate({ base_settlements_30d: "10", price_usd: "0.005", usdt_audience: "2", multi_rail_already: "0" }).ok, "tron: audience must be 0/1");
ok(!T.validate({ price_usd: "0.005", usdt_audience: "1", multi_rail_already: "0" }).ok, "tron: missing volume rejected");

// ---- real volume audit ----
const R = x402RealVolumeAuditTool;
ok(R.priceAtomic === 2000, "rva: price 0.002");
ok(/^Use when /.test(R.description), "rva: Use-when first");
ok(R.description.includes("x402-real-volume-audit"), "rva: slug in description");
ok(R.description.length <= 450, `rva: description <= 450 (${R.description.length})`);
ok(R.description.endsWith("$0.002 on Base."), "rva: price ending");
ok(R.outputExample.ecosystem_baselines.base_real_volume_share_pct === 9, "rva: Base 9% baseline");
ok(R.outputExample.ecosystem_baselines.solana_real_volume_share_pct === 53, "rva: Solana 53% baseline");
{
  const v = R.run(R.validate({ self_payment_share_pct: "2", merchant_funded_share_pct: "3", circular_flow_suspected: "0", price_usd: "0.005", settlements_30d: "220" }).value);
  ok(v.verdict === "likely_passed", `rva: clean mix -> likely_passed (got ${v.verdict})`);
  ok(v.checks.length === 4, "rva: 4 screens");
}
{
  const v = R.run(R.validate({ self_payment_share_pct: "40", merchant_funded_share_pct: "5", circular_flow_suspected: "0", price_usd: "0.005", settlements_30d: "500" }).value);
  ok(v.verdict === "not_reportable", "rva: 40% self-pay -> not_reportable");
}
{
  const v = R.run(R.validate({ self_payment_share_pct: "2", merchant_funded_share_pct: "3", circular_flow_suspected: "1", price_usd: "0.005", settlements_30d: "100" }).value);
  ok(v.verdict === "not_reportable", "rva: circular flow -> not_reportable");
}
{
  const v = R.run(R.validate({ self_payment_share_pct: "8", merchant_funded_share_pct: "6", circular_flow_suspected: "0", price_usd: "0.003", settlements_30d: "150" }).value);
  ok(v.verdict === "partially_screened", `rva: mid mix + dust price -> partially_screened (got ${v.verdict})`);
}
ok(!R.validate({ self_payment_share_pct: "101", merchant_funded_share_pct: "0", circular_flow_suspected: "0", price_usd: "0.005", settlements_30d: "10" }).ok, "rva: pct > 100 rejected");
ok(!R.validate({ merchant_funded_share_pct: "0", circular_flow_suspected: "0", price_usd: "0.005", settlements_30d: "10" }).ok, "rva: missing self-pay rejected");

// ---- shopping agent pricing ----
const S = x402ShoppingAgentPricingTool;
ok(S.priceAtomic === 2000, "shop: price 0.002");
ok(/^Use when /.test(S.description), "shop: Use-when first");
ok(S.description.includes("x402-shopping-agent-pricing"), "shop: slug in description");
ok(S.description.length <= 450, `shop: description <= 450 (${S.description.length})`);
ok(S.description.endsWith("$0.002 on Base."), "shop: price ending");
ok(S.outputExample.agent_avg_payment_usd === 0.05, "shop: agent avg $0.05 anchor");
{
  const v = S.run(S.validate({ price_usd: "0.04", retail_audience: "1", expected_agent_conversion_pct: "1", machine_settlements_30d: "90" }).value);
  ok(v.verdict === "retail_viable", `shop: in-band price + audience -> retail_viable (got ${v.verdict})`);
  ok(v.checks.length === 4, "shop: 4 checks");
}
{
  const v = S.run(S.validate({ price_usd: "0.04", retail_audience: "1", expected_agent_conversion_pct: "5", machine_settlements_30d: "90" }).value);
  ok(v.verdict === "keep_machine_focus", `shop: conversion 5% above ceiling -> keep_machine_focus (got ${v.verdict})`);
}
{
  const v = S.run(S.validate({ price_usd: "0.5", retail_audience: "1", expected_agent_conversion_pct: "1", machine_settlements_30d: "90" }).value);
  ok(v.verdict === "price_mismatch", `shop: $0.50 price + retail -> price_mismatch (got ${v.verdict})`);
}
{
  const v = S.run(S.validate({ price_usd: "0.04", retail_audience: "0", expected_agent_conversion_pct: "1", machine_settlements_30d: "90" }).value);
  ok(v.verdict === "keep_machine_focus", "shop: no retail audience -> keep_machine_focus");
}
{
  const v = S.run(S.validate({ price_usd: "0.04", retail_audience: "1", expected_agent_conversion_pct: "1", machine_settlements_30d: "5" }).value);
  ok(v.verdict === "fix_machine_rail_first", "shop: tiny machine volume -> fix_machine_rail_first wins");
}
ok(!S.validate({ price_usd: "0.04", retail_audience: "1", expected_agent_conversion_pct: "-1", machine_settlements_30d: "90" }).ok, "shop: negative conversion rejected");
ok(!S.validate({ price_usd: "0.04", retail_audience: "1", expected_agent_conversion_pct: "1" }).ok, "shop: missing machine volume rejected");

// determinism
for (const [name, T2] of [["tron", T], ["rva", R], ["shop", S]]) {
  const v = T2.run(T2.validate(T2.exampleQuery).value);
  ok(JSON.stringify(v) === JSON.stringify(T2.outputExample), `${name}: outputExample determinism`);
}

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
