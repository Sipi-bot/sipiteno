// tests-x402/test-x402-wallet-fund-fit.mjs
import { walletFundFitTool as t } from "../api/_lib/x402tools/x402-wallet-fund-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-wallet-fund-fit");
ok("path", t.path === "/api/x402/x402-wallet-fund-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("card cost 7.5", r.card_wallet_cost_usd_month === 7.5);
ok("key loss 0.83", r.expected_key_loss_usd_month === 0.83);
ok("gas 0.3", r.gas_usd_month === 0.3);
ok("self cost 1.13", r.self_custody_cost_usd_month === 1.13);
ok("savings 6.37", r.savings_usd_month === 6.37);
ok("verdict self_custody", r.verdict === "self_custody");
ok("headline", r.headline.includes("$7.5/mo") && r.headline.includes("self_custody"));
ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// high key loss risk -> card wallet even though self-custody cheaper
const risky = t.run(t.validate({ ...t.exampleQuery, annual_key_loss_risk_pct: 20 }).value);
ok("risky card_wallet", risky.verdict === "card_wallet");
ok("risky self cost 8.63", risky.self_custody_cost_usd_month === 8.63);

// high card fee with low risk -> self_custody
const toll = t.run(t.validate({ ...t.exampleQuery, card_wallet_fee_pct: 5 }).value);
ok("high toll self_custody", toll.verdict === "self_custody");

// equal costs -> card_wallet (risk=0 makes self cheaper at 0 fee; use fee 0 both, gas 0, risk 0)
const equal = t.run(t.validate({ ...t.exampleQuery, card_wallet_fee_pct: 0, self_custody_gas_usd_per_call: 0, annual_key_loss_risk_pct: 0 }).value);
ok("both zero -> card_wallet", equal.verdict === "card_wallet");
ok("equal savings 0", equal.savings_usd_month === 0);

// validate errors
ok("missing", t.validate({}).ok === false);
ok("int calls", t.validate({ ...t.exampleQuery, calls_per_month: 2.5 }).error === "bad_calls_per_month");
ok("risk >100", t.validate({ ...t.exampleQuery, annual_key_loss_risk_pct: 101 }).ok === false);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
