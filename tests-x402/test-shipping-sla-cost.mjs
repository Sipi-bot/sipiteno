// tests-x402/test-shipping-sla-cost.mjs — offline checks for x402-shipping-sla-cost
import { shippingSlaCost, slaVerdict, shippingSlaCostTool } from "../api/_lib/x402tools/x402-shipping-sla-cost.mjs";

const base = {
  orders_per_month: 3000,
  avg_order_value_usd: 85,
  late_delivery_pct: 1.2,
  sla_credit_pct: 10,
  churn_from_late_pct: 4,
  clv_usd: 120,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", shippingSlaCostTool.slug === "x402-shipping-sla-cost");
ok("path", shippingSlaCostTool.path === "/api/x402/x402-shipping-sla-cost");
ok("priceAtomic", shippingSlaCostTool.priceAtomic === 2000);
ok("priceLabel", shippingSlaCostTool.priceLabel === "0.002");
ok("description length <= 500", shippingSlaCostTool.description.length <= 500);
ok("description has slug", shippingSlaCostTool.description.includes("x402-shipping-sla-cost"));
ok("required triple", shippingSlaCostTool.required.length === 3 && shippingSlaCostTool.required.includes("orders_per_month") && shippingSlaCostTool.required.includes("avg_order_value_usd") && shippingSlaCostTool.required.includes("late_delivery_pct"));
ok("exampleQuery all strings", Object.values(shippingSlaCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing orders", shippingSlaCostTool.validate({}).error === "ORDERS_PER_MONTH_REQUIRED");
ok("blank orders", shippingSlaCostTool.validate({ orders_per_month: " " }).error === "ORDERS_PER_MONTH_REQUIRED");
ok("orders zero", shippingSlaCostTool.validate({ ...base, orders_per_month: 0 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("orders negative", shippingSlaCostTool.validate({ ...base, orders_per_month: -10 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("orders non-integer", shippingSlaCostTool.validate({ ...base, orders_per_month: 2.5 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing aov", shippingSlaCostTool.validate({ orders_per_month: 100 }).error === "AVG_ORDER_VALUE_USD_REQUIRED");
ok("aov zero", shippingSlaCostTool.validate({ ...base, avg_order_value_usd: 0 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", shippingSlaCostTool.validate({ ...base, avg_order_value_usd: -5 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("missing late pct", shippingSlaCostTool.validate({ orders_per_month: 100, avg_order_value_usd: 85 }).error === "LATE_DELIVERY_PCT_REQUIRED");
ok("late pct negative", shippingSlaCostTool.validate({ ...base, late_delivery_pct: -1 }).error === "LATE_DELIVERY_PCT_INVALID (NUMBER 0-100)");
ok("late pct over 100", shippingSlaCostTool.validate({ ...base, late_delivery_pct: 101 }).error === "LATE_DELIVERY_PCT_INVALID (NUMBER 0-100)");
ok("credit pct over 100", shippingSlaCostTool.validate({ ...base, sla_credit_pct: 120 }).error === "SLA_CREDIT_PCT_INVALID (NUMBER 0-100)");
ok("credit pct negative", shippingSlaCostTool.validate({ ...base, sla_credit_pct: -5 }).error === "SLA_CREDIT_PCT_INVALID (NUMBER 0-100)");
ok("churn pct over 100", shippingSlaCostTool.validate({ ...base, churn_from_late_pct: 150 }).error === "CHURN_FROM_LATE_PCT_INVALID (NUMBER 0-100)");
ok("clv zero", shippingSlaCostTool.validate({ ...base, clv_usd: 0 }).error === "CLV_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", shippingSlaCostTool.validate(base).ok === true);
ok("strings coerced", shippingSlaCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.orders_per_month === 3000);

// defaults
const defaults = shippingSlaCostTool.validate({ orders_per_month: "1000", avg_order_value_usd: "50", late_delivery_pct: "2" }).value;
ok("default credit 10", defaults.sla_credit_pct === 10);
ok("default churn 4", defaults.churn_from_late_pct === 4);
ok("default clv 120", defaults.clv_usd === 120);

// hand fixture: 3000 x 85 = 255000 revenue; late r2(3000*1.2/100)=36;
// credit r2(36*85*0.10)=306; churn r2(36*0.04*120)=172.8; total 478.8;
// pct r4(478.8/255000*100)=0.1878 -> within_tolerance
const r = shippingSlaCost(base);
ok("late_orders 36", r.late_orders === 36);
ok("credit_cost 306", r.credit_cost === 306);
ok("churn_revenue_loss 172.8", r.churn_revenue_loss === 172.8);
ok("total_monthly_cost 478.8", r.total_monthly_cost === 478.8);
ok("cost_pct_of_revenue 0.1878", r.cost_pct_of_revenue === 0.1878);
ok("fixture verdict within_tolerance", r.verdict === "within_tolerance");
ok("money_note tolerable", r.money_note.includes("tolerable"));
ok("rerun_trigger present", typeof r.rerun_trigger === "string" && r.rerun_trigger.length > 20);

// rounding fixture: 700 orders, aov 41.33, late 3.7% -> late r2(25.9)=25.9;
// revenue r2(28931)=28931; credit r2(25.9*41.33*0.1)=107.04; churn r2(25.9*0.04*120)=124.32; total 231.36
const rounding = shippingSlaCost({ orders_per_month: 700, avg_order_value_usd: 41.33, late_delivery_pct: 3.7 });
ok("rounding late_orders", rounding.late_orders === 25.9);
ok("rounding credit_cost", rounding.credit_cost === 107.04);
ok("rounding churn_revenue_loss", rounding.churn_revenue_loss === 124.32);
ok("rounding total", rounding.total_monthly_cost === 231.36);
ok("rounding pct r4", rounding.cost_pct_of_revenue === 0.7997);

// renegotiate_sla band (2-5%)
const renegotiate = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 25, churn_from_late_pct: 4, clv_usd: 120 });
ok("renegotiate pct in band", renegotiate.cost_pct_of_revenue > 2 && renegotiate.cost_pct_of_revenue < 5);
ok("renegotiate verdict", renegotiate.verdict === "renegotiate_sla");
ok("renegotiate money_note", renegotiate.money_note.includes("renegotiation"));

// verdict boundaries at exactly 5% and exactly 2%
// 100 orders, aov 100, late 10%, credit 10%, churn 20%, clv 200:
// late 10; credit 100; churn 10*0.2*200=400; total 500 on 10000 = 5% exactly -> renegotiate
const at5 = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 10, churn_from_late_pct: 20, clv_usd: 200 });
ok("boundary 5 pct value", at5.cost_pct_of_revenue === 5);
ok("boundary 5 renegotiate", at5.verdict === "renegotiate_sla");
// just above 5%: credit 50.1 -> credit 501 -> 5.01% -> fix_carrier
const above5 = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 50.1, churn_from_late_pct: 0, clv_usd: 120 });
ok("boundary just above 5 fix_carrier", above5.cost_pct_of_revenue === 5.01 && above5.verdict === "fix_carrier");
// exactly 2%: credit 20% -> 200 on 10000 -> renegotiate
const at2 = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 20, churn_from_late_pct: 0, clv_usd: 120 });
ok("boundary 2 pct value", at2.cost_pct_of_revenue === 2);
ok("boundary 2 renegotiate", at2.verdict === "renegotiate_sla");
// just under 2%: credit 19.9% -> 199 -> 1.99% -> within_tolerance
const under2 = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 19.9, churn_from_late_pct: 0, clv_usd: 120 });
ok("boundary just under 2 within_tolerance", under2.cost_pct_of_revenue === 1.99 && under2.verdict === "within_tolerance");
// clearly above 5%: churn 100% -> late customers all churn at clv 120
const fix = shippingSlaCost({ orders_per_month: 100, avg_order_value_usd: 100, late_delivery_pct: 10, sla_credit_pct: 50, churn_from_late_pct: 100, clv_usd: 120 });
ok("fix_carrier pct over 5", fix.cost_pct_of_revenue === 17);
ok("fix_carrier verdict", fix.verdict === "fix_carrier");
ok("fix_carrier money_note", fix.money_note.includes("carrier contract"));

// zero late guard: 0% late -> zero costs, no NaN, within_tolerance
const zero = shippingSlaCost({ ...base, late_delivery_pct: 0 });
ok("zero late_orders", zero.late_orders === 0);
ok("zero credit_cost", zero.credit_cost === 0);
ok("zero churn_revenue_loss", zero.churn_revenue_loss === 0);
ok("zero total", zero.total_monthly_cost === 0);
ok("zero pct", zero.cost_pct_of_revenue === 0);
ok("zero verdict within_tolerance", zero.verdict === "within_tolerance");
ok("zero no NaN", Object.values(zero).every((v) => typeof v !== "number" || Number.isFinite(v)));

// pure slaVerdict boundaries
ok("verdict 5 exactly renegotiate", slaVerdict(5) === "renegotiate_sla");
ok("verdict 5.0001 fix", slaVerdict(5.0001) === "fix_carrier");
ok("verdict 2 exactly renegotiate", slaVerdict(2) === "renegotiate_sla");
ok("verdict 1.9999 within", slaVerdict(1.9999) === "within_tolerance");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(shippingSlaCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in shippingSlaCostTool.outputExample));
ok("outputExample numbers are numbers", ["late_orders", "credit_cost", "churn_revenue_loss", "total_monthly_cost", "cost_pct_of_revenue"].every((k) => typeof shippingSlaCostTool.outputExample[k] === "number"));
const exampleRun = await shippingSlaCostTool.run(shippingSlaCostTool.validate(shippingSlaCostTool.exampleQuery).value);
ok("example run matches outputExample", ["late_orders", "credit_cost", "churn_revenue_loss", "total_monthly_cost", "cost_pct_of_revenue", "verdict"].every((k) => exampleRun[k] === shippingSlaCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
