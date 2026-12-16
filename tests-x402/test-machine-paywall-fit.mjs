// tests-x402/test-machine-paywall-fit.mjs — offline checks
import { machinePaywallFitTool } from "../api/_lib/x402tools/x402-machine-paywall-fit.mjs";

const t = machinePaywallFitTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-machine-paywall-fit");
ok("path", t.path === "/api/x402/x402-machine-paywall-fit");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-machine-paywall-fit") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("infra 50", res.infra_month_usd === 50);
ok("paid requests 2M", res.paid_requests_month === 2000000);
ok("revenue 100", res.paywall_revenue_month_usd === 100);
ok("profit 85", res.paywall_profit_month_usd === 85);
ok("add_paywall verdict", res.verdict === "add_paywall");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("pay_share_pct"));
// tune_price: profit positive but under 30% of infra bill (infra 50 -> 30% = 15; profit 14)
ok("tune_price verdict", t.run({ agent_requests_month: 5000000, infra_cost_per_1000_usd: 0.01, price_per_1000_usd: 0.0145, pay_share_pct: 40, overhead_usd_month: 15 }).verdict === "tune_price");
// keep_free: profit <= 0 (overhead eats revenue)
ok("keep_free verdict", t.run({ agent_requests_month: 5000000, infra_cost_per_1000_usd: 0.01, price_per_1000_usd: 0.05, pay_share_pct: 40, overhead_usd_month: 150 }).verdict === "keep_free");
// boundary: profit exactly 0 -> keep_free (not strict >)
ok("boundary profit exactly 0 is keep_free", t.run({ agent_requests_month: 5000000, infra_cost_per_1000_usd: 0.01, price_per_1000_usd: 0.05, pay_share_pct: 40, overhead_usd_month: 100 }).verdict === "keep_free");
// boundary profit exactly 30% of infra (15 = 0.3x50) -> not strict < -> add_paywall
ok("boundary profit exactly 30% of infra is add_paywall", t.run({ agent_requests_month: 5000000, infra_cost_per_1000_usd: 0.01, price_per_1000_usd: 0.015, pay_share_pct: 40, overhead_usd_month: 15 }).verdict === "add_paywall");
// just under: price 0.0149 -> revenue 29.8 -> profit 14.8 < 15 -> tune_price
ok("boundary profit just under 30% is tune_price", t.run({ agent_requests_month: 5000000, infra_cost_per_1000_usd: 0.01, price_per_1000_usd: 0.0149, pay_share_pct: 40, overhead_usd_month: 15 }).verdict === "tune_price");
// zero traffic: no division blowup
const zero = t.run({ agent_requests_month: 0, infra_cost_per_1000_usd: 0, price_per_1000_usd: 0, pay_share_pct: 0, overhead_usd_month: 0 });
ok("zero traffic keep_free", zero.verdict === "keep_free" && zero.infra_month_usd === 0 && zero.paywall_profit_month_usd === 0);
ok("bad share 101 rejected", t.validate({ agent_requests_month: 1, infra_cost_per_1000_usd: 1, price_per_1000_usd: 1, pay_share_pct: 101, overhead_usd_month: 1 }).ok === false);
ok("fractional requests rejected", t.validate({ agent_requests_month: 1.5, infra_cost_per_1000_usd: 1, price_per_1000_usd: 1, pay_share_pct: 0, overhead_usd_month: 1 }).ok === false);
ok("negative overhead rejected", t.validate({ agent_requests_month: 1, infra_cost_per_1000_usd: 1, price_per_1000_usd: 1, pay_share_pct: 0, overhead_usd_month: -1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
