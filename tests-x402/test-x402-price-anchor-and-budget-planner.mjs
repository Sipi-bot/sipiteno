// Tests for x402-price-anchor-fit and x402-agent-budget-planner
// (news -> product lane, 20 Dec 2026 sweep i).
import { x402PriceAnchorFitTool } from "../api/_lib/x402tools/x402-price-anchor-fit.mjs";
import { x402AgentBudgetPlannerTool } from "../api/_lib/x402tools/x402-agent-budget-planner.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

// ---- price anchor ----
const P = x402PriceAnchorFitTool;
ok(P.slug === "x402-price-anchor-fit", "price: slug");
ok(P.path === "/api/x402/x402-price-anchor-fit", "price: path");
ok(P.priceAtomic === 2000, "price: price 0.002");
ok(P.description.startsWith("Use when "), "price: Use-when first");
ok(P.description.includes("x402-price-anchor-fit"), "price: slug in description");
ok(P.description.length <= 500, "price: description <= 500");
ok(P.description.endsWith("Deterministic math, no account, $0.002 on Base."), "price: price suffix");

const qP = { your_price_usd: "0.001", calls_expected_monthly: "20000" };
const vP = P.validate(qP);
ok(vP.ok, "price: valid query passes");
const rP = P.run(vP.value);
ok(rP.verdict === "raise_to_band", "price: under median with gap -> raise_to_band");
ok(rP.market_median === 0.002 && rP.market_p90 === 0.005, "price: band values");
ok(rP.snapshot_tools === 634 && rP.snapshot_date === "2026-12-20", "price: snapshot anchor");
ok(rP.projected_mrr_usd === 20 && rP.projected_mrr_at_median === 40, "price: mrr math");
ok(Array.isArray(rP.checks) && rP.checks.length === 5, "price: 5 checks");
ok(Math.abs((rP.projected_mrr_at_median - rP.projected_mrr_usd) - 20) < 1e-9, "price: gap math");

const vP2 = P.validate({ ...qP, calls_expected_monthly: "30" });
ok(P.run(vP2.value).verdict === "distribution_first", "price: tiny volume -> distribution_first");
const vP3 = P.validate({ ...qP, your_price_usd: "0.02" });
ok(P.run(vP3.value).verdict === "justify_premium_or_cut", "price: above p90 -> justify_or_cut");
const vP4 = P.validate({ ...qP, your_price_usd: "0.003" });
ok(P.run(vP4.value).verdict === "hold_and_measure", "price: in band -> hold_and_measure");
ok(!P.validate({ ...qP, your_price_usd: "0" }).ok, "price: zero price rejected");
ok(!P.validate({ ...qP, calls_expected_monthly: "1.5" }).ok, "price: non-integer calls rejected");
ok(!P.validate({ your_price_usd: "0.002" }).ok, "price: missing params rejected");
for (const f of ["snapshot_date", "money_note", "action", "headline", "formula_note"]) {
  ok(typeof rP[f] === "string" && rP[f].length > 5, `price: output field ${f}`);
}
ok(/634 priced tools/.test(rP.formula_note), "price: data anchor cited");
ok(/SettleGrid/.test(rP.formula_note), "price: external anchor cited");

// ---- budget planner ----
const B = x402AgentBudgetPlannerTool;
ok(B.slug === "x402-agent-budget-planner", "budget: slug");
ok(B.path === "/api/x402/x402-agent-budget-planner", "budget: path");
ok(B.priceAtomic === 2000, "budget: price 0.002");
ok(B.description.startsWith("Use when "), "budget: Use-when first");
ok(B.description.includes("x402-agent-budget-planner"), "budget: slug in description");
ok(B.description.length <= 500, "budget: description <= 500");
ok(B.description.endsWith("Deterministic math, no account, $0.002 on Base."), "budget: price suffix");

const qB = { monthly_budget_usd: "10", avg_calls_per_task: "40", tools_per_task: "3" };
const vB = B.validate(qB);
ok(vB.ok, "budget: valid query passes");
const rB = B.run(vB.value);
ok(rB.calls_needed_per_task === 120, "budget: calls math");
ok(rB.calls_affordable_median === 5000, "budget: affordable math");
ok(rB.calls_affordable_p90 === 2000, "budget: p90 math");
ok(rB.tasks_per_month === 41, "budget: tasks math");
ok(rB.tasks_per_day === 1.3, "budget: daily rate rounding");
ok(rB.verdict === "raise_budget_or_slim_tools", "budget: starved -> raise_budget_or_slim_tools");
ok(Array.isArray(rB.checks) && rB.checks.length === 5, "budget: 5 checks");

const vB2 = B.validate({ ...qB, monthly_budget_usd: "60" });
const rB2 = B.run(vB2.value);
ok(rB2.tasks_per_month === 250 && rB2.tasks_per_day === 8.3, "budget: tight band math");
ok(rB2.verdict === "lean_ok", "budget: tight -> lean_ok");
const vB3 = B.validate({ ...qB, monthly_budget_usd: "200" });
ok(B.run(vB3.value).verdict === "room_for_premium_tools", "budget: healthy -> premium mix");
ok(!B.validate({ ...qB, avg_calls_per_task: "0" }).ok, "budget: zero calls/task rejected");
ok(!B.validate({ ...qB, tools_per_task: "2.5" }).ok, "budget: non-integer tools rejected");
ok(!B.validate({ monthly_budget_usd: "10" }).ok, "budget: missing params rejected");
for (const f of ["money_note", "action", "headline", "formula_note"]) {
  ok(typeof rB[f] === "string" && rB[f].length > 5, `budget: output field ${f}`);
}
ok(/median \$0\.002/.test(rB.formula_note), "budget: data anchor cited");
ok(/99\.6%/.test(rB.formula_note), "budget: USDC anchor cited");

console.log(`passed: ${passed}, failed: ${failed}`);
if (failed > 0) process.exit(1);
