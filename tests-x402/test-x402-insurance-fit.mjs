
import { computeExposure, insuranceFitTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-insurance-fit.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

// 0.05 USDC * 500 calls/day * 365 * 3% = 273.75 USDC/yr, 5475 claims
const e1 = computeExposure({ price_usdc: 0.05, calls_per_day: 500, refund_rate_pct: 3 });
check("ok", e1.ok === true);
check("exposure value", e1.annual_refund_exposure === 273.75);
check("claims value", e1.expected_claims === 5475);
check("self_insure", e1.verdict === "self_insure");
check("4 decimals max", e1.annual_refund_exposure === Math.round(e1.annual_refund_exposure * 10000) / 10000);
check("annual calls", e1.annual_calls === 182500);

// high exposure -> insure_worthwhile
const e2 = computeExposure({ price_usdc: 5, calls_per_day: 2000, refund_rate_pct: 5 });
// 2000*365*0.05*5 = 182500 USDC
check("high exposure", e2.annual_refund_exposure === 182500);
check("insure_worthwhile", e2.verdict === "insure_worthwhile");
check("worst month proxy", e2.worst_month_exposure === Math.round((182500 / 12) * 2 * 10000) / 10000);

// tiny endpoint -> negligible
const e3 = computeExposure({ price_usdc: 0.001, calls_per_day: 10, refund_rate_pct: 1 });
// 10*365*0.01*0.001 = 0.0365
check("negligible", e3.verdict === "negligible");
check("tiny exposure", e3.annual_refund_exposure === 0.0365);

// rounding to 4 decimals
const e4 = computeExposure({ price_usdc: 0.0003, calls_per_day: 137, refund_rate_pct: 2.7 });
check("rounded claims", e4.expected_claims === Math.round(137 * 365 * 0.027 * 10000) / 10000);
check("rounded exposure", e4.annual_refund_exposure === Math.round(137 * 365 * 0.027 * 0.0003 * 10000) / 10000);

// invalid inputs
check("bad price", computeExposure({ price_usdc: -1, calls_per_day: 10, refund_rate_pct: 1 }).error === "price_must_be_positive_number");
check("bad calls", computeExposure({ price_usdc: 1, calls_per_day: -5, refund_rate_pct: 1 }).error === "calls_per_day_must_be_non_negative");
check("bad rate high", computeExposure({ price_usdc: 1, calls_per_day: 10, refund_rate_pct: 101 }).error === "refund_rate_pct_out_of_range");
check("bad rate neg", computeExposure({ price_usdc: 1, calls_per_day: 10, refund_rate_pct: -1 }).error === "refund_rate_pct_out_of_range");

// zero-rate edge: 0 exposure -> negligible
const e5 = computeExposure({ price_usdc: 1, calls_per_day: 100, refund_rate_pct: 0 });
check("zero rate", e5.expected_claims === 0 && e5.annual_refund_exposure === 0 && e5.verdict === "negligible");

// thresholds surfaced
check("thresholds shown", e1.thresholds.negligible_below === 50 && e1.thresholds.insure_above === 1000);

// determinism
check("deterministic", JSON.stringify(computeExposure({ price_usdc: 1, calls_per_day: 10, refund_rate_pct: 1 })) === JSON.stringify(computeExposure({ price_usdc: 1, calls_per_day: 10, refund_rate_pct: 1 })));

check("slug", insuranceFitTool.slug === "x402-insurance-fit");
check("desc slug", insuranceFitTool.description.includes("x402-insurance-fit"));
check("desc <= 500", insuranceFitTool.description.length <= 500);
check("priceAtomic", insuranceFitTool.priceAtomic === 2000);
check("bad price v", insuranceFitTool.validate({ price_usdc: 0, calls_per_day: 10, refund_rate_pct: 1 })?.error === "price_must_be_positive_number");
check("bad rate v", insuranceFitTool.validate({ price_usdc: 1, calls_per_day: 10, refund_rate_pct: 200 })?.error === "refund_rate_pct_out_of_range");
check("ok v", insuranceFitTool.validate({ price_usdc: 0.05, calls_per_day: 500, refund_rate_pct: 3 })?.ok === true);

const run1 = await insuranceFitTool.run({ price_usdc: 5, calls_per_day: 2000, refund_rate_pct: 5 });
check("run ok", run1.ok === true);
check("run verdict", run1.result.verdict === "insure_worthwhile");
check("run notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await insuranceFitTool.run({ price_usdc: 0.05, calls_per_day: 500, refund_rate_pct: 3 });
check("run self_insure", run2.result.verdict === "self_insure");
const run3 = await insuranceFitTool.run({ price_usdc: 0.001, calls_per_day: 5, refund_rate_pct: 0.5 });
check("run negligible", run3.result.verdict === "negligible");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
