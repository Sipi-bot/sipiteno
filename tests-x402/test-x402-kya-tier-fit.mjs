// tests-x402/test-x402-kya-tier-fit.mjs
import { kyaTierFitTool as t } from "../api/_lib/x402tools/x402-kya-tier-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-kya-tier-fit");
ok("path", t.path === "/api/x402/x402-kya-tier-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("revenue 30000", r.revenue_usd_month === 30000);
ok("4 tiers", r.tiers.length === 4);
ok("best kya_light", r.best_tier === "kya_light");
ok("net_per_tx 4.91", r.net_per_tx === 4.91);
ok("savings 660", r.savings_vs_anonymous_usd_month === 660);
ok("headline", r.headline.includes("$4.91/tx") && r.headline.includes("kya_light"));
ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));

// tiny transactions: verification cost exceeds transaction value -> anonymous wins
const tiny = t.run(t.validate({ avg_transaction_usd: 0.10, transactions_per_day: 5000, anon_fraud_loss_pct: 10, kyc_cost_per_check_usd: 0.33 }).value);
ok("tiny best anonymous", tiny.best_tier === "anonymous");

// zero fraud: anonymous still wins (no verify cost)
const clean = t.run(t.validate({ avg_transaction_usd: 5, transactions_per_day: 200, anon_fraud_loss_pct: 0, kyc_cost_per_check_usd: 0.33 }).value);
ok("clean best anonymous", clean.best_tier === "anonymous");

// huge transactions + heavy fraud: full_kyc wins
const big = t.run(t.validate({ avg_transaction_usd: 500, transactions_per_day: 20, anon_fraud_loss_pct: 15, kyc_cost_per_check_usd: 0.33 }).value);
ok("big best full_kyc", big.best_tier === "full_kyc");

// session_bound band: kya_light too expensive at small tx, fraud moderate
const mid = t.run(t.validate({ avg_transaction_usd: 0.5, transactions_per_day: 4000, anon_fraud_loss_pct: 6, kyc_cost_per_check_usd: 0.33 }).value);
ok("mid session_bound", mid.best_tier === "session_bound"); // anon 0.47, session 0.49-0.01=0.48, kya 0.488-0.05=0.438

// example matches outputExample
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// validate errors
ok("missing", t.validate({}).ok === false);
ok("int check", t.validate({ ...t.exampleQuery, transactions_per_day: 1.5 }).error === "bad_transactions_per_day");
ok("fraud >100", t.validate({ ...t.exampleQuery, anon_fraud_loss_pct: 120 }).ok === false);
ok("kyc min", t.validate({ ...t.exampleQuery, kyc_cost_per_check_usd: 0 }).ok === false);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
