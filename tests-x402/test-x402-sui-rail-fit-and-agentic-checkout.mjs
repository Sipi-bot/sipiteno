// Tests for x402-sui-rail-fit and x402-agentic-checkout-fit
// (news -> product lane, 20 Dec 2026 sweep h).
import { x402SuiRailFitTool } from "../api/_lib/x402tools/x402-sui-rail-fit.mjs";
import { x402AgenticCheckoutFitTool } from "../api/_lib/x402tools/x402-agentic-checkout-fit.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- sui rail fit ----
const S = x402SuiRailFitTool;
ok(S.slug === "x402-sui-rail-fit", "sui: slug");
ok(S.path === "/api/x402/x402-sui-rail-fit", "sui: path");
ok(S.priceAtomic === 2000, "sui: price 0.002");
ok(S.description.startsWith("Use when "), "sui: Use-when first");
ok(S.description.includes("x402-sui-rail-fit"), "sui: slug in description");
ok(S.description.length <= 500, "sui: description <= 500");
ok(S.description.endsWith("Deterministic math, no account, $0.002 on Base."), "sui: price suffix");

const qSui = { base_settlements_30d: "180", price_usd: "0.005", sui_audience: "0", multi_rail_already: "1" };
const vSui = S.validate(qSui);
ok(vSui.ok, "sui: valid query passes");
const rSui = S.run(vSui.value);
ok(rSui.verdict === "wait_for_demand_signal", "sui: volume ok, no audience -> wait");
ok(rSui.base_settlements_30d === 180 && rSui.sui_audience === false, "sui: typed outputs");
ok(Array.isArray(rSui.checks) && rSui.checks.length === 5, "sui: 5 checks");
ok(rSui.checks[0].check === "launch_evidence_live" && rSui.checks[0].pass === true, "sui: live beta check");
ok(rSui.checks.some((c) => c.check === "client_path_not_evm" && c.pass === false), "sui: non-EVM client path flagged");

const vSui2 = S.validate({ ...qSui, base_settlements_30d: "5" });
ok(S.run(vSui2.value).verdict === "fix_base_first", "sui: tiny volume -> fix_base_first");
const vSui3 = S.validate({ ...qSui, sui_audience: "1" });
ok(S.run(vSui3.value).verdict === "add_with_engineering_budget", "sui: audience + volume -> add");
const vSui4 = S.validate({ ...qSui, base_settlements_30d: "30" });
ok(S.run(vSui4.value).verdict === "skip_unproven_rail", "sui: mid volume no audience -> skip");
ok(!S.validate({ ...qSui, sui_audience: "2" }).ok, "sui: audience 2 rejected");
ok(!S.validate({ ...qSui, base_settlements_30d: "1.5" }).ok, "sui: non-integer volume rejected");
ok(!S.validate({ base_settlements_30d: "180", price_usd: "0.005" }).ok, "sui: missing params rejected");
for (const f of ["sui_chain", "sui_focus", "formula_note", "money_note", "action", "headline"]) {
  ok(typeof rSui[f] === "string" && rSui[f].length > 0, `sui: output field ${f}`);
}
ok(rSui.sui_chain === "sui", "sui: chain value");
ok(rSui.sui_focus.length > 20, "sui: focus non-trivial");

// ---- agentic checkout fit ----
const A = x402AgenticCheckoutFitTool;
ok(A.slug === "x402-agentic-checkout-fit", "checkout: slug");
ok(A.path === "/api/x402/x402-agentic-checkout-fit", "checkout: path");
ok(A.priceAtomic === 2000, "checkout: price 0.002");
ok(A.description.startsWith("Use when "), "checkout: Use-when first");
ok(A.description.includes("x402-agentic-checkout-fit"), "checkout: slug in description");
ok(A.description.length <= 500, "checkout: description <= 500");
ok(A.description.endsWith("Deterministic math, no account, $0.002 on Base."), "checkout: price suffix");

const qA = { monthly_orders: "1200", avg_order_usd: "45", has_product_feed: "1", human_approval: "1" };
const vA = A.validate(qA);
ok(vA.ok, "checkout: valid query passes");
const rA = A.run(vA.value);
ok(rA.verdict === "pilot_now", "checkout: volume + feed + gate -> pilot_now");
ok(Array.isArray(rA.checks) && rA.checks.length === 5, "checkout: 5 checks");
ok(rA.checks[0].check === "rail_wave_live" && rA.checks[0].pass === true, "checkout: live rails check");
ok(rA.has_product_feed === true && rA.human_approval === true, "checkout: typed booleans");

const vA2 = A.validate({ ...qA, has_product_feed: "0" });
ok(A.run(vA2.value).verdict === "prepare_feed_first", "checkout: no feed -> prepare_feed_first");
const vA3 = A.validate({ ...qA, monthly_orders: "40" });
ok(A.run(vA3.value).verdict === "build_baseline_first", "checkout: tiny volume -> build_baseline_first");
const vA4 = A.validate({ ...qA, monthly_orders: "300", human_approval: "0" });
ok(A.run(vA4.value).verdict === "pilot_with_guardrails", "checkout: mid volume no gate -> guardrails");
ok(!A.validate({ ...qA, monthly_orders: "1.5" }).ok, "checkout: non-integer orders rejected");
ok(!A.validate({ ...qA, avg_order_usd: "0.5" }).ok, "checkout: AOV below 1 rejected");
ok(!A.validate({ monthly_orders: "100" }).ok, "checkout: missing params rejected");
for (const f of ["formula_note", "money_note", "action", "headline"]) {
  ok(typeof rA[f] === "string" && rA[f].length > 10, `checkout: output field ${f}`);
}
// news anchors present in both formula notes
ok(/Sui Agent Payments/.test(rSui.formula_note), "sui: news anchor cited");
ok(/MoneyHash a-stream/.test(rA.formula_note) && /Visa Agentic Ready/.test(rA.formula_note), "checkout: news anchors cited");

console.log(`passed: ${passed}, failed: ${failed}`);
if (failed > 0) process.exit(1);
