// Tests for x402-payer-quality-classifier, x402-xdc-rail-fit and
// x402-personal-agent-opt (news -> product lane, 17 Dec 2026 sweep c).
import { x402PayerQualityClassifierTool } from "../api/_lib/x402tools/x402-payer-quality-classifier.mjs";
import { x402XdcRailFitTool } from "../api/_lib/x402tools/x402-xdc-rail-fit.mjs";
import { x402PersonalAgentOptTool } from "../api/_lib/x402tools/x402-personal-agent-opt.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- payer quality classifier ----
const P = x402PayerQualityClassifierTool;
ok(P.priceAtomic === 2000 && P.priceLabel === "0.002", "payer: price 0.002");
ok(/^Use when /.test(P.description), "payer: Use-when first");
ok(P.description.length <= 450, `payer: description <= 450 (${P.description.length})`);
ok(P.description.endsWith("$0.002 on Base."), "payer: price ending");
{
  // repeat 60 >= 50, hammer 240 >= 200, no self-funder -> bot_dominant
  const v = P.run(P.validate({ repeat_amount_share_pct: "60", payments_per_payer_30d: "240", distinct_payers_30d: "3", price_usd: "0.02", same_funder_suspected: "0" }).value);
  ok(v.verdict === "bot_dominant", `payer: 60%/240 -> bot_dominant (got ${v.verdict})`);
  ok(v.checks.length === 4, "payer: 4 checks");
  ok(typeof v.formula_note === "string" && v.formula_note.includes("57.3%"), "payer: news anchors in formula");
}
{
  // wash branch: self-funded AND repeat >= 50 wins over bot_dominant
  const v = P.run(P.validate({ repeat_amount_share_pct: "70", payments_per_payer_30d: "300", distinct_payers_30d: "2", price_usd: "0.02", same_funder_suspected: "1" }).value);
  ok(v.verdict === "wash_risk_high", `payer: self-funded + repeat -> wash_risk_high (got ${v.verdict})`);
}
{
  // mixed band 25-49, no hammer
  const v = P.run(P.validate({ repeat_amount_share_pct: "30", payments_per_payer_30d: "40", distinct_payers_30d: "12", price_usd: "0.02", same_funder_suspected: "0" }).value);
  ok(v.verdict === "mixed_quality", `payer: 30% -> mixed_quality (got ${v.verdict})`);
}
{
  // healthy: repeat < 25, hammer < 200
  const v = P.run(P.validate({ repeat_amount_share_pct: "10", payments_per_payer_30d: "15", distinct_payers_30d: "40", price_usd: "0.02", same_funder_suspected: "0" }).value);
  ok(v.verdict === "healthy_mix", `payer: organic mix -> healthy_mix (got ${v.verdict})`);
}
ok(!P.validate({ repeat_amount_share_pct: "101", payments_per_payer_30d: "40", distinct_payers_30d: "12", price_usd: "0.02", same_funder_suspected: "0" }).ok, "payer: pct > 100 rejected");
ok(!P.validate({ payments_per_payer_30d: "40", distinct_payers_30d: "12", price_usd: "0.02", same_funder_suspected: "0" }).ok, "payer: missing repeat rejected");
ok(!P.validate({ repeat_amount_share_pct: "10", payments_per_payer_30d: "15", distinct_payers_30d: "40", price_usd: "0.02", same_funder_suspected: "2" }).ok, "payer: funder flag must be 0/1");

// ---- xdc rail fit ----
const X = x402XdcRailFitTool;
ok(X.priceAtomic === 2000, "xdc: price 0.002");
ok(/^Use when /.test(X.description), "xdc: Use-when first");
ok(X.description.length <= 450, `xdc: description <= 450 (${X.description.length})`);
ok(X.description.endsWith("$0.002 on Base."), "xdc: price ending");
ok(X.outputExample.checks.some((c) => c.check === "spec_gap_no_client_path" && !c.pass), "xdc: no-client-path check");
ok(X.outputExample.checks.some((c) => c.check === "kya_whitelist_open_question" && !c.pass), "xdc: KYA check");
{
  const v = X.run(X.validate({ base_settlements_30d: "180", price_usd: "0.005", xdc_audience: "0", multi_rail_already: "1" }).value);
  ok(v.verdict === "wait_for_demand_signal", `xdc: volume no audience -> wait (got ${v.verdict})`);
}
{
  const v = X.run(X.validate({ base_settlements_30d: "5", price_usd: "0.005", xdc_audience: "1", multi_rail_already: "0" }).value);
  ok(v.verdict === "fix_base_first", "xdc: tiny volume -> fix_base_first even with audience");
}
{
  // audience + volume: still a watchlist, not add - no client path exists
  const v = X.run(X.validate({ base_settlements_30d: "500", price_usd: "0.004", xdc_audience: "1", multi_rail_already: "1" }).value);
  ok(v.verdict === "watchlist_then_add", `xdc: audience + volume -> watchlist_then_add (got ${v.verdict})`);
  ok(v.action.includes("watch"), "xdc: add path says watch first");
}
{
  const v = X.run(X.validate({ base_settlements_30d: "60", price_usd: "0.2", xdc_audience: "0", multi_rail_already: "1" }).value);
  ok(v.verdict === "skip_unproven_rail", "xdc: mid volume no audience -> skip");
}
ok(!X.validate({ base_settlements_30d: "10", price_usd: "0.005", xdc_audience: "2", multi_rail_already: "0" }).ok, "xdc: audience must be 0/1");
ok(!X.validate({ price_usd: "0.005", xdc_audience: "0", multi_rail_already: "0" }).ok, "xdc: missing volume rejected");

// ---- personal agent opt ----
const A = x402PersonalAgentOptTool;
ok(A.priceAtomic === 3000 && A.priceLabel === "0.003", "pao: price 0.003");
ok(/^Use when /.test(A.description), "pao: Use-when first");
ok(A.description.length <= 450, `pao: description <= 450 (${A.description.length})`);
ok(A.description.endsWith("$0.003 on Base."), "pao: price ending");
{
  // example: 4% errors, 8% traffic, declared, no tracking -> instrument_before_scaling
  const v = A.run(A.validate({ agent_error_rate_pct: "4", llm_traffic_share_pct: "8", authorized_actions_declared: "1", display_only_policy: "1", conversion_tracked: "0" }).value);
  ok(v.verdict === "instrument_before_scaling", `pao: no tracking -> instrument_before_scaling (got ${v.verdict})`);
  ok(v.checks.length === 5, "pao: 5 checks");
}
{
  // errors at the news baseline -> fix first, wins over everything
  const v = A.run(A.validate({ agent_error_rate_pct: "12", llm_traffic_share_pct: "20", authorized_actions_declared: "1", display_only_policy: "1", conversion_tracked: "1" }).value);
  ok(v.verdict === "fix_agent_errors_first", `pao: 12% errors -> fix_agent_errors_first (got ${v.verdict})`);
}
{
  const v = A.run(A.validate({ agent_error_rate_pct: "4", llm_traffic_share_pct: "2", authorized_actions_declared: "0", display_only_policy: "0", conversion_tracked: "0" }).value);
  ok(v.verdict === "monitor_only", "pao: 2% traffic -> monitor_only");
}
{
  const v = A.run(A.validate({ agent_error_rate_pct: "4", llm_traffic_share_pct: "9", authorized_actions_declared: "0", display_only_policy: "0", conversion_tracked: "0" }).value);
  ok(v.verdict === "declare_actions_next", "pao: traffic + undeclared -> declare_actions_next");
}
{
  const v = A.run(A.validate({ agent_error_rate_pct: "4", llm_traffic_share_pct: "9", authorized_actions_declared: "1", display_only_policy: "1", conversion_tracked: "1" }).value);
  ok(v.verdict === "pao_ready", "pao: full posture -> pao_ready");
}
ok(!A.validate({ agent_error_rate_pct: "-1", llm_traffic_share_pct: "8", authorized_actions_declared: "1", display_only_policy: "1", conversion_tracked: "1" }).ok, "pao: negative error rate rejected");
ok(!A.validate({ agent_error_rate_pct: "4", llm_traffic_share_pct: "8", authorized_actions_declared: "1", display_only_policy: "1" }).ok, "pao: missing tracking flag rejected");

// shape: outputExample deep-equals run(exampleQuery)
for (const [name, T] of [["payer", P], ["xdc", X], ["pao", A]]) {
  const v = T.run(T.validate(T.exampleQuery).value);
  ok(JSON.stringify(v) === JSON.stringify(T.outputExample), `${name}: outputExample determinism`);
}

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
