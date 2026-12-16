// tests-x402/test-x402-chain-fit.mjs - #601: grade accepting x402 on a new
// chain (shibarium launch Dec 16 2026, custom chains). Hand math checked
// against the tool; convention: when hand math disagrees, suspect the hand.
import { x402ChainFitTool } from "../api/_lib/x402tools/x402-chain-fit.mjs";

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

const Q = { chain: "shibarium", expected_chain_revenue_usd_month: "500", integration_cost_usd: "600", launch_horizon_months: "3", weeks_live: "0", facilitator_mode: "proxy" };

// --- validation ---
for (const [label, bad, err] of [
  ["missing chain", { ...Q, chain: undefined }, "missing_chain"],
  ["bad chain enum", { ...Q, chain: "solana" }, "bad_chain"],
  ["missing revenue", { ...Q, expected_chain_revenue_usd_month: undefined }, "missing_expected_chain_revenue_usd_month"],
  ["zero revenue", { ...Q, expected_chain_revenue_usd_month: "0" }, "bad_expected_chain_revenue_usd_month"],
  ["missing cost", { ...Q, integration_cost_usd: "" }, "missing_integration_cost_usd"],
  ["fractional horizon", { ...Q, launch_horizon_months: "2.5" }, "bad_launch_horizon_months"],
  ["negative weeks", { ...Q, weeks_live: "-1" }, "bad_weeks_live"],
  ["bad facilitator", { ...Q, facilitator_mode: "trusted" }, "bad_facilitator_mode"],
]) {
  const v = x402ChainFitTool.validate(bad);
  ok(`validate rejects ${label} -> ${err}`, !v.ok && v.error === err);
}
ok("validate accepts the example query", x402ChainFitTool.validate(Q).ok);
ok("validate accepts custom chain", x402ChainFitTool.validate({ ...Q, chain: "custom", weeks_live: "10" }).ok);

// --- happy path math (hand-checked): shibarium, $500/mo, $600 cost, 3mo horizon ---
const v1 = x402ChainFitTool.validate(Q).value;
const r1 = x402ChainFitTool.run(v1);
ok("net = expected (no settlement fee)", r1.chains[1].net_usd_month === 500);
ok("payback = 600/500 = 1.2", r1.chains[1].payback_months === 1.2);
ok("evidence penalty = 1 (0 weeks live)", r1.chains[1].evidence_penalty_months === 1);
ok("proxy facilitator risk = 0", r1.chains[1].facilitator_risk_months === 0);
ok("effective = 1.2 + 1 + 0 = 2.2", r1.effective_payback_months === 2.2);
ok("verdict pilot_prep (2.2 <= 2x3, capped under 4 weeks)", r1.verdict === "pilot_prep");
ok("unproven chain status flagged", r1.chains[1].status === "unproven_demand");
ok("baseline row present and zero-effort", r1.chains[0].chain === "your_base_chain" && r1.chains[0].verdict === "your_baseline" && r1.chains[0].payback_months === 0);
ok("baseline floor = max(4x500,100) = 2000", r1.base_revenue_usd_month === 2000);
ok("headline carries numbers", /500\/mo.*600 integration.*2\.2 mo.*pilot_prep/.test(r1.headline));
ok("shibarium money_note cites zero agent volume", /no evidence agents are buying/.test(r1.money_note));
ok("action says wait for 30 days of volume", /30 days of real agent-paid volume/.test(r1.action));

// --- adopt path: proven custom chain, fast payback ---
const v2 = x402ChainFitTool.validate({ ...Q, chain: "custom", expected_chain_revenue_usd_month: "2000", integration_cost_usd: "300", launch_horizon_months: "6", weeks_live: "26", facilitator_mode: "proxy" }).value;
const r2 = x402ChainFitTool.run(v2);
ok("custom proven: no evidence penalty", r2.chains[1].evidence_penalty_months === 0);
ok("custom proven: payback 300/2000 = 0.2", r2.chains[1].payback_months === 0.2);
ok("custom proven: adopt_now", r2.verdict === "adopt_now");

// --- self_host adds 0.5 ---
const v3 = x402ChainFitTool.validate({ ...Q, chain: "custom", expected_chain_revenue_usd_month: "2000", integration_cost_usd: "300", launch_horizon_months: "6", weeks_live: "26", facilitator_mode: "self_host" }).value;
const r3 = x402ChainFitTool.run(v3);
ok("self_host risk = 0.5", r3.chains[1].facilitator_risk_months === 0.5);
ok("self_host effective = 0.7", r3.effective_payback_months === 0.7);
ok("self_host still adopt_now under 6-mo horizon", r3.verdict === "adopt_now");

// --- watch path: unproven chain, weak payback ---
const v4 = x402ChainFitTool.validate({ ...Q, expected_chain_revenue_usd_month: "50", integration_cost_usd: "5000", launch_horizon_months: "2" }).value;
const r4 = x402ChainFitTool.run(v4);
ok("weak math + unproven -> watch", r4.verdict === "watch");

// --- base chain is always in ---
const v5 = x402ChainFitTool.validate({ ...Q, chain: "base", weeks_live: "60" }).value;
const r5 = x402ChainFitTool.run(v5);
ok("base verdict adopt_now", r5.verdict === "adopt_now");
ok("base money_note is the demand-center note", /demand center/.test(r5.money_note));

// --- determinism + schema + JSON shape ---
ok("deterministic", JSON.stringify(x402ChainFitTool.run(v1)) === JSON.stringify(r1));
const keys = Object.keys(r1);
for (const k of x402ChainFitTool.outputSchema.required) ok(`output has ${k}`, keys.includes(k));
ok("outputExample matches run (payback)", x402ChainFitTool.outputExample.chains[1].payback_months === r1.chains[1].payback_months);
ok("outputExample matches run (verdict)", x402ChainFitTool.outputExample.verdict === r1.verdict);
ok("outputExample matches run (headline)", x402ChainFitTool.outputExample.headline === r1.headline);
ok("tool registered price 0.002", x402ChainFitTool.priceAtomic === 2000 && x402ChainFitTool.priceLabel === "0.002");
ok("JSON roundtrip of full output", (() => { try { return JSON.parse(JSON.stringify(r1)).chain === "shibarium"; } catch { return false; } })());

console.log(`chain-fit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
