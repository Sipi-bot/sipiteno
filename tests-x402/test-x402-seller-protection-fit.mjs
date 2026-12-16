// tests-x402/test-x402-seller-protection-fit.mjs
import { sellerProtectionFitTool as t } from "../api/_lib/x402tools/x402-seller-protection-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-seller-protection-fit");
ok("path", t.path === "/api/x402/x402-seller-protection-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("exposure 184.8", r.exposure_usd_month === 184.8);
ok("liability 1.0", r.liability_share === 1);
ok("eff rate 1.2", r.effective_dispute_rate_pct === 1.2);
ok("verdict unprotected", r.verdict === "unprotected_agentic_orders");
ok("savings 184.8", r.x402_savings_usd_month === 184.8);
ok("headline", r.headline.includes("$184.8/mo") && r.headline.includes("unprotected_agentic_orders"));

// identity verified halves the effective rate
const idv = t.run(t.validate({ ...t.exampleQuery, agent_identity_verified: "yes" }).value);
ok("idv eff 0.6", idv.effective_dispute_rate_pct === 0.6);
ok("idv exposure 92.4", idv.exposure_usd_month === 92.4);

// card network partial liability 0.6
const card = t.run(t.validate({ ...t.exampleQuery, payment_rail: "card_network" }).value);
ok("card liability 0.6", card.liability_share === 0.6);
ok("card exposure 110.88", card.exposure_usd_month === 110.88);
ok("card verdict partial", card.verdict === "partial_protection");

// x402 zero exposure
const x = t.run(t.validate({ ...t.exampleQuery, payment_rail: "x402_usdc" }).value);
ok("x402 exposure 0", x.exposure_usd_month === 0);
ok("x402 verdict zero", x.verdict === "zero_chargeback");
ok("x402 savings full 184.8", x.x402_savings_usd_month === 184.8);

ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// validate errors
ok("missing rail", t.validate({}).error === "missing_payment_rail");
ok("bad rail", t.validate({ ...t.exampleQuery, payment_rail: "venmo" }).error === "bad_payment_rail");
ok("bad yn", t.validate({ ...t.exampleQuery, digital_delivery: "maybe" }).error === "bad_digital_delivery");
ok("bad int", t.validate({ ...t.exampleQuery, monthly_agent_orders: 2.5 }).error === "bad_monthly_agent_orders");

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
