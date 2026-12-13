
import { computeChargebackRisk, chargebackRiskTool, CHARGEBACK_MODEL_VERSION } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-chargeback-risk.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const e1 = computeChargebackRisk({ price_usdc: 0.002, refund_rate_pct: 3, calls_per_day: 500 });
check("ok", e1.ok === true);
check("annual calls", e1.annual_calls === 182500);
check("expected claims", e1.expected_claims === 5475);
check("exposure math", e1.annual_refund_exposure === 10.95);
check("worst month", e1.worst_month_exposure === 1.825);
check("verdict manageable", e1.verdict === "cb_manageable");
check("thresholds shown", e1.thresholds.negligible_below === 10 && e1.thresholds.critical_above === 5000);
check("model version", e1.model_version === "cr.v1");

const e2 = computeChargebackRisk({ price_usdc: 0.002, refund_rate_pct: 3, calls_per_day: 400 });
check("negligible below ceiling", e2.verdict === "cb_negligible" && e2.annual_refund_exposure === 8.76);
const e3 = computeChargebackRisk({ price_usdc: 1, refund_rate_pct: 10, calls_per_day: 1 });
check("manageable above ceiling", e3.verdict === "cb_manageable" && e3.annual_refund_exposure === 36.5);
const e4 = computeChargebackRisk({ price_usdc: 1, refund_rate_pct: 10, calls_per_day: 100 });
check("serious band", e4.verdict === "cb_serious" && e4.annual_refund_exposure === 3650);
const e5 = computeChargebackRisk({ price_usdc: 1, refund_rate_pct: 10, calls_per_day: 13 });
check("manageable under serious floor", e5.verdict === "cb_manageable" && e5.annual_refund_exposure === 474.5);
const e6 = computeChargebackRisk({ price_usdc: 5, refund_rate_pct: 50, calls_per_day: 3000 });
check("critical band", e6.verdict === "cb_critical" && e6.annual_refund_exposure >= 5000);
const e7 = computeChargebackRisk({ price_usdc: 1, refund_rate_pct: 0, calls_per_day: 100000 });
check("zero rate zero exposure", e7.expected_claims === 0 && e7.annual_refund_exposure === 0 && e7.verdict === "cb_negligible");
const e8 = computeChargebackRisk({ price_usdc: 1, refund_rate_pct: 100, calls_per_day: 10 });
check("hundred rate full exposure", e8.expected_claims === 3650 && e8.annual_refund_exposure === 3650 && e8.verdict === "cb_serious");

const bad1 = computeChargebackRisk({ price_usdc: 0, refund_rate_pct: 3, calls_per_day: 100 });
check("bad price", bad1.ok === false && bad1.error === "price_out_of_range");
const bad2 = computeChargebackRisk({ price_usdc: 0.002, refund_rate_pct: 101, calls_per_day: 100 });
check("bad rate", bad2.ok === false && bad2.error === "refund_rate_out_of_range");
const bad3 = computeChargebackRisk({ price_usdc: 0.002, refund_rate_pct: 3, calls_per_day: 0 });
check("bad calls", bad3.ok === false && bad3.error === "calls_out_of_range");

check("CHARGEBACK_MODEL_VERSION", CHARGEBACK_MODEL_VERSION === "cr.v1");
check("slug", chargebackRiskTool.slug === "x402-chargeback-risk");
check("path", chargebackRiskTool.path === "/api/x402/x402-chargeback-risk");
check("desc slug", chargebackRiskTool.description.includes("x402-chargeback-risk"));
check("desc <= 500", chargebackRiskTool.description.length <= 500);
check("required empty", Array.isArray(chargebackRiskTool.required) && chargebackRiskTool.required.length === 0);
check("bad price validate", chargebackRiskTool.validate({ price_usdc: 2000, refund_rate_pct: 3, calls_per_day: 100 })?.error === "price_out_of_range");
check("bad rate validate", chargebackRiskTool.validate({ price_usdc: 0.002, refund_rate_pct: -1, calls_per_day: 100 })?.error === "refund_rate_out_of_range");
check("bad calls validate", chargebackRiskTool.validate({ price_usdc: 0.002, refund_rate_pct: 3 })?.error === "calls_out_of_range");
check("ok validate", chargebackRiskTool.validate({ price_usdc: "0.002", refund_rate_pct: "3", calls_per_day: "500" })?.ok === true);

const run1 = await chargebackRiskTool.run({ price_usdc: 0.002, refund_rate_pct: 3, calls_per_day: 500 });
check("run ok", run1.ok === true && run1.result.mode === "model");
check("run verdict", run1.result.verdict === "cb_manageable");
check("run notes", typeof run1.result.source_note === "string" && run1.result.source_note.includes("TechCrunch Disrupt 2026") && run1.result.context_note.includes("x402-refund-sla"));
const run2 = await chargebackRiskTool.run({ price_usdc: 5, refund_rate_pct: 50, calls_per_day: 3000 });
check("run critical headline", run2.result.verdict === "cb_critical" && run2.result.headline.startsWith("cb_critical"));
const run3 = await chargebackRiskTool.run({ price_usdc: 0.002, refund_rate_pct: 3, calls_per_day: 100 });
check("run negligible headline", run3.result.verdict === "cb_negligible" && run3.result.headline.startsWith("cb_negligible"));

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
